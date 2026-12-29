import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Button,PageHeader,Panel,Pill,EmptyState,LoadingRows,StateBanner,formatMoney} from '../components/ProductUI';
import './funding-applications.css';

const API='/api/funding/applications';
const STATES={
  draft:'Draft',internal_review:'Internal review',ready:'Ready to submit',submitted_unverified:'Submission unverified',
  submitted_verified:'Submitted · evidence verified',under_review:'Under review',shortlisted:'Shortlisted',
  awarded:'Awarded',rejected:'Rejected',withdrawn:'Withdrawn',missed:'Missed'
};
const VERIFIED=new Set(['submitted_verified','under_review','shortlisted','awarded','rejected']);
const CLOSED=new Set(['awarded','rejected','withdrawn','missed']);
const displayState=a=>a.claimed_elsewhere?'Another owner':a.state?STATES[a.state]||a.state:['Submitted','Decision'].includes(a.stage)?'Submission not verified':'Not tracked';
const stageTone=a=>a.claimed_elsewhere?'neutral':a.state==='awarded'?'success':VERIFIED.has(a.state)?'success':a.state==='ready'||a.state==='submitted_unverified'||['Submitted','Decision'].includes(a.stage)?'warning':CLOSED.has(a.state)?'neutral':'brand';
const dateFormat=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Kampala'});
const dateTimeFormat=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Africa/Kampala'});
const displayDate=(raw,time=false)=>{
  if(!raw)return 'Not recorded';
  const value=String(raw);if(/^\d{4}-\d{2}-\d{2}$/.test(value)){
    const d=new Date(value+'T12:00:00+03:00');return Number.isNaN(d.getTime())?'Invalid date':dateFormat.format(d);
  }
  const d=new Date(value);return Number.isNaN(d.getTime())?'Invalid date':(time?dateTimeFormat:dateFormat).format(d);
};
const kampalaInput=raw=>{
  if(!raw)return '';
  const d=new Date(raw);
  if(!Number.isFinite(d.getTime()))return '';
  return new Date(d.getTime()+3*3600000).toISOString().slice(0,16);
};
const toTimestamp=raw=>raw?raw+':00+03:00':null;
const safeHref=raw=>{try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}};
const overdue=a=>{
  if(!a.deadline||CLOSED.has(a.state)||VERIFIED.has(a.state)||['Submitted','Decision','Won','Lost','Closed'].includes(a.stage))return false;
  const deadline=String(a.deadline);
  if(/^\d{4}-\d{2}-\d{2}$/.test(deadline)){
    const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Kampala'}).format(new Date());
    return deadline<today;
  }
  const d=new Date(deadline);return Number.isFinite(d.getTime())&&d.getTime()<Date.now();
};
async function request(path='',options={}){
  const r=await fetch(API+path,{credentials:'same-origin',headers:{Accept:'application/json',...(options.body?{'Content-Type':'application/json'}:{})},...options});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(d.error||(r.status===401?'Sign in to continue.':'Unable to complete the request.'));
  return d;
}
function makeForm(a){
  return {
    state:a.state||(['Submitted','Decision'].includes(a.stage)&&a.reported_submitted_at?'submitted_unverified':'draft'),
    initiative:a.initiative||'',responsible_owner:a.responsible_owner||'',next_action:a.next_action||'',
    next_action_due:kampalaInput(a.next_action_due),follow_up_at:kampalaInput(a.follow_up_at),
    submitted_at:kampalaInput(a.evidence_submitted_at||a.reported_submitted_at),submission_channel:a.submission_channel||'',
    submission_reference:a.submission_reference||'',receipt_url:a.receipt_url||'',reason:'',confirm_evidence:false
  };
}
function makePayload(a,form){
  const payload={...form};
  // Preserve server precision for an unchanged displayed time. A user change is explicit Kampala local time.
  for(const key of ['next_action_due','follow_up_at','submitted_at']){
    const original=key==='submitted_at'?a.evidence_submitted_at:a[key];
    payload[key]=original&&kampalaInput(original)===form[key]?new Date(original).toISOString():toTimestamp(form[key]);
  }
  if(a.version)payload.version=Number(a.version);
  return payload;
}
const Field=({label,children,wide=false})=><label className={'fund-field'+(wide?' fund-field--wide':'')}><span>{label}</span>{children}</label>;
const Fact=({term,children})=><div><dt>{term}</dt><dd>{children}</dd></div>;

