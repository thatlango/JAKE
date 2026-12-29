// Shared opportunity policy. server/opportunity-state.js is the CommonJS mirror;
// test/opportunity-state.test.js enforces equivalent behavior.
const leadStages=new Set(['Discover','Watching','Qualifying','Pursuing','Drafting']);
const historical=new Set(['Won','Lost','Closed']);
const ugandaClock=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Kampala',year:'numeric',month:'2-digit',day:'2-digit'});
const trim=v=>String(v??'').trim();
function kampalaDay(value=new Date()){
  const p=Object.fromEntries(ugandaClock.formatToParts(value).map(x=>[x.type,x.value]));
  return p.year+'-'+p.month+'-'+p.day;
}
const validDay=value=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const parsed=new Date(value+'T00:00:00Z');
  return !Number.isNaN(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;
};
// Date-only deadlines expire at the end of the Kampala calendar day. A timestamp
// with an explicit offset is compared as an instant; an offset-less ISO time is
// interpreted as Kampala local time (UTC+03:00).
function deadlineInfo(value){
  const raw=trim(value);
  if(!raw)return {kind:'missing'};
  const day=raw.slice(0,10);
  if(!validDay(day))return {kind:'invalid'};
  if(raw===day)return {kind:'date',day};
  const suffix=raw.slice(10);
  if(!/^[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-](?:0\d|1[0-4]):?[0-5]\d)?$/i.test(suffix))return {kind:'invalid'};
  const zoned=/(?:Z|[+-]\d{2}:?\d{2})$/i.test(suffix)?raw:raw+'+03:00';
  const ms=Date.parse(zoned.replace(' ','T'));
  return Number.isFinite(ms)?{kind:'timestamp',ms,day:kampalaDay(new Date(ms))}:{kind:'invalid'};
}
function deadlinePassed(o,now=new Date()){
  const info=deadlineInfo(o.deadline);
  return info.kind==='date'?info.day<kampalaDay(now):info.kind==='timestamp'?info.ms<now.getTime():false;
}
function isUnsubmittedLead(o){
  return leadStages.has(o.stage)&&!trim(o.submitted_at)&&!trim(o.decision_at);
}
const expiredLead=(o,now=new Date())=>isUnsubmittedLead(o)&&deadlinePassed(o,now);
const activeOpportunity=(o,now=new Date())=>!historical.has(o.stage)&&!expiredLead(o,now);
function dueSoon(o,now=new Date(),days=14){
  if(!isUnsubmittedLead(o)||deadlinePassed(o,now))return false;
  const info=deadlineInfo(o.deadline);
  return (info.kind==='date'||info.kind==='timestamp')&&info.day<=kampalaDay(new Date(now.getTime()+days*86400000));
}
function deadlineSort(o){
  const info=deadlineInfo(o.deadline);
  return info.kind==='date'?Date.parse(info.day+'T23:59:59.999+03:00'):info.kind==='timestamp'?info.ms:Infinity;
}
function deadlineLabel(o,now=new Date()){
  const info=deadlineInfo(o.deadline);
  if(info.kind==='missing')return 'No deadline';
  if(info.kind==='invalid')return 'Invalid deadline';
  const today=kampalaDay(now);
  const days=Math.round((Date.parse(info.day+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000);
  if(days===0)return deadlinePassed(o,now)?'Passed today':'Today';
  if(days===1)return 'Tomorrow';
  if(days<0)return Math.abs(days)+'d past deadline';
  if(days<7)return 'In '+days+'d';
  return new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Kampala'}).format(new Date(info.day+'T12:00:00Z'));
}
function validSourceUrl(value){
  try{const u=new URL(trim(value));return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
const QUALITY_FIELDS=[
  ['deadline','Missing / invalid deadline'],
  ['source','Missing / invalid source link'],
  ['score','No fit or relevance score'],
  ['assessment','Assessment incomplete'],
  ['verification','Source verification not recorded'],
  ['eligibility','Eligibility needs verification'],
  ['summary','No opportunity summary'],
  ['action','No next action']
];
const validRecordedTime=value=>trim(value)!==''&&Number.isFinite(new Date(value).getTime());
function qualityGaps(o){
  const gaps=[];
  if(['missing','invalid'].includes(deadlineInfo(o.deadline).kind))gaps.push('deadline');
  if(!validSourceUrl(o.source_url))gaps.push('source');
  if(!(Number(o.fit_score)>0&&Number(o.fit_score)<=5)&&!(Number(o.relevance_score)>0&&Number(o.relevance_score)<=100))gaps.push('score');
  if(!validRecordedTime(o.assessed_at)||o.assessment_status!=='Verified'||!trim(o.fit_summary))gaps.push('assessment');
  if(!validRecordedTime(o.source_verified_at)||!validSourceUrl(o.source_url))gaps.push('verification');
  if(!['Eligible','Not eligible'].includes(o.eligibility_status))gaps.push('eligibility');
  if(!trim(o.opportunity_summary))gaps.push('summary');
  if(!trim(o.next_action))gaps.push('action');
  return gaps;
}
function opportunityStats(records,now=new Date()){
  const expired=records.filter(o=>expiredLead(o,now)),active=records.filter(o=>activeOpportunity(o,now));
  return {expired,active,visible:records.filter(o=>!expiredLead(o,now)),discover:active.filter(o=>o.stage==='Discover'),due:active.filter(o=>dueSoon(o,now)).sort((a,b)=>deadlineSort(a)-deadlineSort(b)),quality:active.map(record=>({record,gaps:qualityGaps(record)})).filter(row=>row.gaps.length)};
}
module.exports={kampalaDay,deadlineInfo,deadlinePassed,isUnsubmittedLead,expiredLead,activeOpportunity,dueSoon,deadlineSort,deadlineLabel,validSourceUrl,QUALITY_FIELDS,qualityGaps,opportunityStats};
