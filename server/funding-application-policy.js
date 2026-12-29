'use strict';

const STATES=['draft','internal_review','ready','submitted_unverified','submitted_verified','under_review','shortlisted','awarded','rejected','withdrawn','missed'];
const VERIFIED_STATES=new Set(['submitted_verified','under_review','shortlisted','awarded','rejected']);
const PRE_STATES=new Set(['draft','internal_review','ready','submitted_unverified']);
const TERMINAL=new Set(['awarded','rejected','withdrawn','missed']);
const EVIDENCE_KEYS=['submitted_at','submission_channel','submission_reference','receipt_url'];
const TEXT_LIMITS={initiative:300,responsible_owner:200,submission_channel:100,submission_reference:500,receipt_url:2000,next_action:2000,reason:500};
const DATE_KEYS=['submitted_at','next_action_due','follow_up_at'];
const ERROR=(msg,status=422)=>Object.assign(new Error(msg),{status});
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);

function cleanText(v,max,key){
  if(v==null)return '';
  if(typeof v!=='string')throw ERROR('Invalid '+key);
  const s=v.trim();
  if(s.length>max)throw ERROR(key+' is too long');
  return s;
}
function timestamp(v,key){
  if(v===null||v==='')return null;
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(v))throw ERROR('Enter '+key.replaceAll('_',' ')+' with a valid time zone');
  const date=new Date(v);
  if(!Number.isFinite(date.getTime()))throw ERROR('Invalid '+key);
  // JS Date normalizes e.g. Feb 30. Reject impossible calendar values.
  const [year,month,day]=v.slice(0,10).split('-').map(Number);
  if(month<1||month>12||day<1||day>new Date(Date.UTC(year,month,0)).getUTCDate())throw ERROR('Invalid '+key);
  return date.toISOString();
}
function url(v){
  if(!v)return '';
  let u;try{u=new URL(v);}catch{throw ERROR('Receipt link must be a valid HTTPS URL');}
  if(u.protocol!=='https:'||!u.hostname||u.username||u.password)throw ERROR('Receipt link must be HTTPS without embedded credentials');
  return v;
}
function actor(req){
  const id=req?.tukuUser?.coreUserId;
  if(typeof id!=='string'||!id.trim()||id.length>200)throw ERROR('Tuku sign-in required',401);
  return id.trim();
}
function parseInput(body,{creating=false}={}){
  if(!body||typeof body!=='object'||Array.isArray(body))throw ERROR('Invalid request');
  const out={};
  for(const [k,limit] of Object.entries(TEXT_LIMITS))if(own(body,k))out[k]=cleanText(body[k],limit,k);
  for(const k of DATE_KEYS)if(own(body,k))out[k]=timestamp(body[k],k);
  if(own(out,'receipt_url'))out.receipt_url=url(out.receipt_url);
  if(own(body,'state')){
    if(!STATES.includes(body.state))throw ERROR('Invalid application state');
    out.state=body.state;
  }
  if(own(body,'confirm_evidence')&&typeof body.confirm_evidence!=='boolean')throw ERROR('Invalid confirmation');
  out.confirm_evidence=body.confirm_evidence===true;
  if(!creating){
    if(!Number.isSafeInteger(body.version)||body.version<1)throw ERROR('Refresh the application before saving',409);
    out.version=body.version;
  }
  // identity, versions, verification timestamp, verification actor, and work ID are server-owned.
  const allowed=new Set([...Object.keys(TEXT_LIMITS),...DATE_KEYS,'state','confirm_evidence','version']);
  for(const key of Object.keys(body))if(!allowed.has(key))throw ERROR('Unsupported field: '+key);
  return out;
}
function isProofComplete(v){
  return !!(v.submitted_at&&v.submission_channel?.trim()&&(v.submission_reference?.trim()||v.receipt_url?.trim()));
}
function sameValue(a,b){
  if(a instanceof Date)a=a.toISOString();
  if(b instanceof Date)b=b.toISOString();
  return (a??'')===(b??'');
}
function applyChange(previous,input,identity,now=new Date()){
  const current=previous||{state:'draft',initiative:'',responsible_owner:'',submitted_at:null,submission_channel:'',submission_reference:'',receipt_url:'',verified_at:null,verified_by:'',next_action_due:null,follow_up_at:null};
  const next={...current};
  for(const key of ['state','initiative','responsible_owner',...DATE_KEYS,'submission_channel','submission_reference','receipt_url'])
    if(own(input,key))next[key]=input[key];

  const stateChanged=next.state!==current.state;
  const evidenceChanged=EVIDENCE_KEYS.some(k=>!sameValue(current[k],next[k]));
  const enteringVerified=VERIFIED_STATES.has(next.state)&&(!VERIFIED_STATES.has(current.state)||evidenceChanged);
  if(next.submitted_at&&new Date(next.submitted_at).getTime()>now.getTime()+5*60000)throw ERROR('Submission time cannot be in the future');
  if(stateChanged&&!input.reason?.trim())throw ERROR('A reason is required for a status change');
  if(evidenceChanged&&VERIFIED_STATES.has(current.state)&&!input.reason?.trim())throw ERROR('A reason is required to correct verified evidence');
  if(TERMINAL.has(current.state)&&stateChanged&&!input.reason?.trim())throw ERROR('A reason is required to reopen an outcome');
  if(VERIFIED_STATES.has(next.state)){
    if(!isProofComplete(next))throw ERROR('Verified submission requires date, channel and a confirmation reference or receipt link');
    // A new record cannot jump directly to an outcome. First establish submission evidence.
    if(!VERIFIED_STATES.has(current.state)&&next.state!=='submitted_verified')throw ERROR('Record verified submission before a review or outcome');
    if(enteringVerified){
      if(!input.confirm_evidence)throw ERROR('Confirm that you reviewed the actual submission evidence');
      next.verified_at=now.toISOString();
      next.verified_by=identity;
    }
    if(!next.verified_at||!next.verified_by)throw ERROR('Submission verification is incomplete');
  } else {
    // Withdrawn/missed may follow a verified submission; retain proof unless corrected.
    if(PRE_STATES.has(next.state)||evidenceChanged){
      next.verified_at=null;
      next.verified_by='';
    }
  }
  return {next,stateChanged,evidenceChanged,confirmed:enteringVerified,changedFields:['state','initiative','responsible_owner',...EVIDENCE_KEYS,'verified_at','verified_by','next_action_due','follow_up_at'].filter(k=>!sameValue(current[k],next[k]))};
}
module.exports={STATES,VERIFIED_STATES,actor,parseInput,applyChange,isProofComplete,timestamp,ERROR};
