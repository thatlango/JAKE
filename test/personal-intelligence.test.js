'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {deadlineCandidate,emailInsights,calendarInsights,ownerAllowed,followupInput}=require('../server/personal-intelligence');
test('only explicit unambiguous valid dates near deadline language',()=>{
  assert.equal(deadlineCandidate('Application deadline: 5 January 2027'),'2027-01-05');
  assert.equal(deadlineCandidate('Due 2027-02-30'),null);
  assert.equal(deadlineCandidate('Deadline 05/01/27'),null);
  assert.equal(deadlineCandidate('Meeting 2027-01-05'),null);
  assert.equal(deadlineCandidate('Deadline 2027-01-05 or 2027-01-06'),null);
});
test('signals are suggestions, never reply detection',()=>{
  const [m]=emailInsights([{subject:'Action required',unread:true,priority:false,receivedAt:'2026-12-12T00:00:00Z'}],new Date('2026-12-15T00:00:00Z'));
  assert.equal(m.needsReview,true);assert.equal(m.reviewReasons.length,2);assert.equal(m.deadlineCandidate,null);
});
test('calendar ignores planning anchors, merges busy times, detects overlaps',()=>{
  const x=(kind,id,a,b)=>({kind,id,title:id,starts_at:'2026-12-15T'+a+':00+03:00',ends_at:'2026-12-15T'+b+':00+03:00'});
  const d={timezone:'Africa/Kampala',date:'2026-12-15',timeline:[x('block','anchor','07:30','18:30'),x('event','a','10:00','11:00'),x('task','b','10:30','12:00')]};
  const result=calendarInsights(d,new Date('2026-12-15T08:00:00+03:00'));
  assert.equal(result.conflictCount,1);assert.equal(result.freeMinutes,510);assert.equal(result.freeSlots.length,2);
});
test('followup idempotency key isolates owners and confirms date',()=>{
  const request={source:'gmail',account:'a@example.com',messageId:'id',subject:'Review',days:1},now=new Date('2026-12-15T22:00:00+03:00');
  const a=followupInput('a',request,now),b=followupInput('a',{...request,days:3},now);
  assert.equal(a.id,b.id);assert.notEqual(a.id,followupInput('b',request,now).id);
  assert.equal(a.dueAt,'2026-12-16T06:00:00.000Z');assert.equal(followupInput('a',{...request,days:0},now),null);
  assert.equal(ownerAllowed({provider:'test',coreUserId:'a'},{JAKE_INBOX_OWNER_ID:'a'}),false);
});
