import { useEffect, useRef } from 'react';
import { Button, Panel, Pill, formatMoney } from '../components/ProductUI';
import { qualityGaps, QUALITY_FIELDS, validSourceUrl } from './opportunity-state.mjs';

const displayDate=value=>{
  if(!value)return 'Not recorded';
  const date=new Date(String(value).length===10?value+'T12:00:00Z':value);
  return Number.isNaN(date.getTime())?String(value):new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Kampala'}).format(date);
};
const recorded=value=>String(value??'').trim();
const items=value=>Array.isArray(value)?value.filter(x=>x!=null&&x!==''):[];
export const safeSourceUrl=validSourceUrl;
function Copy({value,empty='Not recorded yet.'}){
  return <p className={'opp-copy'+(!recorded(value)?' opp-muted':'')}>{recorded(value)||empty}</p>;
}
function List({value,empty='Not recorded yet.'}){
  const rows=items(value);
  return rows.length?<ul className="opp-detail-list">{rows.map((x,i)=><li key={i}>{typeof x==='string'?x:(x.label||x.text||x.title? [x.label||x.text||x.title,x.detail||x.description||x.evidence].filter(Boolean).join(' — '):JSON.stringify(x))}</li>)}</ul>:<p className="opp-muted">{empty}</p>;
}
function Fact({label,value}){return <div><dt>{label}</dt><dd>{value||'Not recorded'}</dd></div>;}
function Section({title,children}){return <section className="opp-section"><h3>{title}</h3>{children}</section>;}
export default function OpportunityDetail({record:o,proposals,watches,onBack,onEdit,onStartProposal,onOpenProposal,starting,saved,fitTone,stageTone,audienceTone,score,expired=false}){
  const titleRef=useRef(null);
  useEffect(()=>{titleRef.current?.focus({preventScroll:true});},[o.id]);
  const source=safeSourceUrl(o.source_url);
  const gaps=qualityGaps(o);
  const linked=proposals.filter(p=>String(p.opportunity_id)===String(o.id));
  const watch=watches.find(w=>String(w.id)===String(o.watch_profile_id));
  return <div className="opp-detail">
    <Button variant="ghost" icon="back" className="opp-back" onClick={onBack}>Back to opportunities</Button>
    <header className="opp-detail-heading">
      <div className="opp-title-block">
        <p className="opp-org">{o.org||'Organisation not recorded'} · {o.opportunity_type||'Opportunity'}</p>
        <h1 ref={titleRef} tabIndex={-1}>{o.title}</h1>
        <div className="opp-status">
          <Pill tone={stageTone(o.stage)}>{o.stage||'Stage not set'}</Pill>
          {expired&&<Pill tone="danger">Expired</Pill>}
          <Pill tone={audienceTone(o.audience)}>{o.audience||'Audience not set'}</Pill>
          <Pill tone={fitTone(o.fit_status)}>{o.fit_status||'Needs assessment'}</Pill>
        </div>
      </div>
      <div className="opp-actions">
        <Button variant="secondary" onClick={onEdit}>{expired?'Review deadline / edit':'Edit opportunity'}</Button>
        {source&&<a className="px-btn px-btn--secondary" href={source} target="_blank" rel="noopener noreferrer">Open source</a>}
        <Button icon="document" disabled={starting||expired&&!linked.length} onClick={()=>linked.length?onOpenProposal(linked[0]):onStartProposal(o)}>{linked.length?'Open proposal':starting?'Creating…':'Start proposal'}</Button>
        <a className="px-btn px-btn--secondary" href={'/?module=funding-applications&id='+encodeURIComponent(o.id)}>Track application</a>
      </div>
    </header>
    {saved&&<div role="status" className="opp-save-status">{saved}</div>}
    {expired&&<div className="opp-expired-notice"><strong>This unsubmitted lead is expired.</strong> It remains available for reference. If the original source confirms a corrected deadline, edit the deadline to return it to the active workspace. Submitted applications and outcomes remain unchanged.</div>}
    <dl className="opp-facts opp-top-facts">
      <Fact label="Deadline" value={displayDate(o.deadline)}/>
      <Fact label="Value / compensation" value={Number(o.value_amount)>0?formatMoney(o.value_amount,o.currency||'USD'):o.compensation||o.budget}/>
      <Fact label="Location" value={o.location}/>
      <Fact label="Fit score" value={score(o)==='—'?'Not scored':score(o)}/>
    </dl>
    <div className="opp-detail-grid">
      <div className="opp-reading">
        <Panel title="Opportunity overview">
          <Copy value={o.opportunity_summary||o.description} empty="No opportunity summary has been captured. Check the original source."/>
          {recorded(o.description)&&recorded(o.opportunity_summary)&&recorded(o.description)!==recorded(o.opportunity_summary)&&<Section title="Original description"><Copy value={o.description}/></Section>}
          <dl className="opp-facts opp-inline-facts"><Fact label="Work arrangement" value={o.arrangement}/><Fact label="Start window" value={o.start_window}/><Fact label="Duration" value={o.duration}/><Fact label="Procurement type" value={o.procurement_type}/></dl>
          <Section title="Scope and deliverables"><List value={o.deliverables} empty="Deliverables have not been extracted yet."/></Section>
        </Panel>
        <Panel title="Eligibility and application">
          <Section title="Mandatory requirements"><List value={o.mandatory_requirements} empty="Mandatory requirements have not been extracted yet."/></Section>
          <Section title="Desirable requirements"><List value={o.desirable_requirements}/></Section>
          <Section title="Application requirements"><List value={o.application_requirements} empty="Submission requirements have not been extracted yet."/></Section>
          <Section title="Checklist"><List value={o.checklist}/></Section>
          {o.contact&&<Section title="Contact"><Copy value={o.contact}/></Section>}
        </Panel>
        <Panel title="Fit assessment">
          <div className="opp-status"><Pill tone={fitTone(o.eligibility_status)}>{o.eligibility_status||'Needs verification'}</Pill><Pill>{o.assessment_status||'Partial'} · {o.assessment_confidence||'Unknown'} confidence</Pill></div>
          <Copy value={o.fit_summary||o.relevance_reason} empty="No fit assessment has been captured yet."/>
          <Section title="Strongest matches"><List value={o.strongest_matches}/></Section>
          <Section title="Gaps and blockers"><List value={[...items(o.gaps),...items(o.hard_blockers)]} empty="No blockers recorded. This does not confirm eligibility."/></Section>
          <Section title="Decision rationale"><Copy value={o.decision_rationale}/></Section>
        </Panel>
        <Panel title="Notes and evidence"><Copy value={o.notes}/></Panel>
      </div>
      <aside className="opp-reading">
        <Panel title="Data quality">
          {gaps.length?<ul className="opp-detail-list opp-quality-detail">{gaps.map(key=><li key={key}>{QUALITY_FIELDS.find(([id])=>id===key)?.[1]}</li>)}</ul>:<p className="opp-copy">All required fields are recorded. Review the original source before relying on them.</p>}
          {!!gaps.length&&<Button variant="secondary" onClick={onEdit}>Review missing information</Button>}
        </Panel>
        <Panel title="Next action">
          <div className="opp-status"><Pill tone={o.bid_posture==='No-Bid'?'danger':'brand'}>{o.bid_posture||'Decision pending'}</Pill></div>
          <Copy value={o.next_action} empty="No next action has been recorded."/>
          <Section title="Winning strategy"><Copy value={o.winning_strategy}/></Section>
          {items(o.strategic_reasons).length>0&&<Section title="Strategic reasons"><List value={o.strategic_reasons}/></Section>}
        </Panel>
        <Panel title="Source and verification">
          <dl className="opp-facts opp-source-facts"><Fact label="Source" value={o.source}/><Fact label="Source verified" value={o.source_verified_at?displayDate(o.source_verified_at):'Not verified'}/><Fact label="Watch profile" value={watch?.name}/><Fact label="Last assessed" value={displayDate(o.assessed_at)}/></dl>
          {source?<a className="opp-source-link" href={source} target="_blank" rel="noopener noreferrer">{source}</a>:<p className="opp-muted">No valid original source link recorded.</p>}
          <Section title="Source notes"><Copy value={o.source_context}/></Section>
        </Panel>
        <Panel title="Linked proposals">
          {linked.length?<ul className="opp-proposals">{linked.map(p=><li key={p.id}><button onClick={()=>onOpenProposal(p)}><span>{p.title}</span><Pill>{p.status||'Draft'}</Pill></button></li>)}</ul>:<p className="opp-muted">{Number(o.proposal_count)>0?'Linked proposals are not in the current workspace list.':'No linked proposals yet.'}</p>}
          {o.outcome&&<Section title="Outcome"><Copy value={o.outcome}/></Section>}
        </Panel>
      </aside>
    </div>
  </div>;
}
