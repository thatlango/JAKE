import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import OpportunityDetail from './OpportunityDetail';
import './opportunity-detail.css';
import { askClaude } from '../api/claude';
import { Button, EmptyState, LoadingRows, PageHeader, Panel, Pill, StateBanner, formatMoney, relativeDate } from '../components/ProductUI';
import { activeOpportunity, deadlineLabel, dueSoon, expiredLead, deadlineSort, opportunityStats, QUALITY_FIELDS, qualityGaps, validSourceUrl } from './opportunity-state.mjs';

const VIEWS=[['overview','Overview'],['discover','Discover'],['pipeline','Pipeline'],['applications','Applications'],['watches','Watches'],['expired','Expired'],['quality','Data quality']];
const STAGES=['Watching','Qualifying','Pursuing','Drafting','Submitted','Decision','Won','Lost'];
const TYPES=['Opportunity','Role','Consultancy','Tender','Grant','RFP','Framework Agreement','Partnership','Challenge','Programme','Supplier','Other'];
const AUDIENCES=['Jacob','Tuku-Tuku','Both'];
const POSTURES=['Apply','Bid','Recruit Specialists & Bid','Consortium Bid','Consider','No-Bid'];
const EMPTY={title:'',org:'',audience:'Tuku-Tuku',opportunityType:'Consultancy',stage:'Watching',deadline:'',valueAmount:'',currency:'USD',fitScore:0,bidPosture:'Consider',sourceUrl:'',location:'',nextAction:'',notes:'',watchProfileId:'',opportunitySummary:'',fitSummary:'',sourceContext:'',sourceChecked:false,assessmentRecorded:false};
const stageTone=s=>s==='Won'?'success':s==='Lost'||s==='Closed'?'danger':s==='Submitted'||s==='Decision'?'info':s==='Pursuing'||s==='Drafting'?'warning':'neutral';
const audienceTone=a=>a==='Jacob'?'info':a==='Tuku-Tuku'?'brand':'neutral';
const fitTone=s=>String(s||'').toLowerCase().includes('strong')?'success':String(s||'').toLowerCase().includes('good')?'brand':String(s||'').toLowerCase().includes('conditional')||String(s||'').toLowerCase().includes('verification')?'warning':String(s||'').toLowerCase().includes('weak')||String(s||'').toLowerCase().includes('not eligible')?'danger':'neutral';

const score=o=>Number(o.fit_score||0)>0?String(o.fit_score)+'/5':Number(o.relevance_score||0)>0?String(o.relevance_score)+'%':'—';

function OpportunityRow({o,onOpen,onPatch,listKey='list',now,showGaps=false}){
  const expired=expiredLead(o,now);
  const gaps=showGaps?qualityGaps(o):[];
  return <div className="px-list-row opp-list-row">
    <button id={'opportunity-row-'+listKey+'-'+o.id} className="opp-list-open" onClick={e=>onOpen(o,e.currentTarget)}>
      <div className="px-list-title">{o.title}</div>
      <div className="px-list-sub">{o.org} · {o.opportunity_type||'Opportunity'}{o.location?' · '+o.location:''}</div>
      <div className="px-task-meta"><Pill tone={audienceTone(o.audience)}>{o.audience}</Pill><Pill tone={fitTone(o.fit_status)}>{o.fit_status||'Needs assessment'}</Pill><Pill tone={stageTone(o.stage)}>{o.stage}</Pill>{o.deadline&&<Pill tone={expired?'danger':dueSoon(o,now)?'warning':'neutral'}>{expired?'Expired · ':''}{deadlineLabel(o,now)}</Pill>}</div>
      {showGaps&&<div className="opp-gap-labels">{gaps.map(key=><span key={key}>{QUALITY_FIELDS.find(([id])=>id===key)?.[1]}</span>)}</div>}
    </button>
    <div className="px-list-meta" style={{textAlign:'right'}}><strong>{score(o)}</strong><div>{Number(o.value_amount)>0?formatMoney(o.value_amount,o.currency||'USD'):'Value TBD'}</div></div>
    {o.stage==='Discover'&&!expired&&<Button variant="tonal" onClick={()=>onPatch(o.id,{stage:'Watching',saved:true,status:'Watching'})}>Watch</Button>}
  </div>;
}

