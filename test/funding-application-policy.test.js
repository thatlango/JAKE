'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {actor,parseInput,applyChange,timestamp,isProofComplete}=require('../server/funding-application-policy');
const identity='owner-001',now=new Date('2026-12-29T03:10:00Z');
const proof={state:'submitted_verified',submitted_at:'2026-12-28T09:00:00+03:00',submission_channel:'Portal',submission_reference:'received-123',reason:'Reviewed real portal confirmation',confirm_evidence:true};
const input=(v,creating=true)=>parseInput(v,{creating});
const apply=(previous,data)=>applyChange(previous,input(data),identity,now);
test('requires trusted Tuku core identity; client fields cannot forge owner or verification',()=>{
  assert.throws(()=>actor({user:{email:'spoof'}}),e=>e.status===401);
  assert.equal(actor({tukuUser:{coreUserId:identity}}),identity);
  for(const k of ['owner_core_id','verified_by','verified_at','work_item_id'])assert.throws(()=>input({[k]:'spoof'}),/Unsupported/);
});
test('draft completion does not verify submission',()=>{
  const d=apply(null,{state:'draft',initiative:'TukuIQ',next_action:'Prepare actual bid'}).next;
  assert.equal(d.verified_at,null);assert.equal(d.verified_by,'');
  const ready=apply(d,{state:'ready',reason:'Draft and review completed'}).next;
  assert.equal(ready.verified_at,null);assert.equal(ready.state,'ready');
});
test('historical reported unverified submission may have no date or proof',()=>{
  const d=apply(null,{state:'submitted_unverified',reason:'Historic draft found but no receipt'}).next;
  assert.equal(d.verified_at,null);assert.equal(d.submitted_at,null);
});
test('verified submission rejects missing evidence, missing confirmation or missing reason',()=>{
  assert.throws(()=>apply(null,{state:'submitted_verified',reason:'Test',confirm_evidence:true}),/requires date/);
  assert.throws(()=>apply(null,{...proof,confirm_evidence:false}),/Confirm/);
  assert.throws(()=>apply(null,{...proof,reason:''}),/reason/);
  assert.throws(()=>apply(null,{...proof,submitted_at:'2027-01-01T00:00:00+03:00'}),/future/);
  assert.throws(()=>apply(null,{...proof,submission_reference:'  ',receipt_url:'  '}),/requires date/);
});
test('manual evidence confirmation records actual actor and time, normalized Kampala timestamp',()=>{
  const result=apply(null,proof);
  assert.equal(result.next.verified_by,identity);
  assert.equal(result.next.verified_at,now.toISOString());
  assert.equal(result.next.submitted_at,'2026-12-28T06:00:00.000Z');
  assert.equal(result.confirmed,true);
  assert.equal(isProofComplete(result.next),true);
});
test('HTTPS restricted-access receipt instead of reference is allowed, unsafe URL rejected',()=>{
  for(const href of ['http://example.test/receipt','javascript:alert(1)','https://user:pass@example.test/receipt','https://'])assert.throws(()=>input({...proof,receipt_url:href}),/HTTPS/);
  const d=apply(null,{...proof,submission_reference:'',receipt_url:'https://example.test/restricted/receipt'}).next;
  assert.ok(d.verified_at);assert.equal(d.receipt_url,'https://example.test/restricted/receipt');
});
test('review and award require already recorded verified submission; preserve verification on ordinary edit',()=>{
  assert.throws(()=>apply(null,{...proof,state:'awarded'}),/Record verified submission/);
  const verified=apply(null,proof).next;
  const edited=apply(verified,{initiative:'ECITAA'}).next;
  assert.equal(edited.verified_at,verified.verified_at);
  const review=apply(edited,{state:'under_review',reason:'Funder acknowledged review'}).next;
  assert.equal(review.verified_by,identity);
  const award=apply(review,{state:'awarded',reason:'Confirmed award notification'}).next;
  assert.ok(award.verified_at);
});
test('changed evidence requires explicit correction reason and confirmation; demotion clears proof flag',()=>{
  const v=apply(null,proof).next;
  assert.throws(()=>apply(v,{submission_reference:'new-ref',confirm_evidence:true}),/reason/);
  assert.throws(()=>apply(v,{submission_reference:'new-ref',reason:'Correction'}),/Confirm/);
  const changed=apply(v,{submission_reference:'new-ref',reason:'Correction',confirm_evidence:true});
  assert.equal(changed.confirmed,true);
  assert.equal(changed.next.submission_reference,'new-ref');
  const back=apply(changed.next,{state:'submitted_unverified',reason:'Receipt cannot be confirmed'}).next;
  assert.equal(back.verified_at,null);assert.equal(back.verified_by,'');
});
test('strict timezone, impossible dates and stale write token validation',()=>{
  assert.throws(()=>timestamp('2026-12-29T10:00','deadline'),/time zone/);
  assert.throws(()=>timestamp('2026-02-30T10:00:00+03:00','deadline'),/Invalid/);
  assert.throws(()=>timestamp('2026-12-29T25:00:00+03:00','deadline'),/Invalid/);
  assert.throws(()=>input({state:'draft'},false),e=>e.status===409);
  assert.equal(input({state:'draft',version:2},false).version,2);
  assert.throws(()=>input({state:'invented'}),/Invalid application state/);
});
