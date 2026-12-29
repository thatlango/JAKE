'use strict';
const express=require('express');
const crypto=require('crypto');
const db=require('./db');
const founder=require('./founder');
const localAi=require('./ai');
const {broadcastAgentEvent}=require('./agent-control');
const {requiresProduction,validateReceipt}=require('./tuku-pm-production-gate');
const releaseVerificationKey=()=>{
  const encoded=String(process.env.TUKU_PM_RELEASE_VERIFICATION_PUBLIC_KEY_B64||'');
  if(encoded&&/^[A-Za-z0-9+/=]+$/.test(encoded)&&encoded.length<4096){
    return Buffer.from(encoded,'base64').toString('utf8');
  }
  return process.env.TUKU_PM_RELEASE_VERIFICATION_PUBLIC_KEY;
};


const agentWorkBrowserRouter=express.Router();
const agentWorkConnectorRouter=express.Router();

const AGENTS={
  'tuku-pm':{name:'Tuku-PM Product Delivery',local:false,description:'Scoped persistent product management, code delivery and release verification; managed by Tuku Agent OS.'},
  'command-orchestrator':{name:'Command Orchestrator',local:true,description:'Plan, coordinate and turn ambiguous work into a clear execution path.'},
  'opportunity-watch':{name:'Opportunity Watch',local:false,description:'Find, verify and monitor opportunities, tenders, grants and procurement notices.'},
  'bid-partnerships':{name:'Bid & Partnerships',local:true,description:'Prepare bids, proposals, partnership material and submission-ready commercial work.'},
  'document-knowledge':{name:'Document & Knowledge',local:true,description:'Draft, rewrite, structure and summarise reports, briefs, manuals, memos and other documents.'},
  'assurance-reviewer':{name:'Independent Assurance',local:false,description:'Review evidence, verify claims, challenge assumptions and surface quality or security gaps.'}
};
const text=(v,max=10000)=>String(v??'').trim().slice(0,max);
const makeId=p=>p+'_'+Date.now()+'_'+crypto.randomBytes(4).toString('hex');
const now=()=>new Date().toISOString();

