const {test}=require('node:test');
const assert=require('node:assert/strict');
const server=require('../server/opportunity-state');
const clientImport=import('../client/src/modules/opportunity-state.mjs');
const now=new Date('2026-12-29T21:00:00Z'); // midnight, 30 Dec, Kampala
const record=(id,stage,deadline,extra={})=>({id,stage,deadline,...extra});
const records=[
 record('expired','Watching','2026-12-29'),
 record('today','Discover','2026-12-30'),
 record('due','Qualifying','2027-01-13'),
 record('later','Watching','2027-01-14'),
 record('submitted','Submitted','2026-12-20'),
 record('decision','Decision','2026-12-20'),
 record('won','Won','2026-12-20'),
 record('lost','Lost','2026-12-20'),
 record('closed','Closed','2026-12-20'),
 record('evidence','Drafting','2026-12-20',{submitted_at:'2026-12-20T00:00:00Z'}),
 record('unknown','Watching',null),
 record('invalid','Watching','2026-02-30'),
 record('time-past','Pursuing','2026-12-29T23:59:59+03:00'),
 record('time-future','Pursuing','2026-12-29T23:59:59Z'),
 record('time-local','Pursuing','2026-12-29T23:59')
];
test('client and server Kampala expiry share exactly the same policy at midnight',async()=>{
 const c=await clientImport;
 for(const m of [server,c]){
  assert.equal(m.kampalaDay(now),'2026-12-30');
  const stats=m.opportunityStats(records,now);
  assert.deepEqual(stats.expired.map(o=>o.id),['expired','time-past','time-local']);
  assert.deepEqual(stats.due.map(o=>o.id),['time-future','today','due']);
  assert(stats.active.some(o=>o.id==='submitted'));
  assert(stats.active.some(o=>o.id==='decision'));
  assert(stats.active.some(o=>o.id==='evidence'));
  for(const id of ['won','lost','closed']){assert(stats.visible.some(o=>o.id===id));assert(!stats.active.some(o=>o.id===id));}
  assert(stats.active.some(o=>o.id==='invalid'));
  assert.equal(m.expiredLead({...records[0],deadline:'2027-01-01'},now),false);
  assert.equal(m.expiredLead(records[0],new Date('2026-12-29T20:59:59Z')),false);
 }
 assert.deepEqual(c.opportunityStats(records,now),server.opportunityStats(records,now));
});
test('date and timestamp validation never treats invalid or missing deadlines as expired',async()=>{
 const c=await clientImport;
 for(const m of [server,c]){
  for(const value of ['',null,'2026-02-30','2026-13-02','2026-12-29T29:00Z','not-a-date','2026-12-29 12:00Z junk'])assert.equal(m.expiredLead({stage:'Watching',deadline:value},now),false);
  assert.equal(m.deadlineInfo('2024-02-29').kind,'date');
  assert.equal(m.deadlineInfo('2025-02-29').kind,'invalid');
  assert.equal(m.deadlineInfo('2027-01-01 10:00').ms,Date.parse('2027-01-01T07:00Z'));
  assert.equal(m.deadlineLabel(record('x','Watching','2026-12-29'),now),'1d past deadline');
 }
});
test('quality gaps distinguish recorded evidence from missing, invalid, or merely partial data',async()=>{
 const c=await clientImport;
 const full={deadline:'2027-01-03',source_url:'https://example.org/notice',source_verified_at:'2026-12-29T10:00:00Z',fit_score:4,relevance_score:0,assessed_at:'2026-12-29T10:00:00Z',assessment_status:'Verified',fit_summary:'Why fit',eligibility_status:'Eligible',opportunity_summary:'What is needed',next_action:'Draft response'};
 for(const m of [server,c]){
  assert.deepEqual(m.qualityGaps(full),[]);
  assert.deepEqual(m.qualityGaps({...full,deadline:'2026-02-30',source_url:'javascript:alert(1)',source_verified_at:null,fit_score:0,assessment_status:'Partial',eligibility_status:'Conditional',opportunity_summary:'',next_action:''}),['deadline','source','score','assessment','verification','eligibility','summary','action']);
  assert(m.qualityGaps({...full,source_verified_at:'not a timestamp'}).includes('verification'));
  assert.equal(m.validSourceUrl('https://user:pass@example.org'),null);
 }
});