export default function Opportunities({openAI,initialView='overview',initialOpportunityId=null,navigate}){
  const[data,setData]=useState({opportunities:[],watches:[],proposals:[],sources:[],summary:{}}),[loading,setLoading]=useState(true),[error,setError]=useState(''),[drawer,setDrawer]=useState(null),[form,setForm]=useState(EMPTY),[saving,setSaving]=useState(false),[proposal,setProposal]=useState(null),[drafting,setDrafting]=useState(false);
  const view=VIEWS.some(([id])=>id===initialView)?initialView:'overview';
  const selected=initialOpportunityId;
  const [remote,setRemote]=useState({id:null,record:null,error:'',loading:false});
  const [saved,setSaved]=useState('');
  const [starting,setStarting]=useState(false);
  const [now,setNow]=useState(()=>new Date());
  const [qualityFilter,setQualityFilter]=useState('all');
  useEffect(()=>{
    const sync=()=>setNow(new Date());
    const timer=setInterval(sync,30000);
    window.addEventListener('focus',sync);
    document.addEventListener('visibilitychange',sync);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',sync);document.removeEventListener('visibilitychange',sync);};
  },[]);
  const opener=useRef(null);
  const backFocus=useRef(null);

  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try{const r=await fetch('/api/opportunities?limit=700');if(!r.ok)throw new Error('Opportunity workspace could not be loaded.');setData(await r.json());}
    catch(e){setError(e.message||'Opportunity workspace could not be loaded.');}
    setLoading(false);
  },[]);
  useEffect(()=>{load();},[load]);


  const setView=v=>navigate('opportunities',{view:v});
  const selectOpportunity=(o,trigger)=>{
    backFocus.current=trigger||document.activeElement;
    setSaved('');
    navigate('opportunities',{id:o.id,view});
  };
  const backToList=()=>{setDrawer(null);setSaved('');navigate('opportunities',{view});};
  const listed=data.opportunities.find(x=>String(x.id)===String(selected))||null;
  const current=listed||(remote.id===selected?remote.record:null);
  useEffect(()=>{
    if(!selected||listed||loading||error)return;
    const controller=new AbortController();
    setRemote({id:selected,record:null,error:'',loading:true});
    fetch('/api/opportunities/'+encodeURIComponent(selected),{signal:controller.signal})
      .then(async r=>{
        if(!r.ok)throw new Error(r.status===404?'Opportunity not found.':'Opportunity details could not be loaded.');
        const result=await r.json();
        if(!result.opportunity)throw new Error('Opportunity details are unavailable.');
        if(!controller.signal.aborted)setRemote({id:selected,record:result.opportunity,error:'',loading:false});
      }).catch(e=>{if(!controller.signal.aborted)setRemote({id:selected,record:null,error:e.message,loading:false});});
    return ()=>controller.abort();
  },[selected,listed,loading,error]);
  useEffect(()=>{
    document.querySelector('.main-content')?.scrollTo({top:0,behavior:'instant'});
    setDrawer(null);
    if(!selected&&backFocus.current){
      const previous=backFocus.current;
      requestAnimationFrame(()=>{
        const original=document.getElementById(previous.id);
        if(original)original.focus();
        else {const heading=document.querySelector('.opp-module .px-page-header h1');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}}
      });
      backFocus.current=null;
    }
  },[selected,view]);
  const {active,discover,expired,visible,due:urgent,quality}=useMemo(()=>opportunityStats(data.opportunities,now),[data.opportunities,now]);
  const highFit=active.filter(o=>Number(o.fit_score||0)>=4||Number(o.relevance_score||0)>=75).sort((a,b)=>Number(b.fit_score||0)-Number(a.fit_score||0));
  const pipelineGroups=useMemo(()=>Object.fromEntries(STAGES.map(s=>[s,visible.filter(o=>o.stage===s)])),[visible]);
  const qualityRows=quality.filter(row=>qualityFilter==='all'||row.gaps.includes(qualityFilter)).sort((a,b)=>deadlineSort(a.record)-deadlineSort(b.record)||b.gaps.length-a.gaps.length);

  const openNew=()=>{opener.current=document.activeElement;setForm(EMPTY);setDrawer('new');};
  const edit=o=>{opener.current=document.activeElement;setForm({...EMPTY,...o,opportunityType:o.opportunity_type||'Consultancy',valueAmount:o.value_amount||'',fitScore:o.fit_score||0,bidPosture:o.bid_posture||'Consider',sourceUrl:o.source_url||'',nextAction:o.next_action||'',watchProfileId:o.watch_profile_id||'',fitStatus:o.fit_status||'Needs assessment',eligibilityStatus:o.eligibility_status||'Needs verification',assessmentStatus:o.assessment_status||'Partial',assessmentConfidence:o.assessment_confidence||'Medium',opportunitySummary:o.opportunity_summary||'',fitSummary:o.fit_summary||'',sourceContext:o.source_context||'',sourceChecked:false,assessmentRecorded:false});setDrawer(o.id);};
  const closeDrawer=()=>{setDrawer(null);setError('');requestAnimationFrame(()=>opener.current?.focus({preventScroll:true}));};

  const patch=async(id,updates)=>{
    const r=await fetch('/api/opportunities/'+encodeURIComponent(id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(updates)});
    if(!r.ok){const d=await r.json().catch(()=>({}));setError(d.error||'Opportunity could not be updated.');return;}
    await load();
  };

  const save=async()=>{
    if(!form.title.trim()||!form.org.trim()){setError('Enter a title and organisation.');return;}
    if(form.sourceChecked&&(!validSourceUrl(form.sourceUrl)||!form.sourceContext.trim())){setError('Record a valid original source link and your verification notes before confirming the source check.');return;}
    if(form.assessmentRecorded&&(!(Number(form.fitScore)>0)||form.eligibilityStatus==='Needs verification'||!form.fitSummary.trim())){setError('Record a fit score, eligibility result and assessment notes before confirming an assessment.');return;}
    setSaving(true);setError('');
    try{
      const editable=['title','org','audience','opportunityType','stage','deadline','valueAmount','currency','fitScore','bidPosture','sourceUrl','location','nextAction','notes','watchProfileId','fitStatus','eligibilityStatus','opportunitySummary','fitSummary','sourceContext','sourceChecked','assessmentRecorded'];
      const payload=Object.fromEntries(editable.filter(key=>form[key]!==undefined).map(key=>[key,form[key]]));
      Object.assign(payload,{valueAmount:Number(form.valueAmount)||0,fitScore:Number(form.fitScore)||0,deadline:form.deadline||null});
      const url=drawer==='new'?'/api/opportunities':'/api/opportunities/'+encodeURIComponent(drawer);
      const r=await fetch(url,{method:drawer==='new'?'POST':'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const d=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(d.error||'Opportunity could not be saved.');
      const savedId=d.opportunity?.id||selected;
      closeDrawer();
      if(d.opportunity)setRemote({id:savedId,record:d.opportunity,error:'',loading:false});
      await load();
      setSaved('Opportunity saved.');
      if(savedId&&String(savedId)!==String(selected))navigate('opportunities',{id:savedId,view});
    }catch(e){setError(e.message||'Opportunity could not be saved.');}
    finally{setSaving(false);}
  };

  const startProposal=async o=>{
    if(starting||expiredLead(o,new Date()))return;
    setStarting(true);setError('');
    try{
      const r=await fetch('/api/opportunities/'+encodeURIComponent(o.id)+'/proposals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:o.title+' — Proposal',client:o.org})});
      const d=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(d.error||'Proposal could not be created.');
      await load();setProposal(d.proposal);
    }catch(e){setError(e.message||'Proposal could not be created.');}
    finally{setStarting(false);}
  };

  const saveProposal=async()=>{
    if(!proposal)return;
    setSaving(true);
    const r=await fetch('/api/opportunities/proposals/'+encodeURIComponent(proposal.id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(proposal)});
    const d=await r.json().catch(()=>({}));
    if(!r.ok)setError(d.error||'Proposal could not be saved.');
    else{setProposal(d.proposal);await load();}
    setSaving(false);
  };

  const draftProposal=async()=>{
    if(!proposal)return;
    const o=data.opportunities.find(x=>String(x.id)===String(proposal.opportunity_id))|| (String(current?.id)===String(proposal.opportunity_id)?current:null);
    if(!o)return;
    setDrafting(true);
    try{
      const context='Opportunity: '+o.title+'. Organisation: '+o.org+'. Type: '+o.opportunity_type+'. Audience: '+o.audience+'. Deadline: '+(o.deadline||'unknown')+'. Fit: '+score(o)+'. Bid posture: '+(o.bid_posture||'unspecified')+'. Next action: '+(o.next_action||'')+'. Notes: '+(o.notes||o.description||'');
      const reply=await askClaude([{role:'user',content:'Draft a concise professional application or proposal structure with: opportunity response, understanding of need, approach, deliverables, timeline, team/evidence placeholders, budget/value only where known, risks/assumptions, and next step. Do not invent credentials, metrics, partners, qualifications or past performance.'}],'opportunities',context);
      setProposal(p=>({...p,content:reply}));
    }catch(e){setError(e.message||'Drafting failed.');}
    setDrafting(false);
  };

  const metrics=<div className="px-metrics">
    <div className="px-metric"><div className="px-metric-value">{active.length}</div><div className="px-metric-label">Active</div><div className="px-metric-helper">Across Jacob + Tuku-Tuku</div></div>
    <div className="px-metric px-metric--warning"><div className="px-metric-value">{urgent.length}</div><div className="px-metric-label">Due / 14d</div><div className="px-metric-helper">Needs action discipline</div></div>
    <div className="px-metric"><div className="px-metric-value">{data.summary.submitted??0}</div><div className="px-metric-label">Submitted / decision</div><div className="px-metric-helper">Awaiting outcome</div></div>
    <div className="px-metric px-metric--success"><div className="px-metric-value">{data.summary.won??0}</div><div className="px-metric-label">Won</div><div className="px-metric-helper">Convert into delivery</div></div>
  </div>;

  const overview=<>{metrics}<div className="px-grid-2">
    <Panel title="Needs attention" subtitle="Unsubmitted opportunities due within 14 days. Expired leads move to the Expired tab.">{loading?<LoadingRows count={5}/>:urgent.length===0?<EmptyState icon="target" title="No urgent opportunity deadlines" body="The active pursuit queue has no deadline inside the next 14 days."/>:<div className="px-list">{urgent.slice(0,10).map(o=><OpportunityRow listKey="urgent" key={o.id} o={o} onOpen={selectOpportunity} onPatch={patch} now={now}/>)}</div>}</Panel>
    <Panel title="Best current fit" subtitle="High-fit opportunities across the active watch profiles.">{loading?<LoadingRows count={5}/>:highFit.length===0?<EmptyState icon="spark" title="No high-fit records yet" body="Radar and the watch profiles will surface qualified opportunities here."/>:<div className="px-list">{highFit.slice(0,10).map(o=><OpportunityRow listKey="fit" key={o.id} o={o} onOpen={selectOpportunity} onPatch={patch} now={now}/>)}</div>}</Panel>
  </div>
    <Panel title="Opportunity data quality" subtitle="Resolve missing evidence and incomplete records before relying on recommendations." actions={<Button variant="secondary" onClick={()=>setView('quality')}>Review gaps</Button>}>
      <div className="opp-quality-overview"><strong>{quality.length} of {active.length} active opportunities need review</strong><span>{expired.length} expired unsubmitted {expired.length===1?'lead':'leads'} retained for reference.</span></div>
    </Panel>
  </>;

  const discoverView=<div className="px-grid-2">
    <Panel title="New discoveries" subtitle="Radar findings stay here until you decide to watch, pursue or dismiss them.">{loading?<LoadingRows count={7}/>:discover.length===0?<EmptyState icon="spark" title="No untriaged discoveries" body="All discovered opportunities have been triaged."/>:<div className="px-list">{discover.map(o=><OpportunityRow key={o.id} o={o} onOpen={selectOpportunity} onPatch={patch} now={now}/>)}</div>}</Panel>
    <Panel title="Discovery sources" subtitle="Radar remains a discovery engine; JakeOS owns the opportunity after triage."><div className="px-list">{data.sources.map(s=><div className="px-list-row" key={s.id}><div className="px-list-main"><div className="px-list-title">{s.name}</div><div className="px-list-sub">{s.active?'Active':'Paused'} · last checked {s.last_checked?relativeDate(s.last_checked):'not yet'}</div></div><Pill tone={s.active?'success':'neutral'}>{s.type||'source'}</Pill></div>)}</div></Panel>
  </div>;

  const pipelineView=<div className="pipeline-kanban">{STAGES.map(stage=>{
    const rows=pipelineGroups[stage]||[];
    return <section className="kanban-col" key={stage}>
      <div className="kanban-col-header"><Pill tone={stageTone(stage)}>{stage}</Pill><span className="kanban-count">{rows.length}</span></div>
      <div className="kanban-items">{rows.length===0?<div className="px-empty" style={{padding:'20px 8px'}}><span className="px-kicker">No items</span></div>:rows.map(o=><article className={'kanban-card '+(dueSoon(o,now)?'kanban-card--due':'')} key={o.id} role="button" tabIndex={0} aria-label={`Open opportunity ${o.title}`} id={'opportunity-card-'+o.id} onClick={e=>selectOpportunity(o,e.currentTarget)} onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key==='Enter'||e.key===' ')){e.preventDefault();selectOpportunity(o,e.currentTarget);}}}>
        <div className="kanban-card-org">{o.org}</div><div className="kanban-card-name">{o.title}</div>
        <div className="px-task-meta"><Pill tone={audienceTone(o.audience)}>{o.audience}</Pill><span>{score(o)}</span></div>
        {o.deadline&&<div className="kanban-card-deadline">{deadlineLabel(o,now)}</div>}
        {o.next_action&&<div className="kanban-card-notes">{o.next_action}</div>}
        <div className="px-between" style={{marginTop:10}}><Pill>{o.opportunity_type}</Pill>{!['Won','Lost'].includes(stage)&&<Button variant="ghost" onClick={e=>{e.stopPropagation();const i=STAGES.indexOf(stage);patch(o.id,{stage:STAGES[Math.min(i+1,STAGES.length-1)]});}}>Advance</Button>}</div>
      </article>)}</div>
    </section>;
  })}</div>;

  const applicationsView=<div className="px-grid-2">
    <Panel title="Application workspace" subtitle="Proposal and application artifacts are attached to the opportunity, not kept as a second pipeline.">{data.proposals.length===0?<EmptyState icon="document" title="No linked applications yet" body="Open a pursuit and start a proposal; it will stay linked to the opportunity lifecycle."/>:<div className="px-list">{data.proposals.map(p=><button className="px-list-row" key={p.id} style={{width:'100%',textAlign:'left',cursor:'pointer'}} onClick={()=>setProposal(p)}><div className="px-list-main"><div className="px-list-title">{p.title}</div><div className="px-list-sub">{p.opportunity_org||p.client||'No organisation'} · {p.opportunity_title||'Standalone proposal'}</div></div><Pill tone={p.status==='Accepted'?'success':p.status==='Sent'?'info':p.status==='Rejected'?'danger':'neutral'}>{p.status}</Pill></button>)}</div>}</Panel>
    <Panel title="Pursuits needing an application" subtitle="Qualified opportunities with no linked proposal yet."><div className="px-list">{visible.filter(o=>['Pursuing','Drafting','Submitted','Decision'].includes(o.stage)&&Number(o.proposal_count||0)===0).slice(0,20).map(o=><div className="px-list-row" key={o.id}><button className="opp-list-open" id={'opportunity-application-'+o.id} onClick={e=>selectOpportunity(o,e.currentTarget)}><div className="px-list-title">{o.title}</div><div className="px-list-sub">{o.org} · {o.stage}</div></button><Button variant="tonal" disabled={starting} onClick={()=>startProposal(o)}>Start proposal</Button></div>)}</div></Panel>
  </div>;

  const watchesView=<div className="px-stack">{data.watches.map(w=>{
    const watched=data.opportunities.filter(o=>String(o.watch_profile_id)===String(w.id));
    const shown=watched.filter(o=>!expiredLead(o,now));
    const live=shown.filter(o=>activeOpportunity(o,now)).length;
    return <Panel key={w.id} title={w.name} subtitle={w.description} actions={<div className="px-row"><Pill tone={audienceTone(w.audience)}>{w.audience}</Pill><Pill tone={w.active?'success':'neutral'}>{w.active?'Active':'Paused'}</Pill></div>}>
    <div className="px-between" style={{marginBottom:12}}><div className="px-kicker">{w.cadence} · {live} active · {shown.length} tracked{watched.length>shown.length?' · '+(watched.length-shown.length)+' expired':''}</div></div>
    <div className="px-list">{shown.filter(o=>o.stage!=='Closed').slice(0,40).map(o=><OpportunityRow key={o.id} o={o} onOpen={selectOpportunity} onPatch={patch} now={now}/>)}</div>
  </Panel>;})}</div>;

  const expiredView=<Panel title="Expired opportunities" subtitle="Unsubmitted leads whose deadlines have passed. Nothing is deleted. Open a record to review its original source, correct the deadline or archive it.">
    {loading?<LoadingRows count={5}/>:expired.length===0?<EmptyState icon="target" title="No expired leads" body="Submitted, decision and historical records remain in their existing stages."/>:<div className="px-list">{[...expired].sort((a,b)=>deadlineSort(b)-deadlineSort(a)).map(o=><OpportunityRow key={o.id} listKey="expired" o={o} onOpen={selectOpportunity} onPatch={patch} now={now}/>)}</div>}
  </Panel>;
  const qualityView=<Panel title="Data quality" subtitle="Review active records with missing or incomplete evidence. A recorded score or source link does not establish eligibility or source verification.">
    <div className="opp-quality-controls">
      <div className="px-field"><label htmlFor="opp-quality-filter">Filter by issue</label><select id="opp-quality-filter" value={qualityFilter} onChange={e=>setQualityFilter(e.target.value)}>
        <option value="all">All issues ({quality.length})</option>
        {QUALITY_FIELDS.map(([key,label])=><option key={key} value={key}>{label} ({quality.filter(row=>row.gaps.includes(key)).length})</option>)}
      </select></div>
      <p role="status" aria-live="polite">{qualityRows.length} {qualityRows.length===1?'record':'records'} requiring review</p>
    </div>
    {loading?<LoadingRows count={5}/>:qualityRows.length===0?<EmptyState title="No matching data gaps" body="Choose another issue to continue the review."/>:<div className="px-list">{qualityRows.map(({record:o})=><OpportunityRow key={o.id} listKey="quality" o={o} onOpen={selectOpportunity} onPatch={patch} now={now} showGaps/>)}</div>}
  </Panel>;

  return <div className="module opp-module">
    <div className="opp-module-content">{selected?<>{error&&<StateBanner tone="danger" title="Opportunity workspace needs attention">{error}</StateBanner>}
      {current?<OpportunityDetail record={current} proposals={data.proposals} watches={data.watches} onBack={backToList} onEdit={()=>edit(current)} onStartProposal={startProposal} onOpenProposal={setProposal} starting={starting} saved={saved} fitTone={fitTone} audienceTone={audienceTone} stageTone={stageTone} score={score} expired={expiredLead(current,now)}/>:<div className="opp-detail"><Button variant="ghost" icon="back" onClick={backToList}>Back to opportunities</Button>{error||remote.id===selected&&remote.error?<EmptyState title="Opportunity unavailable" body={error||remote.error} action={<Button onClick={load}>Retry</Button>}/>:<div role="status"><LoadingRows count={4}/><p>Loading opportunity…</p></div>}</div>}
    </>:<>
    <PageHeader title="Opportunities" subtitle="Review and manage discoveries, active pursuits and applications." actions={<><Button variant="secondary" icon="spark" onClick={()=>openAI?.('Opportunity workspace: '+active.length+' active, '+urgent.length+' urgent, '+highFit.length+' high-fit. Tell me the three highest-leverage actions.')}>Review</Button><Button icon="plus" onClick={openNew}>Add opportunity</Button></>}/>
    {error&&<StateBanner tone="danger" title="Opportunity workspace needs attention">{error}</StateBanner>}
    <div className="filter-bar" >{VIEWS.map(([id,label])=><button key={id} className={'filter-btn '+(view===id?'filter-btn--active':'')} aria-pressed={view===id} onClick={()=>setView(id)}>{label}</button>)}</div>
    {view==='overview'?overview:view==='discover'?discoverView:view==='pipeline'?pipelineView:view==='applications'?applicationsView:view==='watches'?watchesView:view==='expired'?expiredView:qualityView}</>}</div>

    {drawer&&<div className="px-drawer" onMouseDown={e=>e.target===e.currentTarget&&closeDrawer()}><div className="px-drawer-card opp-editor" role="dialog" aria-modal="true" aria-labelledby="opp-editor-title">
      <header className="opp-editor-heading"><h2 id="opp-editor-title">{drawer==='new'?'Add opportunity':'Edit opportunity'}</h2><button className="px-icon-button" aria-label="Close" onClick={closeDrawer}>×</button></header>
      {error&&<StateBanner tone="danger" title="Could not save">{error}</StateBanner>}
      <div className="px-stack">
        <div className="px-form-grid"><div className="px-field"><label>Title</label><input value={form.title||''} onChange={e=>setForm(f=>({...f,title:e.target.value}))}/></div><div className="px-field"><label>Organisation</label><input value={form.org||''} onChange={e=>setForm(f=>({...f,org:e.target.value}))}/></div></div>
        <div className="px-form-grid"><div className="px-field"><label>For</label><select value={form.audience||'Tuku-Tuku'} onChange={e=>setForm(f=>({...f,audience:e.target.value}))}>{AUDIENCES.map(x=><option key={x}>{x}</option>)}</select></div><div className="px-field"><label>Type</label><select value={form.opportunityType||'Consultancy'} onChange={e=>setForm(f=>({...f,opportunityType:e.target.value}))}>{TYPES.map(x=><option key={x}>{x}</option>)}</select></div></div>
        <div className="px-form-grid"><div className="px-field"><label>Stage</label><select value={form.stage||'Watching'} onChange={e=>setForm(f=>({...f,stage:e.target.value}))}>{['Discover',...STAGES,'Closed'].map(x=><option key={x}>{x}</option>)}</select></div><div className="px-field"><label>Deadline</label><input type="date" value={form.deadline?String(form.deadline).slice(0,10):''} onChange={e=>setForm(f=>({...f,deadline:e.target.value}))}/></div></div>
        <div className="px-form-grid"><div className="px-field"><label>Fit score</label><select value={form.fitScore??0} onChange={e=>setForm(f=>({...f,fitScore:Number(e.target.value)}))}>{[0,1,2,3,4,5].map(x=><option key={x} value={x}>{x===0?'Not scored':String(x)+'/5'}</option>)}</select></div><div className="px-field"><label>Fit status</label><select value={form.fitStatus||'Needs assessment'} onChange={e=>setForm(f=>({...f,fitStatus:e.target.value}))}>{['Needs assessment','Strong fit','Good fit','Conditional fit','Weak fit','Not eligible'].map(x=><option key={x}>{x}</option>)}</select></div></div>
        <div className="px-form-grid"><div className="px-field"><label>Eligibility status</label><select value={form.eligibilityStatus||'Needs verification'} onChange={e=>setForm(f=>({...f,eligibilityStatus:e.target.value}))}>{['Needs verification','Eligible','Likely eligible','Conditional','Not eligible'].map(x=><option key={x}>{x}</option>)}</select></div><div className="px-field"><label>Bid / application posture</label><select value={form.bidPosture||'Consider'} onChange={e=>setForm(f=>({...f,bidPosture:e.target.value}))}>{POSTURES.map(x=><option key={x}>{x}</option>)}</select></div></div>
        <div className="px-form-grid"><div className="px-field"><label>Value</label><input type="number" min="0" value={form.valueAmount||''} onChange={e=>setForm(f=>({...f,valueAmount:e.target.value}))}/></div><div className="px-field"><label>Currency</label><select value={form.currency||'USD'} onChange={e=>setForm(f=>({...f,currency:e.target.value}))}>{['USD','UGX','EUR','GBP','KES'].map(x=><option key={x}>{x}</option>)}</select></div></div>
        <div className="px-field"><label>Watch profile</label><select value={form.watchProfileId||''} onChange={e=>setForm(f=>({...f,watchProfileId:e.target.value}))}><option value="">None / manual</option>{data.watches.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
        <div className="px-field"><label>Source URL</label><input value={form.sourceUrl||''} onChange={e=>setForm(f=>({...f,sourceUrl:e.target.value,sourceChecked:false}))}/></div>
        <div className="px-field"><label>Opportunity summary</label><textarea value={form.opportunitySummary||''} onChange={e=>setForm(f=>({...f,opportunitySummary:e.target.value}))}/></div>
        <div className="px-field"><label>Source verification notes</label><textarea value={form.sourceContext||''} placeholder="What did you check in the original notice?" onChange={e=>setForm(f=>({...f,sourceContext:e.target.value,sourceChecked:false}))}/></div>
        <label className="opp-review-check"><input type="checkbox" checked={!!form.sourceChecked} onChange={e=>setForm(f=>({...f,sourceChecked:e.target.checked}))}/>I checked the original source and recorded the evidence.</label>
        <div className="px-field"><label>Fit and eligibility assessment notes</label><textarea value={form.fitSummary||''} placeholder="What evidence supports your score and eligibility result?" onChange={e=>setForm(f=>({...f,fitSummary:e.target.value,assessmentRecorded:false}))}/></div>
        <label className="opp-review-check"><input type="checkbox" checked={!!form.assessmentRecorded} onChange={e=>setForm(f=>({...f,assessmentRecorded:e.target.checked}))}/>I assessed the fit and eligibility using the recorded evidence.</label>
        <div className="px-field"><label>Location</label><input value={form.location||''} onChange={e=>setForm(f=>({...f,location:e.target.value}))}/></div>
        <div className="px-field"><label>Next action</label><textarea value={form.nextAction||''} onChange={e=>setForm(f=>({...f,nextAction:e.target.value}))}/></div>
        <div className="px-field"><label>Notes / evidence</label><textarea style={{minHeight:140}} value={form.notes||''} onChange={e=>setForm(f=>({...f,notes:e.target.value}))}/></div>
      </div>
      <div className="px-form-actions"><Button variant="secondary" onClick={closeDrawer}>Cancel</Button><Button disabled={saving} onClick={save}>{saving?'Saving…':'Save'}</Button></div>
    </div></div>}

    {proposal&&<div className="px-drawer" onMouseDown={e=>e.target===e.currentTarget&&setProposal(null)}><div className="px-drawer-card">
      <PageHeader eyebrow="Application artifact" title={proposal.title||'Proposal'} subtitle={proposal.opportunity_title||proposal.client||'Linked opportunity'} actions={<button className="px-icon-button" onClick={()=>setProposal(null)}>×</button>}/>
      <div className="px-stack"><div className="px-form-grid"><div className="px-field"><label>Status</label><select value={proposal.status||'Draft'} onChange={e=>setProposal(p=>({...p,status:e.target.value}))}>{['Draft','Sent','Accepted','Rejected'].map(x=><option key={x}>{x}</option>)}</select></div><div className="px-field"><label>Type</label><input value={proposal.type||''} onChange={e=>setProposal(p=>({...p,type:e.target.value}))}/></div></div><div className="px-field"><label>Content</label><textarea style={{minHeight:'52vh'}} value={proposal.content||''} onChange={e=>setProposal(p=>({...p,content:e.target.value}))}/></div></div>
      <div className="px-form-actions"><Button variant="tonal" icon="spark" disabled={drafting} onClick={draftProposal}>{drafting?'Drafting…':'Draft with Jake'}</Button><span style={{flex:1}}/><Button variant="secondary" onClick={()=>setProposal(null)}>Close</Button><Button disabled={saving} onClick={saveProposal}>{saving?'Saving…':'Save application'}</Button></div>
    </div></div>}
  </div>;
}