function routeAgent(request=''){
  const q=String(request).toLowerCase();
  if(founder.intent(q))return founder.intent(q)==='bid'?'bid-partnerships':'command-orchestrator';
  if(/^(?:please\s+)?(?:build|fix|implement|deploy|ship|debug|complete|patch|release)\b.*\b(code|app|feature|sprint|api|bug|mvp|jakeos|tukuiq|ecitaa|lendflow|impactos|tukuops|website|backend|frontend)\b/i.test(q.trim()))return 'tuku-pm';
  if(/\b(find|scan|search|watch|source)\b.*\b(opportunit(?:y|ies)|tenders?|procurement|grants?|rfps?|jobs?)\b/.test(q))return 'opportunity-watch';
  if(/^\s*\/?tuku-pm\b/.test(q))return'tuku-pm';
  if(/\b(tender|rfp|eoi|bid|proposal|technical proposal|financial proposal)\b/.test(q))return'bid-partnerships';
  if(/\b(find|scan|search|watch|source)\b.*\b(opportunit|tender|procurement|grant)\b/.test(q))return'opportunity-watch';
  if(/\b(audit|assurance|verify|verification|security review|qa|quality review)\b/.test(q))return'assurance-reviewer';
  if(/\b(draft|write|prepare|rewrite|edit|report|memo|brief|concept note|sop|manual|letter|email|document|summary)\b/.test(q))return'document-knowledge';
  return'command-orchestrator';
}
function deliverableType(request=''){
  const q=String(request).toLowerCase();
  if(/\b(proposal|bid|tender|rfp|eoi)\b/.test(q))return'proposal';
  if(/\b(report)\b/.test(q))return'report';
  if(/\b(research|scan|find)\b/.test(q))return'research';
  if(/\b(review|audit|verify)\b/.test(q))return'review';
  return'draft';
}
function cleanRequest(raw=''){
  return text(raw,12000).replace(/^\s*(delegate\s*:|ask\s+(?:the\s+)?agents?\s+to|have\s+(?:the\s+)?agents?\s+)/i,'').trim();
}
function titleFromRequest(request){
  const cleaned=cleanRequest(request).replace(/\s+/g,' ');
  return cleaned.length<=120?cleaned:cleaned.slice(0,117)+'...';
}
async function getWork(workId,client=db){
  const q=client.query?client:db;
  return (await q.query(`SELECT wi.*,p.name AS project_name,p.emoji AS project_emoji
    FROM work_items wi LEFT JOIN projects p ON p.id=wi.project_id WHERE wi.id=$1 LIMIT 1`,[workId])).rows[0]||null;
}
async function getDispatchByWork(workId){
  return (await db.query('SELECT * FROM agent_work_dispatches WHERE work_item_id=$1 LIMIT 1',[workId])).rows[0]||null;
}
async function getDispatch(id){
  return (await db.query('SELECT * FROM agent_work_dispatches WHERE id=$1 LIMIT 1',[id])).rows[0]||null;
}
async function decorateWorkRows(rows=[]){
  if(!rows.length)return rows;
  const ids=rows.map(r=>r.id);
  const dispatches=(await db.query(`SELECT id,work_item_id,run_id,requested_agent_id,requested_agent_name,state,result_summary,artifact_uri,failure_reason,updated_at
    FROM agent_work_dispatches WHERE work_item_id=ANY($1::text[])`,[ids])).rows;
  const map=new Map(dispatches.map(d=>[d.work_item_id,d]));
  return rows.map(row=>{
    const d=map.get(row.id);
    return d?{...row,agent_dispatch_id:d.id,agent_run_id:d.run_id,agent_id:d.requested_agent_id,agent_name:d.requested_agent_name,agent_state:d.state,agent_result_summary:d.result_summary,agent_artifact_uri:d.artifact_uri,agent_failure_reason:d.failure_reason,agent_updated_at:d.updated_at}:row;
  });
}
async function recordWorkEvent(client,workId,type,payload={}){
  await client.query('INSERT INTO work_item_events(work_item_id,event_type,payload) VALUES($1,$2,$3::jsonb)',[workId,type,JSON.stringify(payload)]);
}
async function recordAgentEvent(client,{runId,agentId,agentName,eventType,state,summary,artifactRef=null,human=false,metadata={}}){
  const event=(await client.query(`INSERT INTO agent_events(id,run_id,agent_id,agent_name,event_type,state,summary,artifact_ref,requires_human_action,event_at,dedupe_key,metadata)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW(),$10,$11::jsonb)
    RETURNING id,run_id,agent_id,agent_name,event_type,state,summary,artifact_ref,requires_human_action,event_at,event_at AS created_at,metadata`,[
      makeId('evt'),runId,agentId,agentName,eventType,state,summary,artifactRef,human,
      crypto.createHash('sha256').update([runId,agentId,eventType,summary,Date.now()].join('|')).digest('hex'),
      JSON.stringify(metadata)
    ])).rows[0];
  if(event)queueMicrotask(()=>broadcastAgentEvent(event));
  return event;
}
async function createDispatchForWork(workId,{requestText,agentId,requestKey=null,requestedBy='jake',deliverable=null}={}){
  const existing=await getDispatchByWork(workId);
  if(existing&&['queued','working','review','blocked','failed'].includes(existing.state))return{dispatch:existing,replayed:true};
  const work=await getWork(workId);
  if(!work)throw Object.assign(new Error('Work item not found'),{status:404});
  const chosen=Object.hasOwn(AGENTS,agentId)?agentId:routeAgent(requestText||work.description||work.title);
  const agent=AGENTS[chosen];
  const request=cleanRequest(requestText||work.description||work.title);
  const type=deliverable||deliverableType(request);
  return db.withTransaction(async client=>{
    const runId=existing?.run_id||makeId('run');
    if(existing){
      const row=(await client.query(`UPDATE agent_work_dispatches SET request_key=COALESCE($2,request_key),requested_agent_id=$3,requested_agent_name=$4,request_text=$5,deliverable_type=$6,state='queued',executor_id=NULL,lease_expires_at=NULL,claimed_at=NULL,completed_at=NULL,failure_reason=NULL,requested_by=$7,local_executable=$8,updated_at=NOW() WHERE id=$1 RETURNING *`,[existing.id,requestKey,chosen,agent.name,request,type,requestedBy,agent.local])).rows[0];
      await client.query(`UPDATE agent_runs SET status='queued',progress=0,current_agent=$2,blockers_count=0,completed_at=NULL,updated_at=NOW() WHERE id=$1`,[runId,chosen]);
      await client.query(`UPDATE work_items SET status='ready',blocked=FALSE,blocked_reason='',updated_at=NOW(),last_touched_at=NOW(),version=version+1 WHERE id=$1`,[workId]);
      await recordWorkEvent(client,workId,'agent_requeued',{dispatch_id:row.id,agent_id:chosen});
      await recordAgentEvent(client,{runId,agentId:chosen,agentName:agent.name,eventType:'work_queued',state:'queued',summary:'Work queued from JakeOS',metadata:{work_item_id:workId}});
      return{dispatch:row,replayed:false};
    }
    await client.query(`INSERT INTO agent_runs(id,title,status,progress,context_type,context_ref,current_agent,blockers_count,evidence_required,metadata,started_at,created_at,updated_at)
      VALUES($1,$2,'queued',0,'work_item',$3,$4,0,TRUE,$5::jsonb,NULL,NOW(),NOW())`,[runId,work.title,workId,chosen,JSON.stringify({work_item_id:workId,deliverable_type:type})]);
    const dispatchId=makeId('dispatch');
    const row=(await client.query(`INSERT INTO agent_work_dispatches(id,work_item_id,run_id,request_key,requested_agent_id,requested_agent_name,request_text,deliverable_type,state,local_executable,requested_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,'queued',$9,$10) RETURNING *`,[dispatchId,workId,runId,requestKey,chosen,agent.name,request,type,agent.local,requestedBy])).rows[0];
    await client.query(`UPDATE work_items SET status='ready',source=CASE WHEN source='jakeos' THEN source ELSE source END,updated_at=NOW(),last_touched_at=NOW(),version=version+1 WHERE id=$1`,[workId]);
    await recordWorkEvent(client,workId,'agent_delegated',{dispatch_id:dispatchId,run_id:runId,agent_id:chosen,agent_name:agent.name,deliverable_type:type});
    await recordAgentEvent(client,{runId,agentId:chosen,agentName:agent.name,eventType:'work_queued',state:'queued',summary:'Work queued from JakeOS',metadata:{work_item_id:workId,dispatch_id:dispatchId}});
    return{dispatch:row,replayed:false};
  });
}
async function createJakeDelegation({requestId,request,module='dashboard',agentId=null,deliverable=null,priority='medium'}){
  const req=cleanRequest(request);
  if(!req)throw Object.assign(new Error('Request is required'),{status:422});
  if(requestId){
    const existing=(await db.query('SELECT * FROM agent_work_dispatches WHERE request_key=$1 LIMIT 1',[requestId])).rows[0];
    if(existing)return{work:await getWork(existing.work_item_id),dispatch:existing,replayed:true};
  }
  const chosen=Object.hasOwn(AGENTS,agentId)?agentId:routeAgent(req),agent=AGENTS[chosen],workId=makeId('work');
  const safePriority=['critical','high','medium','low'].includes(String(priority||'').toLowerCase())?String(priority).toLowerCase():'medium';
  const type=text(deliverable,80)||deliverableType(req);
  return db.withTransaction(async client=>{
    const work=(await client.query(`INSERT INTO work_items(id,title,description,status,priority,impact,strategic_weight,estimated_minutes,source,source_ref,tags,metadata,last_touched_at)
      VALUES($1,$2,$3,'ready',$4,3,3,45,'jake-ai',$5,$6::jsonb,$7::jsonb,NOW()) RETURNING *`,[
        workId,titleFromRequest(req),req,safePriority,requestId||null,JSON.stringify(['agent-delegated',module]),JSON.stringify({delegated_by:'jake-ai',module,requested_agent_id:chosen,deliverable_type:type})
      ])).rows[0];
    const runId=makeId('run'),dispatchId=makeId('dispatch');
    await client.query(`INSERT INTO agent_runs(id,title,status,progress,context_type,context_ref,current_agent,blockers_count,evidence_required,metadata,created_at,updated_at)
      VALUES($1,$2,'queued',0,'work_item',$3,$4,0,TRUE,$5::jsonb,NOW(),NOW())`,[runId,work.title,workId,chosen,JSON.stringify({work_item_id:workId,deliverable_type:type})]);
    const dispatch=(await client.query(`INSERT INTO agent_work_dispatches(id,work_item_id,run_id,request_key,requested_agent_id,requested_agent_name,request_text,deliverable_type,state,local_executable,requested_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,'queued',$9,'jake-ai') RETURNING *`,[dispatchId,workId,runId,requestId||null,chosen,agent.name,req,type,agent.local])).rows[0];
    await recordWorkEvent(client,workId,'created',{actor:'jake-ai'});
    await recordWorkEvent(client,workId,'agent_delegated',{dispatch_id:dispatchId,run_id:runId,agent_id:chosen,agent_name:agent.name,deliverable_type:type});
    await recordAgentEvent(client,{runId,agentId:chosen,agentName:agent.name,eventType:'work_queued',state:'queued',summary:'Jake delegated work to '+agent.name,metadata:{work_item_id:workId,dispatch_id:dispatchId}});
    return{work,dispatch,replayed:false};
  });
}
async function claimDispatch(id,executorId,leaseSeconds=300){
  const seconds=Math.max(60,Math.min(1800,Number(leaseSeconds)||300));
  return db.withTransaction(async client=>{
    const row=(await client.query(`UPDATE agent_work_dispatches
      SET state='working',executor_id=$2,claimed_at=COALESCE(claimed_at,NOW()),lease_expires_at=NOW()+($3::text||' seconds')::interval,updated_at=NOW()
      WHERE id=$1 AND (state='queued' OR (state='working' AND lease_expires_at<NOW())) RETURNING *`,[id,executorId,seconds])).rows[0];
    if(!row)throw Object.assign(new Error('Dispatch is not claimable'),{status:409});
    await client.query(`UPDATE work_items SET status='doing',blocked=FALSE,blocked_reason='',updated_at=NOW(),last_touched_at=NOW(),version=version+1 WHERE id=$1`,[row.work_item_id]);
    await client.query(`UPDATE agent_runs SET status='in_progress',progress=10,current_agent=$2,started_at=COALESCE(started_at,NOW()),updated_at=NOW() WHERE id=$1`,[row.run_id,row.requested_agent_id]);
    await recordWorkEvent(client,row.work_item_id,'agent_claimed',{dispatch_id:row.id,executor_id:executorId});
    await recordAgentEvent(client,{runId:row.run_id,agentId:row.requested_agent_id,agentName:row.requested_agent_name,eventType:'work_started',state:'working',summary:row.requested_agent_name+' started work',metadata:{work_item_id:row.work_item_id,dispatch_id:row.id,executor_id:executorId}});
    return row;
  });
}
async function submitResult(id,{executorId,status='review',summary='',resultContent='',artifactUri=null,failureReason=''}){
  const desired=['review','blocked','failed'].includes(status)?status:'review';
  return db.withTransaction(async client=>{
    const current=(await client.query('SELECT * FROM agent_work_dispatches WHERE id=$1 FOR UPDATE',[id])).rows[0];
    if(!current)throw Object.assign(new Error('Dispatch not found'),{status:404});
    if(current.state!=='working'||current.executor_id!==executorId)throw Object.assign(new Error('Dispatch is not owned by this executor'),{status:409});
    const history=Array.isArray(current.result_history)?current.result_history:[];
    if(current.result_content||current.result_summary)history.push({at:now(),summary:current.result_summary||'',content:current.result_content||'',artifact_uri:current.artifact_uri||null});
    const row=(await client.query(`UPDATE agent_work_dispatches SET state=$2,result_summary=$3,result_content=$4,artifact_uri=COALESCE($5,artifact_uri),failure_reason=$6,result_history=$7::jsonb,lease_expires_at=NULL,updated_at=NOW() WHERE id=$1 RETURNING *`,[
      id,desired,text(summary,4000),text(resultContent,100000),artifactUri?text(artifactUri,4000):null,text(failureReason,4000),JSON.stringify(history)
    ])).rows[0];
    const blocked=desired==='blocked'||desired==='failed';
    await client.query(`UPDATE work_items SET status='waiting',blocked=$2,blocked_reason=$3,updated_at=NOW(),last_touched_at=NOW(),version=version+1 WHERE id=$1`,[row.work_item_id,blocked,blocked?(row.failure_reason||row.result_summary||'Agent work blocked'):'']);
    await client.query(`UPDATE agent_runs SET status=$2,progress=$3,blockers_count=$4,updated_at=NOW() WHERE id=$1`,[row.run_id,desired==='review'?'verification':desired,desired==='review'?90:50,blocked?1:0]);
    if(row.artifact_uri)await client.query(`INSERT INTO agent_artifacts(id,run_id,agent_id,name,artifact_type,uri,evidence_kind,metadata) VALUES($1,$2,$3,$4,'deliverable',$5,$6,$7::jsonb) ON CONFLICT(id) DO NOTHING`,[
      'artifact_'+row.id,row.run_id,row.requested_agent_id,row.deliverable_type+' deliverable',row.artifact_uri,row.deliverable_type,JSON.stringify({work_item_id:row.work_item_id})
    ]);
    await recordWorkEvent(client,row.work_item_id,'agent_result',{dispatch_id:row.id,state:desired,summary:row.result_summary});
    await recordAgentEvent(client,{runId:row.run_id,agentId:row.requested_agent_id,agentName:row.requested_agent_name,eventType:desired==='review'?'draft_ready':'work_'+desired,state:desired==='review'?'waiting':desired,summary:row.result_summary||('Agent work '+desired),artifactRef:row.artifact_uri,human:desired==='review',metadata:{work_item_id:row.work_item_id,dispatch_id:row.id}});
    return{dispatch:row,work:await getWork(row.work_item_id,client)};
  });
}

