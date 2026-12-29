const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const opportunityState=require('../server/opportunity-state');
const source=fs.readFileSync(require.resolve('../server/opportunities-workspace'),'utf8');

function harness(initial=[]){
 const records=new Map(initial.map(o=>[o.id,{...o}]));
 const routes=new Map();
 const router=Object.fromEntries(['get','post','patch','delete'].map(verb=>[verb,(path,handler)=>routes.set(verb+' '+path,handler)]));
 const db={
   get:async(table,{eq:{id}})=>table==='opportunities'?records.get(id)||null:null,
   insert:async(table,data)=>{if(table==='opportunities')records.set(data.id,{...data});return {...data};},
   update:async(table,id,data)=>{records.set(id,{...records.get(id),...data});},
   query:async sql=>{
     if(sql.includes('opportunity_states'))return {rows:[{id:'watch',opportunity_count:records.size,opportunity_states:[...records.values()]}]};
     if(sql.includes('FROM opportunities o LEFT JOIN proposals p ON p.opportunity_id=o.id'))return {rows:[...records.values()]};
     return {rows:[]};
   }
 };
 // Isolated handler test. Real authentication and database integration are covered by release QA.
 vm.runInNewContext(source,{require:k=>k==='express'?{Router:()=>router}:k==='./db'?db:k==='./opportunity-state'?opportunityState:require(k),module:{exports:{}}, exports:{}, URL,Date,Math,Number,String,Array,Set,Boolean,console});
 return {records,async request(verb,path,body={},params={},query={}){
   let status=200,result;
   const res={status(code){status=code;return this;},json(data){result=data;return this;}};
   await routes.get(verb+' '+path)({body,params,query},res);
   return {status,data:result};
 }};
}
test('opportunity handlers retain history, count expiry, and prevent expired new proposals',async()=>{
 const fixture=harness([
  {id:'expired',stage:'Drafting',deadline:'2020-01-01'},
  {id:'submitted',stage:'Submitted',deadline:'2020-01-01'},
  {id:'closed',stage:'Closed',deadline:'2020-01-01'},
  {id:'active',stage:'Watching',deadline:'2035-01-01'}
 ]);
 const list=await fixture.request('get','/');
 assert.equal(list.status,200);assert.equal(list.data.opportunities.length,4);
 assert.equal(list.data.summary.active,2);assert.equal(list.data.summary.expired,1);assert.equal(list.data.summary.submitted,1);
 assert.equal(list.data.watches[0].active_count,2);assert.equal(list.data.watches[0].expired_count,1);
 assert.equal((await fixture.request('get','/:id',{}, {id:'expired'})).status,200);
 assert.equal((await fixture.request('post','/:id/proposals',{}, {id:'expired'})).status,409);
 assert.equal((await fixture.request('patch','/:id',{deadline:'2035-01-01'},{id:'expired'})).status,200);
 assert.equal((await fixture.request('post','/:id/proposals',{}, {id:'expired'})).status,201);
});
test('new records never infer review; source and assessment acknowledgement require evidence',async()=>{
 const fixture=harness();
 let res=await fixture.request('post','/',{id:'new',title:'Fixture',org:'Fixture org'});
 assert.equal(res.status,201);assert.equal(res.data.opportunity.assessed_at,null);assert.equal(res.data.opportunity.source_verified_at,null);
 res=await fixture.request('patch','/:id',{sourceChecked:true,sourceUrl:'https://example.org/notice'},{id:'new'});
 assert.equal(res.status,422);assert.equal(fixture.records.get('new').source_verified_at,null);
 res=await fixture.request('patch','/:id',{sourceChecked:true,sourceUrl:'https://example.org/notice',sourceContext:'Reviewed fixture notice'},{id:'new'});
 assert.equal(res.status,200);assert(Number.isFinite(Date.parse(res.data.opportunity.source_verified_at)));
 res=await fixture.request('patch','/:id',{sourceUrl:'https://example.org/updated'},{id:'new'});
 assert.equal(res.status,200);assert.equal(res.data.opportunity.source_verified_at,null);
 res=await fixture.request('patch','/:id',{assessmentRecorded:true,fitScore:4,eligibilityStatus:'Conditional'},{id:'new'});
 assert.equal(res.status,422);
 res=await fixture.request('patch','/:id',{assessmentRecorded:true,fitScore:4,eligibilityStatus:'Conditional',fitSummary:'Recorded fixture rationale'},{id:'new'});
 assert.equal(res.status,200);assert.equal(res.data.opportunity.assessment_status,'Partial');
 res=await fixture.request('patch','/:id',{assessmentRecorded:true,fitScore:4,eligibilityStatus:'Eligible',fitSummary:'Recorded fixture rationale'},{id:'new'});
 assert.equal(res.status,200);assert.equal(res.data.opportunity.assessment_status,'Verified');
 res=await fixture.request('patch','/:id',{fitScore:3},{id:'new'});
 assert.equal(res.status,200);assert.equal(res.data.opportunity.assessment_status,'Partial');assert.equal(res.data.opportunity.assessed_at,null);
});
