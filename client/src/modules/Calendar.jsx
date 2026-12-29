import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, EmptyState, Icon, LoadingRows, Metric, PageHeader, Panel, Pill, StateBanner } from '../components/ProductUI';
import { ConfirmDialog, Drawer, FormField } from '../components/InteractionUI';
import { APP_TIMEZONE, dateKey, timeKey, zonedLocalToIso } from '../utils/time';
import './record-detail.css';

const newEvent=()=>({title:'',date:dateKey(new Date(),APP_TIMEZONE),time:'09:00',project:'',type:'session',notes:'',all_day:false});
const typeTone=t=>t==='deadline'?'danger':t==='milestone'?'warning':t==='meeting'?'info':'neutral';
const eventDate=e=>dateKey(e.starts_at||e.date,APP_TIMEZONE);
const eventRouteId=e=>e.source==='google'?'google:'+e.id:String(e.id);
const eventStart=e=>e.starts_at||zonedLocalToIso(eventDate(e),'00:00',APP_TIMEZONE);
const eventLabel=e=>{
  const d=eventStart(e);
  if(!d||Number.isNaN(new Date(d).getTime()))return 'Date unavailable';
  const day=new Intl.DateTimeFormat('en-GB',{timeZone:APP_TIMEZONE,weekday:'short',day:'numeric',month:'short',year:'numeric'}).format(new Date(d));
  return e.all_day||!e.starts_at?day+' · All day':day+' · '+timeKey(e.starts_at,APP_TIMEZONE)+(e.ends_at?'–'+timeKey(e.ends_at,APP_TIMEZONE):'')+' EAT';
};