agentWorkBrowserRouter.get('/agents/catalog',(_req,res)=>res.json({agents:Object.entries(AGENTS).map(([id,agent])=>({id,name:agent.name,description:agent.description||'',local:!!agent.local}))}));
agentWorkBrowserRouter.post('/jake/brief',async(req,res)=>{
 try{const reply=await founder.report(text(req.body.request,500));res.json({reply});}
 catch{res.status(503).json({error:'Could not load current JakeOS records. Please retry.'});}
});
agentWorkBrowserRouter.post('/jake/delegate',async(req,res)=>{
  try{
    const result=await createJakeDelegation({
      requestId:text(req.body.request_id,200)||null,
      request:req.body.request,
      module:text(req.body.module,80)||'dashboard',
      agentId:text(req.body.agent_id,120)||null,
      deliverable:text(req.body.deliverable_type,80)||null,
      priority:text(req.body.priority,40)||'medium'
    });
    res.status(result.replayed?200:201).json({...result,reply:result.dispatch.local_executable?'Queued in Work for '+result.dispatch.requested_agent_name+'.':'Saved in Work. This request needs an external executor. No action has run.'});
  }catch(error){res.status(error.status||500).json({error:error.message||'Could not delegate work'});}
});
agentWorkBrowserRouter.get('/agents/work',async(req,res)=>{
  try{
    const limit=Math.max(1,Math.min(Number(req.query.limit)||50,200));
    const state=text(req.query.state,40);
    const values=[];let where='';
    if(state){values.push(state);where='WHERE d.state=$1';}
    values.push(limit);
    const rows=(await db.query(`SELECT d.*,w.title AS work_title,w.status AS work_status,p.name AS project_name
      FROM agent_work_dispatches d JOIN work_items w ON w.id=d.work_item_id LEFT JOIN projects p ON p.id=w.project_id
      ${where} ORDER BY d.updated_at DESC LIMIT $${values.length}`,values)).rows;
    res.json({dispatches:rows});
  }catch(error){res.status(500).json({error:'Delegated work could not be loaded'});}
});
agentWorkBrowserRouter.get('/work/items/:id/agent',async(req,res)=>{
  const work=await getWork(text(req.params.id,120));if(!work)return res.status(404).json({error:'Work item not found'});
  res.json({work,dispatch:await getDispatchByWork(work.id)});
});
agentWorkBrowserRouter.post('/work/items/:id/delegate',async(req,res)=>{
  try{
    const workId=text(req.params.id,120);
    const result=await createDispatchForWork(workId,{requestText:req.body.request_text||req.body.instruction,agentId:text(req.body.agent_id,120)||null,requestKey:text(req.body.request_id,200)||null,requestedBy:'jakeos-web',deliverable:text(req.body.deliverable_type,80)||null});
    res.status(result.replayed?200:201).json({work:await getWork(workId),...result});
  }catch(error){res.status(error.status||500).json({error:error.message||'Could not delegate work'});}
});
agentWorkBrowserRouter.post('/work/items/:id/agent/revise',async(req,res)=>{
  try{
    const workId=text(req.params.id,120),feedback=text(req.body.feedback,8000),requestedAgentId=text(req.body.agent_id,120);
    if(!feedback)return res.status(422).json({error:'Revision feedback is required'});
    const result=await db.withTransaction(async client=>{
      const current=(await client.query('SELECT * FROM agent_work_dispatches WHERE work_item_id=$1 FOR UPDATE',[workId])).rows[0];
      if(!current)return null;
      if(!['review','blocked','failed'].includes(current.state))throw Object.assign(new Error('Agent work is not ready for revision'),{status:409});
      const feedbackHistory=Array.isArray(current.feedback_history)?current.feedback_history:[];
      feedbackHistory.push({at:now(),feedback});
      const resultHistory=Array.isArray(current.result_history)?current.result_history:[];
      if(current.result_content||current.result_summary)resultHistory.push({at:now(),summary:current.result_summary||'',content:current.result_content||'',artifact_uri:current.artifact_uri||null});
      const chosen=Object.hasOwn(AGENTS,requestedAgentId)?requestedAgentId:current.requested_agent_id;
      if(requiresProduction(current)&&chosen!=='tuku-pm')throw Object.assign(new Error('Release-gated work must remain with Tuku-PM; use a new task for unrelated work.'),{status:409,code:'PRODUCTION_PROOF_REQUIRED'});
      const chosenAgent=AGENTS[chosen]||{name:current.requested_agent_name,local:current.local_executable};
      const row=(await client.query(`UPDATE agent_work_dispatches SET state='queued',requested_agent_id=$4,requested_agent_name=$5,local_executable=$6,executor_id=NULL,lease_expires_at=NULL,claimed_at=NULL,failure_reason=NULL,feedback_history=$2::jsonb,result_history=$3::jsonb,updated_at=NOW() WHERE id=$1 RETURNING *`,[current.id,JSON.stringify(feedbackHistory),JSON.stringify(resultHistory),chosen,chosenAgent.name,!!chosenAgent.local])).rows[0];
      await client.query(`UPDATE work_items SET status='ready',blocked=FALSE,blocked_reason='',updated_at=NOW(),last_touched_at=NOW(),version=version+1 WHERE id=$1`,[workId]);
      await client.query(`UPDATE agent_runs SET status='queued',progress=0,current_agent=$2,blockers_count=0,updated_at=NOW() WHERE id=$1`,[current.run_id,chosen]);
      await recordWorkEvent(client,workId,'agent_revision_requested',{dispatch_id:current.id,feedback,agent_id:chosen});
      await recordAgentEvent(client,{runId:current.run_id,agentId:chosen,agentName:chosenAgent.name,eventType:'revision_requested',state:'queued',summary:'Revision requested: '+feedback.slice(0,500),metadata:{work_item_id:workId,dispatch_id:current.id}});
      return{dispatch:row,work:await getWork(workId,client)};
    });
    if(!result)return res.status(404).json({error:'No agent dispatch for this work item'});
    res.json(result);
  }catch(error){res.status(error.status||500).json({error:error.message||'Could not request revision'});}
});
// Both browser and machine acceptance use the same transaction and signed proof.
async function acceptAgentDispatch(id,body,byDispatchId=false){
  return db.withTransaction(async client=>{
      const selector=byDispatchId?'id':'work_item_id';
      const current=(await client.query('SELECT * FROM agent_work_dispatches WHERE '+selector+'=$1 FOR UPDATE',[id])).rows[0];
      if(!current)return null;
      const workId=current.work_item_id;
      if(byDispatchId&&!requiresProduction(current))throw Object.assign(new Error('Only a Tuku-PM production release may use independent verified acceptance'),{status:403});
      if(current.state!=='review')throw Object.assign(new Error('Only reviewed agent work can be accepted'),{status:409});
      // Reviewer acceptance is NOT proof of production for engineering packets.
      // The signed receipt is issued by a separate release authority and binds
      // the exact dispatch, PR, release SHA, OCI digest and live verification.
      const productionProof=validateReceipt(current,body?.production_receipt,
        body?.production_signature,releaseVerificationKey());
      const row=(await client.query(`UPDATE agent_work_dispatches SET state='completed',completed_at=NOW(),lease_expires_at=NULL,updated_at=NOW() WHERE id=$1 RETURNING *`,[current.id])).rows[0];
      await client.query(`UPDATE work_items SET status='done',blocked=FALSE,blocked_reason='',completed_at=COALESCE(completed_at,NOW()),updated_at=NOW(),last_touched_at=NOW(),version=version+1 WHERE id=$1`,[workId]);
      await client.query(`UPDATE agent_runs SET status='completed',progress=100,completed_at=NOW(),blockers_count=0,updated_at=NOW() WHERE id=$1`,[current.run_id]);
      await recordWorkEvent(client,workId,'agent_result_accepted',{dispatch_id:current.id,production_proof:productionProof.required?{release_sha:productionProof.release_sha,production_url:productionProof.production_url,verified_at:productionProof.verified_at}:null});
      await recordAgentEvent(client,{runId:current.run_id,agentId:current.requested_agent_id,agentName:current.requested_agent_name,eventType:'work_completed',state:'completed',summary:'Agent deliverable accepted',artifactRef:current.artifact_uri,metadata:{work_item_id:workId,dispatch_id:current.id}});
      return{dispatch:row,work:await getWork(workId,client)};
    });
}

