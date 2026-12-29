'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Module=require('node:module');
const routes={};
const router={};
for(const method of ['get','post','patch','put','delete'])router[method]=(path,fn)=>{routes[method.toUpperCase()+' '+path]=fn;};
let row,dispatch,updates,events,statements;
const db={async query(sql,params){
  if(sql.startsWith('SELECT wi.*'))return{rows:row?[{...row}]:[]};
  if(sql.startsWith('UPDATE work_items')){
    statements.push(sql);
    // Mock PostgreSQL outcome while asserting both real routes use an atomic
    // guard in the UPDATE, not a separate, racy pre-check.
    assert.match(sql,/NOT EXISTS \(SELECT 1 FROM agent_work_dispatches d WHERE d\.work_item_id=work_items\.id AND d\.requested_agent_id='tuku-pm' AND d\.state<>'completed'\)/);
    if(!row||row.id!==params[0])return{rows:[]};
    const status=params.length>1?params[5]:'done';
    if(status==='done'&&dispatch?.requested_agent_id==='tuku-pm'&&dispatch.state!=='completed')return{rows:[]};
    updates++;row={...row,status};return{rows:[{id:row.id}]};
  }
  if(sql.startsWith('INSERT INTO work_item_events')){events++;return{rows:[]};}
  throw Error('Unexpected SQL: '+sql);
}};
const original=Module._load;
Module._load=function(request,parent,...rest){
 if(parent?.filename?.endsWith('/server/desktop-routes.js')){
  if(request==='express')return{Router:()=>router};
  if(request==='./db')return db;
  if(request==='./agent-work')return{decorateWorkRows:async rows=>rows,getDispatchByWork:async()=>dispatch};
  if(['./gcal','./priority','./momentum','./portfolio'].includes(request))return{};
 }
 return original.call(this,request,parent,...rest);
};
try{require('../server/desktop-routes');}finally{Module._load=original;}
const base={id:'work-test',title:'Example task',status:'waiting',version:1,priority:'medium'};
function reset(d=null,hasWork=true){row=hasWork?{...base}:null;dispatch=d;updates=0;events=0;statements=[];}
async function call(route,body={}){
 return new Promise((resolve,reject)=>{
  const res={statusCode:200,status(code){this.statusCode=code;return this;},json(data){resolve({status:this.statusCode,data});}};
  Promise.resolve(routes[route]({params:{id:base.id},body},res)).catch(reject);
 });
}
const complete='POST /work/items/:id/complete',patch='PATCH /work/items/:id';
test('generic complete and PATCH done cannot hide an unverified Tuku-PM dispatch',async()=>{
 for(const route of [complete,patch]){
  reset({requested_agent_id:'tuku-pm',state:'review'});
  const out=await call(route,{status:'done'});
  assert.equal(out.status,409);
  assert.equal(out.data.code,'AGENT_ACCEPTANCE_REQUIRED');
  assert.equal(updates,0);assert.equal(events,0);assert.equal(row.status,'waiting');
 }
});
test('ordinary Work and other agents retain the generic completion journey',async()=>{
 for(const route of [complete,patch]){
  for(const d of [null,{requested_agent_id:'document-knowledge',state:'review'},{requested_agent_id:'tuku-pm',state:'completed'}]){
   reset(d);const out=await call(route,{status:'done'});assert.equal(out.status,200);assert.equal(out.data.item.status,'done');assert.equal(updates,1);assert.equal(events,1);
  }
 }
});
test('pending Tuku-PM work can still be edited and missing work returns 404',async()=>{
 reset({requested_agent_id:'tuku-pm',state:'review'});const edit=await call(patch,{status:'ready',title:'Updated title'});assert.equal(edit.status,200);assert.equal(updates,1);
 reset(null,false);assert.equal((await call(complete)).status,404);
 reset(null,false);assert.equal((await call(patch,{status:'done'})).status,404);
});
