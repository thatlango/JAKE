import { useEffect, useMemo, useRef, useState } from 'react';

const BASE_COMMANDS = [
  { label: 'What should I do next?', prompt: 'Using live JakeOS context, give me the three highest-leverage actions I should take next. Explain why each matters now.' },
  { label: 'What needs attention?', prompt: 'Review live JakeOS context and surface only unresolved items that genuinely need my attention today: overdue work, stalled deals, missed follow-ups, money risks, or estate anomalies.' },
  { label: 'Plan the next two hours', prompt: 'Build a realistic plan for my next two hours from the live work queue and calendar. Prioritise impact and fit tasks into the time available.' },
  { label: 'Review business development', prompt: 'Review my current pipeline and relationship context. Tell me what pursuit or follow-up is most likely to move revenue or partnerships forward now.' },
  { label: 'Check project risk', prompt: 'Review active projects and identify the project with the highest execution risk, what is causing it, and the next decision or action required.' },
  { label: 'Estate movement', prompt: 'Review Tuku Estate activity. Tell me what changed, which products are moving, which are inactive, and whether anything deserves intervention.' },
];

const MODULE_COMMANDS = {
  work: [
    { label: 'Explain this ranking', prompt: 'Explain why the current top work items are ranked in that order in plain language. Do not quote numeric ranking scores.' },
    { label: 'What can wait?', prompt: 'From the current work queue, tell me what can safely wait and why.' },
  ],
  projects: [
    { label: 'Which project is at risk?', prompt: 'Review active project health and tell me which project deserves intervention first, why, and the next action.' },
    { label: 'Find blocked delivery', prompt: 'Find stalled or blocked project work and propose the shortest path to movement.' },
  ],
  opportunities: [
    { label: 'Which opportunity needs action?', prompt: 'Review the canonical opportunity workspace and identify the pursuit that most needs action now. Consider fit, value, deadline, stage and next-action urgency.' },
    { label: 'What should I pursue?', prompt: 'Review watched and discovered opportunities and tell me which ones to pursue, hold, consortium-bid or close.' },
  ],
  crm: [
    { label: 'Who should I contact?', prompt: 'Review relationship activity and tell me which contacts I should reach out to next and why.' },
    { label: 'Prepare follow-ups', prompt: 'Identify relationship follow-ups due now and give me concise next steps.' },
  ],
  estate: [
    { label: 'What changed in the estate?', prompt: 'Review estate telemetry and summarise meaningful product usage, growth, order and earnings movement.' },
    { label: 'Which product needs attention?', prompt: 'Identify the Tuku product that most needs intervention based on live usage and commercial signals.' },
  ],
};

const SYSTEM = `You are Jake, the intelligence layer inside JakeOS, a personal command center. Use live JakeOS data when it is supplied. Your job is to interpret the operating system, not repeat dashboard numbers. Be concise, specific, and actionable. Prefer: what changed, what matters, why now, what to do next, and what can wait. Do not expose internal ranking scores unless explicitly asked. Never invent missing data.`;