function Detail({id,navigate,onBack,onSaved}){
  const [item,setItem]=useState(null),[events,setEvents]=useState([]),[form,setForm]=useState(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const heading=useRef(null);
  const refresh=useCallback(async()=>{
    const d=await request('/'+encodeURIComponent(id));
    setItem(d.application);setEvents(d.events||[]);setForm(makeForm(d.application));
  },[id]);
  useEffect(()=>{let cancelled=false;setLoading(true);setError('');setMessage('');setItem(null);setForm(null);request('/'+encodeURIComponent(id)).then(d=>{if(cancelled)return;setItem(d.application);setEvents(d.events||[]);setForm(makeForm(d.application));}).catch(e=>{if(!cancelled)setError(e.message);}).finally(()=>{if(!cancelled)setLoading(false);});return()=>{cancelled=true;};},[id]);
  useEffect(()=>{if(item)heading.current?.focus({preventScroll:true});},[item?.opportunity_id]);
  const change=(k,v)=>setForm(f=>({...f,[k]:v,...(['state','submission_channel','submission_reference','submitted_at','receipt_url'].includes(k)?{confirm_evidence:false}:{})}));
  const save=async e=>{
    e.preventDefault();if(busy||!item)return;setBusy(true);setError('');setMessage('');
    try{await request('/'+encodeURIComponent(id),{method:'PUT',body:JSON.stringify(makePayload(item,form))});await refresh();onSaved();setMessage('Application saved.');}
    catch(e){setError(e.message);}finally{setBusy(false);}
  };
  const linkWork=async()=>{
    if(busy||!item?.state)return;setBusy(true);setError('');setMessage('');
    try{const d=await request('/'+encodeURIComponent(id)+'/work',{method:'POST',body:'{}'});await refresh();onSaved();setMessage(d.created?'Created a canonical Work item.':'Existing Work item linked.');}
    catch(e){setError(e.message);}finally{setBusy(false);}
  };
  const openOpportunity=()=>navigate?.('opportunities',{id});
  const openWork=()=>navigate?.('work',{id:item.work_item_id});
  return <div className="fund-page fund-detail">
    <div><Button variant="ghost" icon="back" onClick={onBack}>Back to applications</Button></div>
    {loading?<LoadingRows count={5}/>:!item?<StateBanner tone="danger" title="Could not open application">{error||'Opportunity not found.'}</StateBanner>:<>
    <header className="fund-heading"><div><p className="fund-org">{item.org||'Organisation not recorded'} · {item.opportunity_type||'Opportunity'}</p><h1 tabIndex={-1} ref={heading}>{item.title}</h1><div className="fund-row"><Pill tone={stageTone(item)}>{displayState(item)}</Pill><Pill>Opportunity: {item.stage||'Unknown'}</Pill></div></div><Button variant="secondary" icon="arrow" onClick={openOpportunity}>Open opportunity</Button></header>
    {error&&<div role="alert"><StateBanner tone="danger" title="Could not save">{error}</StateBanner></div>}
    {message&&<div role="status"><StateBanner tone="success" title={message}/></div>}
    <dl className="fund-facts">
      <Fact term="Application deadline">{displayDate(item.deadline)}</Fact><Fact term="Funding value">{Number(item.value_amount)>0?formatMoney(item.value_amount,item.currency||'USD'):'Not recorded'}</Fact>
      <Fact term="Reported submission">{displayDate(item.reported_submitted_at,true)}</Fact><Fact term="Evidence verified">{displayDate(item.verified_at,true)}</Fact>
    </dl>
    {item.claimed_elsewhere?<StateBanner tone="warning" title="Application belongs to another authorized JakeOS owner">You can open the canonical opportunity. Only that owner can see or change the private application evidence.</StateBanner>:
    <div className="fund-detail-grid">
      <form className="fund-form" onSubmit={save} aria-label="Application evidence">
        <Panel title="Application progress" subtitle="The original opportunity remains the source of truth. Drafts do not count as submissions.">
          <div className="fund-fields">
            <Field label="Application status"><select value={form.state} onChange={e=>change('state',e.target.value)}>{Object.entries(STATES).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></Field>
            <Field label="Product or initiative"><input value={form.initiative} maxLength={300} onChange={e=>change('initiative',e.target.value)}/></Field>
            <Field label="Responsible person"><input value={form.responsible_owner} maxLength={200} onChange={e=>change('responsible_owner',e.target.value)} placeholder="Operational owner"/></Field>
            <Field label="Reason for status or evidence change"><input value={form.reason} maxLength={500} onChange={e=>change('reason',e.target.value)} placeholder="Required for a status change"/></Field>
          </div>
        </Panel>
        <Panel title="Submission evidence" subtitle="Record what was actually sent. Only confirm after reviewing a real reference or restricted-access receipt.">
          <div className="fund-fields">
            <Field label="Submission date and time (EAT)"><input type="datetime-local" value={form.submitted_at} onChange={e=>change('submitted_at',e.target.value)}/></Field>
            <Field label="Submission channel"><input value={form.submission_channel} maxLength={100} onChange={e=>change('submission_channel',e.target.value)} placeholder="Portal, email, or other channel"/></Field>
            <Field label="Confirmation reference" wide><input value={form.submission_reference} maxLength={500} onChange={e=>change('submission_reference',e.target.value)}/></Field>
            <Field label="Restricted-access receipt link (HTTPS)" wide><input type="url" value={form.receipt_url} maxLength={2000} onChange={e=>change('receipt_url',e.target.value)} placeholder="https://…"/></Field>
            {safeHref(item.receipt_url)&&<a className="fund-link" href={safeHref(item.receipt_url)} target="_blank" rel="noopener noreferrer">Open recorded receipt</a>}
            {VERIFIED.has(form.state)&&<label className="fund-confirm"><input type="checkbox" checked={form.confirm_evidence} onChange={e=>change('confirm_evidence',e.target.checked)}/><span>I reviewed the actual submission confirmation. I confirm the date, channel and recorded reference or receipt.</span></label>}
          </div>
          <p className="fund-hint">Verification is a manual confirmation recorded with your Tuku identity. JakeOS does not send an application or independently retrieve the receipt here.</p>
        </Panel>
        <Panel title="Next action and follow-up">
          <div className="fund-fields">
            <Field label="Next action" wide><textarea rows={3} value={form.next_action} maxLength={2000} onChange={e=>change('next_action',e.target.value)} placeholder="What do you or your team need to do next?"/></Field>
            <Field label="Next action due (EAT)"><input type="datetime-local" value={form.next_action_due} onChange={e=>change('next_action_due',e.target.value)}/></Field>
            <Field label="Funder follow-up (EAT)"><input type="datetime-local" value={form.follow_up_at} onChange={e=>change('follow_up_at',e.target.value)}/></Field>
          </div>
        </Panel>
        <div className="fund-form-actions"><Button type="submit" disabled={busy}>{busy?'Working…':item.version?'Save changes':'Start tracking application'}</Button><Button variant="secondary" type="button" disabled={busy} onClick={()=>{setForm(makeForm(item));setError('');}}>Reset form</Button></div>
      </form>
      <aside className="fund-aside">
        <Panel title="Canonical Work" subtitle="Link the saved next action to Work. Repeated requests do not create duplicates.">
          {item.work_item_id?<Button variant="secondary" icon="arrow" onClick={openWork}>Open linked Work item</Button>:<Button variant="secondary" icon="plus" disabled={busy||!item.version||!item.next_action?.trim()} onClick={linkWork}>Create linked Work item</Button>}
          {!item.version&&<p className="fund-hint">Save the tracker first.</p>}
          {item.work_item_id&&<p className="fund-hint">Manage its due date and completion in Work. Evidence is not copied into the task.</p>}
        </Panel>
        <Panel title="Audit history" subtitle="Status changes, evidence corrections and linked work.">
          {events.length?<ol className="fund-history">{events.map((e,i)=><li key={i}><strong>{e.action==='work_linked'?'Linked Work item':e.action==='created'?'Tracker created':e.old_state!==e.new_state?'Status changed':'Record updated'}</strong><p>{e.old_state&&e.old_state!==e.new_state?STATES[e.old_state]+' → ':''}{STATES[e.new_state]||e.new_state}</p>{e.reason&&<p>{e.reason}</p>}<small>{displayDate(e.recorded_at,true)} EAT</small></li>)}</ol>:<p className="fund-hint">No recorded changes yet.</p>}
        </Panel>
      </aside>
    </div>}
    </>}
  </div>;
}

export default function FundingApplications({initialOpportunityId=null,navigate}){
  const [items,setItems]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[filter,setFilter]=useState('all'),[query,setQuery]=useState(''),[focusBack,setFocusBack]=useState(null);
  const openers=useRef({});
  const [selected,setSelected]=useState(initialOpportunityId);
  useEffect(()=>setSelected(initialOpportunityId),[initialOpportunityId]);
  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try{const d=await request();setItems(d.applications||[]);}catch(e){setError(e.message);}finally{setLoading(false);}
  },[]);
  useEffect(()=>{load();},[load]);
  useEffect(()=>{if(!selected&&focusBack&&!loading){openers.current[focusBack]?.focus();setFocusBack(null);}},[selected,focusBack,loading]);
  const open=id=>{setFocusBack(id);setSelected(id);navigate?.('funding-applications',{id});};
  const back=()=>{setSelected(null);navigate?.('funding-applications');};
  const pending=useMemo(()=>items.filter(a=>!a.claimed_elsewhere&&(!CLOSED.has(a.state)&&(['ready','submitted_unverified'].includes(a.state)||a.stage==='Submitted'&&!a.verified_at||overdue(a)))),[items]);
  const visible=items.filter(a=>{
    const match=!query.trim()||[a.title,a.org,a.opportunity_type,a.initiative,a.responsible_owner].some(v=>String(v||'').toLowerCase().includes(query.trim().toLowerCase()));
    if(!match)return false;
    if(filter==='action')return pending.includes(a);
    if(filter==='tracked')return !!a.version;
    if(filter==='verified')return !!a.verified_at;
    return true;
  });
  if(selected)return <Detail key={selected} id={selected} navigate={navigate} onBack={back} onSaved={load}/>;
  return <div className="fund-page">
    <PageHeader title="Funding & applications" subtitle="Track submissions and decisions against your existing opportunities. Evidence, not a completed draft, confirms submission." actions={<Button variant="secondary" icon="plus" onClick={()=>navigate?.('opportunities')}>Add or find opportunity</Button>}/>
    {error&&<div role="alert"><StateBanner tone="danger" title="Could not load applications" action={<Button variant="secondary" onClick={load}>Retry</Button>}>{error}</StateBanner></div>}
    <div className="fund-metrics">
      {[['Eligible opportunities',items.length],['Tracked applications',items.filter(a=>a.version).length],['Requires action',pending.length],['Evidence verified',items.filter(a=>a.verified_at).length]].map(([label,value])=><div key={label} className="px-metric"><div className="px-metric-value">{loading?'—':value}</div><div className="px-metric-label">{label}</div></div>)}
    </div>
    <Panel title="Application register" subtitle="Existing grants, tenders, calls and pursuits. Start tracking without duplicating an opportunity.">
      <div className="fund-toolbar"><Field label="Search"><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search title, organisation or initiative"/></Field><Field label="Filter applications"><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All opportunities</option><option value="action">Requires action</option><option value="tracked">Tracked applications</option><option value="verified">Evidence verified</option></select></Field></div>
      {loading?<LoadingRows count={5}/>:!error&&visible.length?<ul className="fund-list" aria-label="Application register">{visible.map(a=><li key={a.opportunity_id}><button ref={el=>openers.current[a.opportunity_id]=el} className="fund-entry" onClick={()=>open(a.opportunity_id)}><div className="fund-entry-title"><strong>{a.title}</strong><small>{a.org||'Organisation not recorded'} · {a.opportunity_type||'Opportunity'}</small><div className="fund-row"><Pill>{a.stage||'Stage not recorded'}</Pill><Pill tone={stageTone(a)}>{displayState(a)}</Pill>{overdue(a)&&<Pill tone="danger">Deadline passed</Pill>}</div></div><div className="fund-entry-meta"><small>Deadline</small><span>{displayDate(a.deadline)}</span><small>{a.version?'Open tracker':'Review application'} →</small></div></button></li>)}</ul>:!error&&<EmptyState icon="document" title="No matching applications" body="Review the opportunities register or clear the current filters." action={<Button variant="secondary" onClick={()=>{setFilter('all');setQuery('');}}>Clear filters</Button>}/>}
    </Panel>
  </div>;
}
