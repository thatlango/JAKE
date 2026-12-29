'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../server/overview'),'utf8');
test('Executive totals use the same Kampala expiry policy as Opportunities',async()=>{
 const rows=[
  {stage:'Drafting',deadline:'2020-01-01',value_amount:'999999',currency:'USD',fit_score:5},
  {stage:'Submitted',deadline:'2020-01-01',value_amount:'100',currency:'USD',fit_score:4},
  {stage:'Watching',deadline:null,value_amount:'20',currency:'USD',relevance_score:80},
  {stage:'Closed',value_amount:'500',currency:'USD'},
  {stage:'Qualifying',deadline:new Date(Date.now()+86400000).toISOString(),value_amount:'50',currency:'UGX'}
 ];
 const db={query:async sql=>({rows:sql.includes('SELECT stage,deadline,submitted_at,decision_at')?rows:[]}),get:async()=>null};
 const mod={exports:{}};
 vm.runInNewContext(source,{require:k=>k==='./db'?db:k==='./estate'?{fetchEstateSnapshot:async()=>({}),compactEstate:()=>null}:require('../server/opportunity-state'),module:mod,Date,Number,Object,JSON,String});
 const overview=await mod.exports.commandCenterOverview();
 assert.equal(overview.pipeline.active,3);
 assert.equal(overview.pipeline.active_value_usd,120);
 assert.equal(overview.pipeline.deadlines_14d,1);
 assert.equal(overview.opportunities.high_relevance,2);
});