agentWorkBrowserRouter.post('/work/items/:id/agent/accept',async(req,res)=>{
  try{
    const workId=text(req.params.id,120);
    const result=await acceptAgentDispatch(workId,req.body,false);
    if(!result)return res.status(404).json({error:'No agent dispatch for this work item'});
    res.json(result);
  }catch(error){res.status(error.status||500).json({error:error.message||'Could not accept agent result',code:error.code||undefined});}
});

// Separate release-only connector cannot create work, claim, or publish code.
// JakeOS enforces the independent Ed25519 production receipt transactionally.
agentWorkConnectorRouter.post('/work/:id/accept-verified',async(req,res)=>{
  try{
    if(req.agentPrincipal?.id!=='tuku-pm-release')return res.status(403).json({error:'Independent release principal required',code:'SCOPE_DENIED'});
    const dispatchId=text(req.params.id,120);
    const result=await acceptAgentDispatch(dispatchId,req.body,true);
    if(!result)return res.status(404).json({error:'Release dispatch not found'});
    res.json({state:'completed',dispatch_id:result.dispatch.id,work_item_id:result.work.id});
  }catch(error){res.status(error.status||500).json({error:error.message||'Could not accept verified release',code:error.code||undefined});}
});


agentWorkConnectorRouter.get('/work',async(req,res)=>{
  try{
    const state=['queued','working','review','blocked','failed'].includes(text(req.query.state,40))?text(req.query.state,40):'queued';
    const limit=Math.max(1,Math.min(Number(req.query.limit)||50,200));
    const agentId=req.agentPrincipal?.id==='tuku-pm-ovh'?'tuku-pm':text(req.query.agent_id,120);
    const rows=(await db.query(`SELECT d.*,w.title AS work_title,w.description AS work_description,w.priority,w.due_at,w.project_id,p.name AS project_name
      FROM agent_work_dispatches d JOIN work_items w ON w.id=d.work_item_id LEFT JOIN projects p ON p.id=w.project_id
      WHERE (d.state=$1 OR ($1='queued' AND d.state='working' AND d.lease_expires_at<NOW())) AND ($3::text='' OR d.requested_agent_id=$3) ORDER BY d.created_at ASC LIMIT $2`,[state,limit,agentId])).rows;
    res.json({dispatches:rows});
  }catch(error){res.status(500).json({error:'Agent work queue could not be loaded'});}
});
agentWorkConnectorRouter.post('/work/:id/claim',async(req,res)=>{
  try{
  if(req.agentPrincipal?.id==='tuku-pm-ovh'){
    const owned=await getDispatch(text(req.params.id,120));
    if(!owned||owned.requested_agent_id!=='tuku-pm')return res.status(403).json({error:'Dispatch is outside Tuku-PM scope',code:'SCOPE_DENIED'});
  }
  res.json({dispatch:await claimDispatch(text(req.params.id,120),text(req.body.executor_id,200)||'agent-worker',req.body.lease_seconds)});}
  catch(error){res.status(error.status||500).json({error:error.message||'Could not claim dispatch'});}
});
agentWorkConnectorRouter.post('/work/:id/heartbeat',async(req,res)=>{
  try{
  if(req.agentPrincipal?.id==='tuku-pm-ovh'){
    const owned=await getDispatch(text(req.params.id,120));
    if(!owned||owned.requested_agent_id!=='tuku-pm')return res.status(403).json({error:'Dispatch is outside Tuku-PM scope',code:'SCOPE_DENIED'});
  }
  const id=text(req.params.id,120),executor=text(req.body.executor_id,200),seconds=Math.max(60,Math.min(1800,Number(req.body.lease_seconds)||300));
    const row=(await db.query(`UPDATE agent_work_dispatches SET lease_expires_at=NOW()+($3::text||' seconds')::interval,updated_at=NOW() WHERE id=$1 AND state='working' AND executor_id=$2 RETURNING *`,[id,executor,seconds])).rows[0];
    if(!row)return res.status(409).json({error:'Dispatch is not owned by this executor'});
    res.json({dispatch:row});
  }catch(error){res.status(500).json({error:'Heartbeat failed'});}
});
agentWorkConnectorRouter.post('/work/:id/result',async(req,res)=>{
  try{
  if(req.agentPrincipal?.id==='tuku-pm-ovh'){
    const owned=await getDispatch(text(req.params.id,120));
    if(!owned||owned.requested_agent_id!=='tuku-pm')return res.status(403).json({error:'Dispatch is outside Tuku-PM scope',code:'SCOPE_DENIED'});
  }
  const result=await submitResult(text(req.params.id,120),{executorId:text(req.body.executor_id,200),status:text(req.body.status,40)||'review',summary:req.body.summary,resultContent:req.body.result_content,artifactUri:req.body.artifact_uri,failureReason:req.body.failure_reason});
    res.json(result);
  }catch(error){res.status(error.status||500).json({error:error.message||'Could not submit result'});}
});