export default function CommandCenter({ navigate, module = 'dashboard' }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [agentMode, setAgentMode] = useState(false);
  const inputRef = useRef(null);
  const bottomRef = useRef(null);

  const suggestions = useMemo(() => {
    const contextual = MODULE_COMMANDS[module] || [];
    return [...['My priorities','Revenue moves','Prepare next bid','My deadlines','Delivery risks','Agent status','Help'].map(label=>({label,prompt:label})),...contextual.slice(0,1)];
  }, [module]);

  useEffect(() => {
    const handler = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(o => !o);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    const openHandler = event => { setInput(String(event?.detail?.prompt||'')); setOpen(true); };
    window.addEventListener('keydown', handler);
    window.addEventListener('jake:open', openHandler);
    return () => {
      window.removeEventListener('keydown', handler);
      window.removeEventListener('jake:open', openHandler);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const timer=setTimeout(() => inputRef.current?.focus(), 50);
    const trap=e=>{
      if(e.key!=='Tab')return;
      const panel=document.querySelector('.px-jake-panel');
      const focusable=[...(panel?.querySelectorAll('button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),a[href]')||[])];
      if(!focusable.length)return;
      const first=focusable[0],last=focusable[focusable.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    };
    window.addEventListener('keydown',trap);
    return()=>{clearTimeout(timer);window.removeEventListener('keydown',trap);};
  }, [open]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const pending=messages.filter(m=>m.delegation&&!m.finished).map(m=>m.delegation.workId).join(',');
  useEffect(()=>{
    if(!open||!pending)return;
    let stopped=false,timer;
    async function poll(){
      await Promise.all(pending.split(',').map(async id=>{
        try{
          const r=await fetch('/api/work/items/'+encodeURIComponent(id)+'/agent',{signal:AbortSignal.timeout(8000)});
          if(!r.ok)throw Error();
          const {dispatch:d}=await r.json();
          if(stopped||!d)return;
          const finished=['blocked','review','failed','completed'].includes(d.state);
          const content=d.state==='review'?'Ready for review\n\n'+(d.result_content||d.result_summary):
            d.state==='completed'?'Accepted in Work.':finished?(d.failure_reason||d.result_summary||'Check Work for details.'):
            !d.local_executable?'Waiting for an external executor. No action confirmed.':
            d.state==='working'?d.requested_agent_name+' is working. Results stay in Work.':'Queued for '+d.requested_agent_name+'.';
          setMessages(ms=>ms.map(m=>m.delegation?.workId===id&&m.content!==content?{...m,content,finished}:m));
          if(finished)window.dispatchEvent(new Event('jake:changed'));
        }catch{if(!stopped)setMessages(ms=>ms.map(m=>m.delegation?.workId===id?{...m,content:'Status unavailable. Retrying… Check Work for details.'}:m));}
      }));
      if(!stopped)timer=setTimeout(poll,3500);
    }
    poll();return()=>{stopped=true;clearTimeout(timer);};
  },[pending,open]);
  const send = async (text) => {
    const q = (text ?? input).trim();
    if (!q || loading) return;
    setInput('');

    const navMap = {
      dashboard: 'dashboard', overview: 'dashboard', work: 'work', projects: 'projects', pipeline: 'opportunities',
      calendar: 'calendar', crm: 'crm', relationships: 'crm', radar: 'opportunities', opportunities: 'opportunities', revenue: 'revenue-sprint',
      estate: 'estate', accounts: 'accounts', users: 'accounts', invoices: 'cashflow', money: 'cashflow', alerts: 'alerts', grants: 'opportunities', proposals: 'opportunities'
    };
    const lower = q.toLowerCase();
    if(['open finance','show finance','go to finance','open revenue plan','show revenue plan','go to revenue plan'].includes(lower)){navigate('revenue-sprint',{view:'plan'});setOpen(false);return;}
    for(const [kw,mod] of Object.entries(navMap)){
      if(['go to ','open ','show '].some(prefix=>lower===prefix+kw)){navigate(mod);setOpen(false);return;}
    }
    const newMessages = [...messages, { role: 'user', content: q }];
    setMessages(newMessages);
    setLoading(true);

    const explicitlyDelegated=/^\s*(delegate\s*:|ask\s+(?:the\s+)?agents?\s+to|have\s+(?:the\s+)?agents?\s+|use\s+(?:the\s+)?agents?\s+to)/i.test(q);
    const task=q.match(/^(?:create|add|capture)\s+(?:a\s+)?task(?:\s*:\s*|\s+(?:to\s+)?)(.+)$/is);
    if(task){
      try{
        const res=await fetch('/api/work/items',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:task[1],status:'inbox',source:'jakeos-capture'})});
        const body=await res.json();
        if(!res.ok||!body.item?.id)throw Error(body.error||'Check your Work inbox.');
        setMessages([...newMessages,{role:'assistant',content:'Saved in Work • Inbox\n'+body.item.title,item:body.item.id}]);
        window.dispatchEvent(new Event('jake:changed'));
      }catch(e){setInput(q);setMessages([...newMessages,{role:'assistant',content:'Could not confirm the task. Check Work before retrying.'}]);}
      setLoading(false);return;
    }
    if(agentMode||explicitlyDelegated||/^(?:please\s+)?(?:draft|rewrite|write|prepare|\/?tuku-pm|fix|implement|debug|deploy|submit|send|publish|apply|pay|delete|transfer|build (?:the|a|an) (?:app|website|feature|api))\b/i.test(q)){
      try{
        const requestId=(globalThis.crypto?.randomUUID?.()||('jake_'+Date.now()+'_'+Math.random().toString(36).slice(2)));
        const response=await fetch('/api/jake/delegate',{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({request_id:requestId,request:q,module})
        });
        const data=await response.json().catch(()=>({}));
        if(!response.ok||!data.work?.id||!data.dispatch?.id)throw new Error(data.error||'JakeOS could not create delegated work.');
        window.dispatchEvent(new Event("jake:changed"));
        const reply=data.reply||('Added to Work and assigned to '+data.dispatch.requested_agent_name+'. It will return for review when ready.');
        setMessages([...newMessages,{role:'assistant',content:reply,delegation:{workId:data.work.id,dispatchId:data.dispatch.id,agent:data.dispatch.requested_agent_name}}]);
      }catch(e){
        setMessages([...newMessages,{role:'assistant',content:'Jake could not delegate this work: '+e.message}]);
      }
      setLoading(false);
      return;
    }

    try {
      let liveContext = '';
      try {
        const quick=await fetch('/api/jake/brief',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({request:q})});
        if(quick.ok){const {reply}=await quick.json();if(reply){setMessages([...newMessages,{role:'assistant',content:reply}]);setLoading(false);return;}}
        const overviewResponse = await fetch('/api/overview');
        if (overviewResponse.ok) {
          const overview = await overviewResponse.json();
          liveContext = `\n\nCurrent JakeOS module: ${module}.\nLive JakeOS overview JSON:\n${JSON.stringify(overview).slice(0, 9000)}`;
        }
      } catch {}

      const res = await fetch('/api/claude', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: newMessages.slice(-10).map(({role,content})=>({role,content:content.slice(0,8000)})), systemPrompt: `${SYSTEM}${liveContext}` })
      });
      const data = await res.json();
      const reply = data.content?.[0]?.text || data.error || 'Jake could not produce a response.';
      setMessages([...newMessages, { role: 'assistant', content: reply }]);
    } catch (e) {
      setMessages([...newMessages, { role: 'assistant', content: `Jake could not respond: ${e.message}` }]);
    }
    setLoading(false);
  };

  if (!open) return (
    <button className="px-jake-fab" onClick={() => setOpen(true)} title="Ask Jake (⌘K)">
      <img src="/brand/tuku-ai.svg" alt="" aria-hidden="true"/><span className="px-jake-fab-label">Ask Jake</span>
    </button>
  );

  return (
    <div className="px-jake-overlay" onMouseDown={e => e.target === e.currentTarget && setOpen(false)}>
      <section className="px-jake-panel" role="dialog" aria-modal="true" aria-label="Ask Jake">
        <div className="px-jake-head">
          <div className="px-jake-mark"><img src="/brand/tuku-ai.svg" alt="" aria-hidden="true"/></div>
          <div className="px-jake-title"><strong>Ask Jake</strong><span>Live command-center intelligence · {module}</span></div>
          <button className="px-icon-button" onClick={() => setOpen(false)} aria-label="Close Jake">×</button>
        </div>

        <div className="px-jake-conversation">
          {messages.length === 0 && (
            <>
              <div>
                <div className="px-brief-label">Useful from here</div>
                <div style={{fontSize:13,color:'var(--px-muted)',lineHeight:1.55}}>Use “Create task: Call a partner” to save work. Start with “Draft” to receive a document for review. Code changes and online searches need a separate executor.</div>
              </div>
              <div className="px-jake-suggestions">
                {suggestions.map((cmd, i) => <button key={i} className="px-jake-suggestion" onClick={() => send(cmd.prompt)}>{cmd.label}</button>)}
              </div>
            </>
          )}

          {messages.map((m, i) => (
            <div key={i}>
              <div className="px-jake-role">{m.role === 'user' ? 'You' : 'Jake'}</div>
              <div style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}} className={`px-jake-message px-jake-message--${m.role === 'user' ? 'user' : 'assistant'}`}>{m.content}</div>
              {m.item&&<button className="px-jake-suggestion" onClick={()=>{navigate("work",{id:m.item});setOpen(false)}}>Open task</button>}
              {m.delegation&&<div className="px-row" style={{marginTop:7}}>
                <button className="px-jake-suggestion" onClick={()=>{navigate?.('work',{id:m.delegation.workId});setOpen(false);}}>Open Work</button>
                <button className="px-jake-suggestion" onClick={()=>{navigate?.('agents');setOpen(false);}}>Open Agents</button>
              </div>}
            </div>
          ))}

          {loading && <div><div className="px-jake-role">Jake</div><div className="px-jake-message px-jake-message--assistant">Reading the live context…</div></div>}
          <div ref={bottomRef} />
        </div>

        <div className="px-jake-input">
          <button
            type="button"
            className={`px-jake-suggestion ${agentMode?'px-jake-suggestion--active':''}`}
            aria-pressed={agentMode}
            aria-label="Agents"
            title="Delegate this request to the agent workforce and add it to Work"
            onClick={()=>setAgentMode(value=>!value)}
            style={{alignSelf:'center',whiteSpace:'nowrap'}}
          >Agents</button>
          <textarea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder={agentMode?"Describe the work to delegate…":"Ask what matters, what changed, or what to do next…"}
            rows={2}
          />
          <button className="px-jake-send" aria-label="Send" onClick={() => send()} disabled={!input.trim() || loading}>↑</button>
        </div>
        <div className="px-jake-foot">{agentMode?'Agent mode saves requests in Work · ':''}Enter to send · Shift+Enter for a new line · Esc to close</div>
      </section>
    </div>
  );
}