export default function Calendar({initialEventId=null,navigate}){
  const[events,setEvents]=useState([]),[gcal,setGcal]=useState({configured:false,connected:false,email:null}),[gcalEvents,setGcalEvents]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[drawer,setDrawer]=useState(null),[form,setForm]=useState(newEvent),[saving,setSaving]=useState(false),[view,setView]=useState('upcoming'),[pendingDelete,setPendingDelete]=useState(null);
  const load=useCallback(async()=>{
    setLoading(true);setError('');
    const sources=[['local','/api/calendar/events'],['status','/api/gcal/status'],['google','/api/gcal/events']];
    const results=await Promise.allSettled(sources.map(async([name,url])=>{
      const response=await fetch(url,{headers:{Accept:'application/json'}});const body=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(body.error||name+' returned '+response.status);return{name,body};
    }));
    const failed=[];
    results.forEach((result,index)=>{const name=sources[index][0];if(result.status==='rejected'){failed.push(name);return;}const body=result.value.body||{};
      if(name==='local')setEvents(body.events||[]);if(name==='status')setGcal(body||{});if(name==='google')setGcalEvents(body.events||[]);
    });
    if(failed.includes('local'))setError('JakeOS calendar could not refresh. Previously loaded commitments remain visible where available.');
    else if(failed.length)setError('External calendar source temporarily unavailable: '+failed.filter(x=>x!=='local').join(', ')+'. JakeOS commitments remain usable.');
    setLoading(false);
  },[]);
  useEffect(()=>{load();},[load]);
  const combined=useMemo(()=>[...events.map(x=>({...x,source:x.source||'jakeos'})),...gcalEvents.map(x=>({...x,source:'google'}))].filter((x,i,a)=>a.findIndex(y=>String(y.id)===String(x.id)&&y.source===x.source)===i),[events,gcalEvents]);
  const todayKey=dateKey(new Date(),APP_TIMEZONE);
  const upcoming=combined.filter(x=>!x.done&&eventDate(x)&&eventDate(x)>=todayKey).sort((a,b)=>String(eventStart(a)).localeCompare(String(eventStart(b))));
  const today=upcoming.filter(x=>eventDate(x)===todayKey),week=upcoming.filter(x=>new Date(eventStart(x)).getTime()<=Date.now()+7*86400000);
  const selected=initialEventId&&combined.find(e=>eventRouteId(e)===String(initialEventId));
  const closeDetail=useCallback(()=>{setDrawer(null);setPendingDelete(null);navigate('calendar');},[navigate]);
  const closeEditor=useCallback(()=>{if(!saving)setDrawer(null);},[saving]);
  const openNew=()=>{setForm(newEvent());setDrawer('new');};
  const edit=e=>{if(e.source==='google')return;setForm({...newEvent(),...e,date:eventDate(e),time:e.starts_at?timeKey(e.starts_at,APP_TIMEZONE):'09:00'});setDrawer(e.id);};
  useEffect(()=>{setDrawer(null);setPendingDelete(null);},[initialEventId]);
  const save=async()=>{
    if(!form.title.trim()||!form.date||saving)return;setSaving(true);setError('');
    try{const starts=form.all_day?null:zonedLocalToIso(form.date,form.time||'09:00',APP_TIMEZONE);
      const body={...form,title:form.title.trim(),starts_at:starts,all_day:!!form.all_day};
      const r=await fetch(drawer==='new'?'/api/calendar/events':'/api/calendar/events/'+encodeURIComponent(drawer),{method:drawer==='new'?'POST':'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(d.error||'Could not save event.');
      setDrawer(null);await load();
    }catch(e){setError(e.message||'Could not save event. Your changes are still here.');}finally{setSaving(false);}
  };
  const toggle=async e=>{if(e.source==='google'||saving)return;setSaving(true);setError('');try{const r=await fetch('/api/calendar/events/'+encodeURIComponent(e.id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({done:!e.done})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Event status could not be changed.');await load();}catch(e){setError(e.message);}finally{setSaving(false);}};
  const confirmRemove=async()=>{if(!pendingDelete||saving)return;setSaving(true);setError('');try{const r=await fetch('/api/calendar/events/'+encodeURIComponent(pendingDelete.id),{method:'DELETE'});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Event could not be deleted.');closeDetail();await load();}catch(e){setError(e.message);}finally{setSaving(false);}};
  const sync=async()=>{try{const r=await fetch('/api/gcal/sync',{method:'POST'});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Google Calendar sync failed.');await load();}catch(e){setError(e.message);}};
  const visible=view==='today'?today:view==='week'?week:view==='all'?combined:upcoming;
  return <div className="module">
    <PageHeader title="Calendar" subtitle="Review commitments and reserve time for real work." actions={<><Button variant="secondary" icon="refresh" onClick={load}>Refresh</Button><Button icon="plus" onClick={openNew}>Add event</Button></>}/>
    {error&&<StateBanner tone="danger" title="Calendar needs attention">{error}</StateBanner>}
    {!gcal.configured&&<StateBanner tone="info" title="Google Calendar is not connected yet">JakeOS commitments remain available.</StateBanner>}
    {gcal.configured&&!gcal.connected&&<StateBanner tone="info" title="Connect Google Calendar" action={<Button variant="tonal" onClick={()=>window.location.assign('/auth/google')}>Connect Google</Button>}>Bring external commitments into planning.</StateBanner>}
    {gcal.connected&&<StateBanner tone="success" title="Google Calendar connected" action={<Button variant="secondary" onClick={sync}>Sync now</Button>}>{gcal.email||'External commitments are read only in JakeOS.'}</StateBanner>}
    <div className="px-metrics"><Metric label="Today" value={today.length}/><Metric label="Upcoming" value={upcoming.length}/><Metric label="JakeOS events" value={events.filter(x=>x.source!=='google').length}/><Metric label="Google events" value={gcalEvents.length}/></div>
    <Panel title="Schedule" action={<div className="px-row" aria-label="Schedule view">{['today','week','upcoming','all'].map(v=><Button key={v} aria-pressed={view===v} variant={view===v?'tonal':'ghost'} onClick={()=>setView(v)}>{v[0].toUpperCase()+v.slice(1)}</Button>)}</div>}>
      {loading&&!visible.length?<LoadingRows count={6}/>:visible.length===0?<EmptyState icon="calendar" title={view==='today'?'Nothing scheduled today':'No events in this view'} action={<Button variant="tonal" onClick={openNew}>Add event</Button>}/>:<div className="px-list">{visible.map(e=><button type="button" className="px-list-row record-open" style={{width:'100%',textAlign:'left'}} key={eventRouteId(e)} onClick={()=>navigate('calendar',{id:eventRouteId(e)})}><div className="px-metric-icon" style={{margin:0,width:38,height:38}}><Icon name="calendar" size={18}/></div><div className="px-list-main"><div className="px-list-title">{e.title}</div><div className="px-list-sub">{eventLabel(e)}{e.project?' · '+e.project:''}</div><div className="px-task-meta"><Pill tone={typeTone(e.type)}>{e.type||'event'}</Pill>{e.source==='google'&&<Pill tone="success">Google · read only</Pill>}{e.done&&<Pill tone="success">Done</Pill>}</div></div><Icon name="chevron"/></button>)}</div>}
    </Panel>
    {initialEventId&&!drawer&&!pendingDelete&&<Drawer onClose={closeDetail} title={selected?.title||'Event details'} eyebrow="Calendar" footer={selected&&<><Button variant="secondary" onClick={closeDetail}>Close</Button>{selected.source!=='google'&&<><Button variant="secondary" onClick={()=>toggle(selected)} disabled={saving}>{selected.done?'Mark open':'Mark done'}</Button><Button onClick={()=>edit(selected)}>Edit event</Button></>}</>}>
      {selected?<div className="px-stack record-details"><dl><dt>When</dt><dd>{eventLabel(selected)}</dd><dt>Project / label</dt><dd>{selected.project||'Not specified'}</dd><dt>Source</dt><dd>{selected.source==='google'?'Google Calendar (read only)':'JakeOS'}</dd><dt>Type</dt><dd>{selected.type||'Event'}</dd><dt>Status</dt><dd>{selected.done?'Done':'Open'}</dd></dl><h3>Notes</h3><p>{selected.notes||'No notes added.'}</p>{error&&<StateBanner tone="warning" title="Action needs attention">{error}</StateBanner>}</div>:loading?<LoadingRows count={3}/>:<EmptyState icon="calendar" title="Event not available" body="The event may have been removed or its calendar source may be unavailable." action={<Button onClick={closeDetail}>Back to schedule</Button>}/>}
    </Drawer>}
    {drawer&&!pendingDelete&&<Drawer onClose={closeEditor} title={drawer==='new'?'Add event':'Edit event'} eyebrow="Calendar" footer={<>{drawer!=='new'&&<Button variant="danger" disabled={saving} onClick={()=>{setPendingDelete(form);}}>Delete</Button>}<Button variant="secondary" disabled={saving} onClick={closeEditor}>Cancel</Button><Button disabled={saving||!form.title.trim()||!form.date} onClick={save}>{saving?'Saving…':'Save event'}</Button></>}>
      <div className="px-stack">{error&&<StateBanner tone="danger" title="Event needs attention">{error}</StateBanner>}<FormField label="Title" required><input value={form.title} onChange={e=>setForm(f=>({...f,title:e.target.value}))}/></FormField><div className="px-form-grid"><FormField label="Date" required><input type="date" value={form.date} onChange={e=>setForm(f=>({...f,date:e.target.value}))}/></FormField><FormField label="Time (EAT)"><input type="time" disabled={form.all_day} value={form.time||''} onChange={e=>setForm(f=>({...f,time:e.target.value}))}/></FormField></div><label className="px-row"><input type="checkbox" checked={!!form.all_day} onChange={e=>setForm(f=>({...f,all_day:e.target.checked}))}/> All-day commitment</label><div className="px-form-grid"><FormField label="Project / label"><input value={form.project||''} onChange={e=>setForm(f=>({...f,project:e.target.value}))}/></FormField><FormField label="Type"><select value={form.type||'session'} onChange={e=>setForm(f=>({...f,type:e.target.value}))}>{['session','meeting','deadline','milestone','travel','personal'].map(x=><option key={x}>{x}</option>)}</select></FormField></div><FormField label="Notes"><textarea value={form.notes||''} onChange={e=>setForm(f=>({...f,notes:e.target.value}))}/></FormField></div>
    </Drawer>}
    <ConfirmDialog open={!!pendingDelete} onClose={()=>!saving&&setPendingDelete(null)} onConfirm={confirmRemove} busy={saving} title="Delete calendar event?" body={pendingDelete?'Remove '+pendingDelete.title+' from the JakeOS calendar? External Google events are never deleted here.':''} confirmLabel="Delete event"/>
  </div>;
}