let workerTimer=null,workerBusy=false;
const AGENT_PROMPTS={
  'document-knowledge':'You are the Document & Knowledge Agent. Produce a polished, usable draft grounded only in the supplied request and context. Preserve uncertainty rather than inventing facts. Return only the finished deliverable, not commentary about your process.',
  'bid-partnerships':'You are the Bid & Partnerships Agent. Produce a submission-ready draft section or bid artifact from supplied context. Do not invent eligibility, experience, partners, pricing or evidence. Mark unsupported placeholders clearly.',
  'command-orchestrator':'You are the Command Orchestrator. Produce the requested internal work product, clearly separating supported facts from assumptions.'
};
async function executeLocalDispatch(){
  if(workerBusy)return;workerBusy=true;
  try{
    const stale=(await db.query("SELECT id FROM agent_work_dispatches WHERE NOT local_executable AND state='queued' AND updated_at<NOW()-interval '90 seconds' ORDER BY updated_at LIMIT 1")).rows[0];
    if(stale){
      try{
        await db.withTransaction(async client=>{
          const d=(await client.query("UPDATE agent_work_dispatches SET state='blocked',failure_reason='No external executor picked up this request. No action ran. Review the assignment in Work.',updated_at=NOW() WHERE id=$1 AND state='queued' AND NOT local_executable RETURNING *",[stale.id])).rows[0];
          if(!d)return;
          await client.query("UPDATE agent_runs SET status='blocked',blockers_count=1,updated_at=NOW() WHERE id=$1",[d.run_id]);
          await client.query("UPDATE work_items SET status='waiting',blocked=true,blocked_reason=$2,updated_at=NOW(),version=version+1 WHERE id=$1",[d.work_item_id,d.failure_reason]);
          await recordWorkEvent(client,d.work_item_id,'agent_blocked',{dispatch_id:d.id});
          await recordAgentEvent(client,{runId:d.run_id,agentId:d.requested_agent_id,agentName:d.requested_agent_name,eventType:'work_blocked',state:'blocked',summary:d.failure_reason,human:true});
        });
      }catch(e){console.error('[AgentWorker] external timeout',e.message);}
    }
    const candidate=(await db.query(`SELECT id FROM agent_work_dispatches WHERE local_executable=TRUE AND (state='queued' OR (state='working' AND executor_id='jakeos-local-worker' AND lease_expires_at<NOW())) ORDER BY created_at ASC LIMIT 1`)).rows[0];
    if(!candidate)return;
    let dispatch;
    try{dispatch=await claimDispatch(candidate.id,'jakeos-local-worker',300);}catch{return;}
    try{
    const work=await getWork(dispatch.work_item_id);
    const feedback=Array.isArray(dispatch.feedback_history)?dispatch.feedback_history:[];
    const prompt=AGENT_PROMPTS[dispatch.requested_agent_id]||AGENT_PROMPTS['command-orchestrator'];
    const context=[
      'WORK TITLE: '+(work?.title||''),
      'WORK REQUEST: '+dispatch.request_text,
      work?.description&&work.description!==dispatch.request_text?'WORK CONTEXT: '+work.description:'',
      feedback.length?'REVISION FEEDBACK:\n'+feedback.map((x,i)=>(i+1)+'. '+x.feedback).join('\n'):'',
      'DELIVERABLE TYPE: '+dispatch.deliverable_type
    ].filter(Boolean).join('\n\n');
    const task=dispatch.request_text;
    if(/^(?:please\s+)?(?:send|publish|submit|apply|deploy|release|purchase|pay|delete|transfer|post|email|contact|call|schedule|book|cancel)\b/i.test(task.trim())){
      return await submitResult(dispatch.id,{executorId:'jakeos-local-worker',status:'blocked',summary:'Action not performed.',failureReason:'This agent prepares internal work only. Ask for a draft or a checklist and review before acting.'});
    }
    const brief=await founder.report(task);
    const result=brief&&!feedback.length?{text:brief}:await localAi.ollamaChat({
      capability:'draft',messages:[{role:'user',content:[context,brief||'',feedback.length?'Previous draft: '+String(dispatch.result_content||'').slice(0,2000):'',await founder.evidence(task)].join('\n')}],
      systemPrompt:prompt+' Produce only internal text. Never claim to have contacted anyone, looked online, changed software, submitted a form or sent a message. Use only supplied evidence. /no_think',temperature:0.2,maxTokens:420,timeoutMs:119000});
    const summary=brief&&!feedback.length?'Live JakeOS report ready for review.':'Draft ready for review. No external action taken.';
      await submitResult(dispatch.id,{executorId:'jakeos-local-worker',status:'review',summary,resultContent:result.text,artifactUri:'jakeos://work/'+dispatch.work_item_id+'/deliverable'});
    }catch(error){
      await submitResult(dispatch.id,{executorId:'jakeos-local-worker',status:'failed',summary:'Local agent execution failed.',failureReason:text(error.message,4000)});
    }
  }finally{workerBusy=false;}
}
function startAgentWorkWorker(){
  const enabled=!['false','0','off','no'].includes(String(process.env.JAKEOS_AGENT_LOCAL_WORKER_ENABLED||'false').toLowerCase());
  if(!enabled||workerTimer)return;
  const interval=Math.max(5000,Math.min(60000,Number(process.env.JAKEOS_AGENT_LOCAL_WORKER_INTERVAL_MS)||10000));
  setTimeout(()=>executeLocalDispatch().catch(e=>console.error('[AgentWorker]',e.message)),1500);
  workerTimer=setInterval(()=>executeLocalDispatch().catch(e=>console.error('[AgentWorker]',e.message)),interval);
  workerTimer.unref?.();
  console.log('[AgentWorker] local fallback enabled');
}

module.exports={agentWorkBrowserRouter,agentWorkConnectorRouter,startAgentWorkWorker,decorateWorkRows,getDispatchByWork,routeAgent,AGENTS};
