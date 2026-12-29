// Run ONLY after applying migrations to an explicitly disposable QA database.
// Example (inside disposable QA web container): FUNDING_QA_DISPOSABLE=1 FUNDING_QA_TOKEN="$JAKEOS_TEST_AUTH_TOKEN" node test/funding-applications-api.qa.js
'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
if(process.env.NODE_ENV!=='test'||process.env.FUNDING_QA_DISPOSABLE!=='1'||!process.env.FUNDING_QA_TOKEN){throw new Error('Refusing to write outside explicitly disposable test mode');}
const base='http://127.0.0.1:'+String(process.env.PORT||3000);
const token=process.env.FUNDING_QA_TOKEN;
const id='qa_funding_'+crypto.randomUUID();
async function call(path,method='GET',body,auth=true){
 const result=await fetch(base+path,{method,headers:{Accept:'application/json',...(auth?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {status:result.status,json:await result.json()};
}
(async()=>{
 const funding='/api/funding/applications/'+id;
 assert.equal((await call('/api/funding/applications','GET',undefined,false)).status,401);
 const created=await call('/api/opportunities','POST',{id,title:'QA-only grant application',org:'QA-only funder',opportunity_type:'Grant',stage:'Drafting',next_action:'Prepare supporting docs',deadline:'2027-02-01'});
 assert.equal(created.status,201);assert.equal(created.json.opportunity.id,id);
 assert.equal((await call(funding,'GET')).status,200);
 assert.equal((await call(funding,'PUT',{owner_core_id:'spoof'})).status,422);
 const initial=await call(funding,'PUT',{state:'draft',initiative:'QA',next_action:'Prepare supporting docs',next_action_due:'2027-01-02T09:00:00+03:00'});
 assert.equal(initial.status,201);assert.equal(Number(initial.json.application.version),1);assert.equal(initial.json.application.verified_at,null);
 assert.equal((await call(funding,'PUT',{version:1,state:'submitted_verified',reason:'QA',confirm_evidence:true})).status,422);
 assert.equal((await call(funding,'PUT',{version:1,state:'ready',reason:'Draft complete'})).status,200);
 let latest=await call(funding);
 assert.equal(latest.json.application.verified_at,null);
 assert.equal(latest.json.application.stage,'Drafting');
 const timestamp=new Date(Date.now()-86400000).toISOString();
 const proof={version:Number(latest.json.application.version),state:'submitted_verified',submitted_at:timestamp,submission_channel:'Portal',submission_reference:'QA-only confirmation',reason:'QA verified',confirm_evidence:true};
 const verified=await call(funding,'PUT',proof);
 assert.equal(verified.status,200);assert.equal(verified.json.application.stage,'Submitted');assert.ok(verified.json.application.verified_at);
 assert.equal(verified.json.application.verified_by,'test-owner');
 assert.equal((await call(funding,'PUT',proof)).status,409);
 const work1=await call(funding+'/work','POST',{}),work2=await call(funding+'/work','POST',{});
 assert.equal(work1.status,201);assert.equal(work2.status,200);assert.equal(work1.json.work_item_id,work2.json.work_item_id);
 const work=await call('/api/work/items/'+encodeURIComponent(work1.json.work_item_id));
 assert.equal(work.status,200);assert.equal(work.json.item.source,'funding-applications');
 latest=await call(funding);
 assert.ok(latest.json.events.length>=4);
 assert.ok(latest.json.events.some(e=>e.action==='work_linked'));
 assert.equal((await call('/api/funding/applications/qa_missing_record')).status,404);
 assert.equal((await call(funding,'GET',undefined,false)).status,401);
 console.log('Funding tracker disposable API QA passed: auth, trusted owner fields, proof gate, no draft false submission, actual canonical stage transition, stale version, idempotent Work link, history, missing record.');
})().catch(e=>{console.error(e.message);process.exit(1);});
