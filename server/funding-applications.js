'use strict';
const express=require('express');
const crypto=require('crypto');
const db=require('./db');
const {actor,parseInput,applyChange,ERROR}=require('./funding-application-policy');
const router=express.Router();

const E_FIELDS='f.state,f.initiative,f.responsible_owner,f.submitted_at AS evidence_submitted_at,f.submission_channel,f.submission_reference,f.receipt_url,f.verified_at,f.verified_by,f.next_action_due,f.follow_up_at,f.work_item_id,f.version,f.updated_at AS evidence_updated_at';
const O_FIELDS='o.id AS opportunity_id,o.title,o.org,o.opportunity_type,o.stage,o.deadline,o.source_url,o.next_action,o.submitted_at AS reported_submitted_at,o.value_amount,o.currency';
const ELIGIBLE="o.stage IN ('Pursuing','Drafting','Submitted','Decision') OR o.opportunity_type IN ('Grant','RFP','Tender','Challenge','Programme','Consultancy','Framework Agreement','Role') OR f.opportunity_id IS NOT NULL";
const idOf=req=>{
  const id=req.params.id;
  if(typeof id!=='string'||!id.trim()||id.length>120)throw ERROR('Invalid opportunity ID');
  return id;
};
function fail(res,e){
  if(e.status)return res.status(e.status).json({error:e.message});
  if(e.code==='23505')return res.status(409).json({error:'The application changed elsewhere. Refresh and retry.'});
  return res.status(500).json({error:'Funding tracker request failed. No change could be confirmed.'});
}
const guarded=fn=>async(req,res)=>{res.set('Cache-Control','no-store');try{const who=actor(req);await fn(req,res,who);}catch(e){fail(res,e);}};
const jsonOnly=(req,res,next)=>req.is('application/json')?next():res.status(415).json({error:'JSON request required'});
async function detail(client,id,who){
  return (await client.query(`SELECT ${O_FIELDS},${E_FIELDS},
    EXISTS(SELECT 1 FROM funding_application_evidence x WHERE x.opportunity_id=o.id AND x.owner_core_id<>$2) AS claimed_elsewhere
    FROM opportunities o LEFT JOIN funding_application_evidence f ON f.opportunity_id=o.id AND f.owner_core_id=$2
    WHERE o.id=$1`,[id,who])).rows[0]||null;
}
async function recordEvent(client,id,who,oldState,newState,action,reason,changed=[]){
  await client.query('INSERT INTO funding_application_evidence_events(opportunity_id,actor_core_id,old_state,new_state,action,reason,changed_fields) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)',[id,who,oldState,newState,action,reason||'',JSON.stringify(changed)]);
}
router.get('/',guarded(async(req,res,who)=>{
  const q=typeof req.query.q==='string'?req.query.q.trim().slice(0,160):'';
  const {rows}=await db.query(`SELECT ${O_FIELDS},${E_FIELDS},
    EXISTS(SELECT 1 FROM funding_application_evidence x WHERE x.opportunity_id=o.id AND x.owner_core_id<>$1) AS claimed_elsewhere
    FROM opportunities o LEFT JOIN funding_application_evidence f ON f.opportunity_id=o.id AND f.owner_core_id=$1
    WHERE (${ELIGIBLE}) AND ($2='' OR o.title ILIKE '%'||$2||'%' OR o.org ILIKE '%'||$2||'%')
    ORDER BY CASE WHEN f.state IN ('ready','submitted_unverified') THEN 0 WHEN f.opportunity_id IS NOT NULL THEN 1 WHEN o.stage IN ('Drafting','Pursuing','Submitted','Decision') THEN 2 ELSE 3 END,
    o.deadline ASC NULLS LAST,o.updated_at DESC LIMIT 1000`,[who,q]);
  res.json({applications:rows});
}));
router.get('/:id',guarded(async(req,res,who)=>{
  const id=idOf(req),application=await detail(db,id,who);
  if(!application)return res.status(404).json({error:'Opportunity not found'});
  const events=application.version?(await db.query(`SELECT e.old_state,e.new_state,e.action,e.reason,e.changed_fields,e.recorded_at,e.actor_core_id
    FROM funding_application_evidence_events e JOIN funding_application_evidence f ON f.opportunity_id=e.opportunity_id
    WHERE e.opportunity_id=$1 AND f.owner_core_id=$2 ORDER BY e.recorded_at DESC,e.id DESC LIMIT 100`,[id,who])).rows:[];
  res.json({application,events});
}));
router.put('/:id',jsonOnly,guarded(async(req,res,who)=>{
  const id=idOf(req);
  const result=await db.withTransaction(async client=>{
    // Serialize changes to this canonical opportunity and its evidence extension.
    const opp=(await client.query('SELECT id,stage,next_action FROM opportunities WHERE id=$1 FOR UPDATE',[id])).rows[0];
    if(!opp)throw ERROR('Opportunity not found',404);
    const old=(await client.query('SELECT * FROM funding_application_evidence WHERE opportunity_id=$1 FOR UPDATE',[id])).rows[0]||null;
    if(old&&old.owner_core_id!==who)throw ERROR('Application belongs to another authorized owner',403);
    const input=parseInput(req.body,{creating:!old});
    if(old&&Number(old.version)!==input.version)throw ERROR('Application changed elsewhere. Refresh and retry.',409);
    const change=applyChange(old,input,who);
    const {next,confirmed,changedFields}=change;
    const fields=['initiative','responsible_owner','state','submitted_at','submission_channel','submission_reference','receipt_url','verified_at','verified_by','next_action_due','follow_up_at'];
    const vals=fields.map(k=>next[k]);
    const nextActionChanged=typeof input.next_action==='string'&&input.next_action!==opp.next_action;
    if(!old){
      await client.query('INSERT INTO funding_application_evidence(opportunity_id,owner_core_id,'+fields.join(',')+') VALUES('+[id,who,...vals].map((_,i)=>'$'+(i+1)).join(',')+')',[id,who,...vals]);
    }else if(changedFields.length||nextActionChanged){
      await client.query('UPDATE funding_application_evidence SET '+fields.map((k,i)=>k+'=$'+(i+3)).join(',')+',version=version+1,updated_at=now() WHERE opportunity_id=$1 AND owner_core_id=$2',[id,who,...vals]);
    }
    // A confirmed submission advances the canonical record; a draft or unverified report never does.
    // Do not regress advanced opportunity stages or overwrite their later decisions.
    if(confirmed&&!['Decision','Won','Lost','Closed'].includes(opp.stage)){
      await client.query("UPDATE opportunities SET stage='Submitted',submitted_at=$2,updated_at=now() WHERE id=$1",[id,next.submitted_at]);
    }
    if(nextActionChanged)await client.query('UPDATE opportunities SET next_action=$2,updated_at=now() WHERE id=$1',[id,input.next_action]);
    if(!old||changedFields.length||nextActionChanged){
      await recordEvent(client,id,who,old?.state||null,next.state,old?'updated':'created',input.reason||(!old?'Opened application tracker':'Updated application'),[...changedFields,...(nextActionChanged?['next_action']:[]),...(confirmed?['manual_evidence_confirmation']:[])]);
    }
    return {application:await detail(client,id,who),created:!old};
  });
  res.status(result.created?201:200).json({application:result.application});
}));
router.post('/:id/work',jsonOnly,guarded(async(req,res,who)=>{
  const id=idOf(req);
  const result=await db.withTransaction(async client=>{
    const opp=(await client.query('SELECT id,title,next_action FROM opportunities WHERE id=$1 FOR UPDATE',[id])).rows[0];
    if(!opp)throw ERROR('Opportunity not found',404);
    const app=(await client.query('SELECT * FROM funding_application_evidence WHERE opportunity_id=$1 FOR UPDATE',[id])).rows[0];
    if(!app||app.owner_core_id!==who)throw ERROR('Open an application you own before linking work',403);
    if(app.work_item_id)return {work_item_id:app.work_item_id,created:false};
    if(!opp.next_action?.trim())throw ERROR('Save a next action before linking work');
    const newId='work_funding_'+crypto.randomUUID();
    const context='/?module=funding-applications&id='+encodeURIComponent(id);
    const title=opp.next_action.trim().slice(0,500);
    const inserted=(await client.query(`INSERT INTO work_items(id,title,description,status,priority,due_at,context_url,source,source_ref,tags,metadata)
      VALUES($1,$2,$3,'inbox','high',$4,$5,'funding-applications',$6,'["application"]'::jsonb,$7::jsonb)
      ON CONFLICT(source,source_ref) WHERE source_ref IS NOT NULL DO NOTHING RETURNING id`,[newId,title,'Application: '+opp.title,app.next_action_due,context,id,JSON.stringify({opportunity_id:id})])).rows[0];
    const workId=inserted?.id||(await client.query("SELECT id FROM work_items WHERE source='funding-applications' AND source_ref=$1",[id])).rows[0]?.id;
    if(!workId)throw ERROR('Unable to link work');
    if(inserted)await client.query("INSERT INTO work_item_events(work_item_id,event_type,payload) VALUES($1,'created',$2::jsonb)",[workId,JSON.stringify({actor:who,source:'funding-applications',opportunity_id:id})]);
    await client.query('UPDATE funding_application_evidence SET work_item_id=$3,version=version+1,updated_at=now() WHERE opportunity_id=$1 AND owner_core_id=$2',[id,who,workId]);
    await recordEvent(client,id,who,app.state,app.state,'work_linked','Linked canonical Work item',['work_item_id']);
    return {work_item_id:workId,created:!!inserted};
  });
  res.status(result.created?201:200).json(result);
}));

module.exports={fundingApplicationsRouter:router};
