'use strict';
const crypto=require('node:crypto');
const DAY=86400000;
const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
function validDate(year,month,day){
  const d=new Date(Date.UTC(year,month-1,day));
  return year>=2000&&year<=2100&&d.getUTCFullYear()===year&&d.getUTCMonth()===month-1&&d.getUTCDate()===day?d.toISOString().slice(0,10):null;
}
function deadlineCandidate(subject){
  const s=String(subject||'');
  if(!/\b(deadline|due|closes?|closing date|submit by|submission by|apply by|applications? close)\b/i.test(s))return null;
  const candidates=[];
  const add=(y,m,d)=>{const date=validDate(+y,+m,+d);if(date)candidates.push(date);};
  for(const x of s.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g))add(x[1],x[2],x[3]);
  for(const x of s.matchAll(/\b(\d{1,2})\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(20\d{2})\b/gi))add(x[3],months.indexOf(x[2].slice(0,3).toLowerCase())+1,x[1]);
  const unique=[...new Set(candidates)];
  return unique.length===1?unique[0]:null;
}
function emailInsights(messages,now=new Date()){
  return messages.map(m=>{
    const subject=String(m.subject||'');
    const reasons=[];
    const deadline=deadlineCandidate(subject);
    if(deadline)reasons.push('Possible deadline in subject');
    if(m.priority)reasons.push('Provider priority flag');
    if(m.unread&&/\b(urgent|action required|approval|please review|response required|payment due|decision required|follow.up)\b/i.test(subject))reasons.push('Action-related unread subject');
    if(m.unread&&now.getTime()-Date.parse(m.receivedAt)>=2*DAY)reasons.push('Unread for at least two days');
    return {...m,needsReview:reasons.length>0,reviewReasons:reasons,deadlineCandidate:deadline};
  });
}
function calendarInsights(day,now=new Date()){
  if(!day||day.timezone!=='Africa/Kampala'||!/^\d{4}-\d{2}-\d{2}$/.test(day.date))return null;
  const start=Date.parse(day.date+'T'+(day.workday?.starts_at||'07:30')+':00+03:00');
  const end=Date.parse(day.date+'T'+(day.workday?.ends_at||'18:30')+':00+03:00');
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return null;
  const remainingStart=Math.min(end,Math.max(start,now.getTime()));
  const seen=new Set();
  const items=(day.timeline||[]).filter(x=>x.kind==='task'||x.kind==='event').map(x=>({id:x.id,title:x.title,kind:x.kind,start:Date.parse(x.starts_at),end:Date.parse(x.ends_at)})).filter(x=>{
    const key=JSON.stringify([x.title,x.start,x.end]);if(!Number.isFinite(x.start)||!Number.isFinite(x.end)||x.end<=x.start||x.end<=remainingStart||x.start>=end||seen.has(key))return false;seen.add(key);return true;
  }).sort((a,b)=>a.start-b.start);
  const conflicts=[];let conflictCount=0;
  for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length&&items[j].start<items[i].end;j++){
    if(Math.min(items[i].end,items[j].end,end)>Math.max(items[i].start,items[j].start,remainingStart)){
      conflictCount++;if(conflicts.length<20)conflicts.push({first:items[i].title,second:items[j].title,startsAt:new Date(Math.max(items[i].start,items[j].start,remainingStart)).toISOString(),endsAt:new Date(Math.min(items[i].end,items[j].end,end)).toISOString()});
    }
  }
  const free=[];let cursor=remainingStart;
  function add(a,b){if(b-a>=15*60000)free.push({startsAt:new Date(a).toISOString(),endsAt:new Date(b).toISOString(),minutes:Math.floor((b-a)/60000)});}
  for(const x of items){const a=Math.max(remainingStart,x.start),b=Math.min(end,x.end);if(a>cursor)add(cursor,a);cursor=Math.max(cursor,b);}
  if(cursor<end)add(cursor,end);
  return {conflictCount,conflicts,freeSlots:free.slice(0,20),freeMinutes:free.reduce((n,x)=>n+x.minutes,0),scope:'remaining_workday_timed_commitments'};
}
function ownerAllowed(user,env=process.env){return !!env.JAKE_INBOX_OWNER_ID&&user?.provider==='tuku'&&user.coreUserId===env.JAKE_INBOX_OWNER_ID;}
function followupInput(owner,body,now=new Date()){
  const source=String(body?.source||''),account=String(body?.account||'').trim().toLowerCase(),messageId=String(body?.messageId||'').trim(),subject=String(body?.subject||'').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,220),days=body?.days;
  if(!['gmail','tuku'].includes(source)||!account||account.length>320||!messageId||messageId.length>200||!subject||![1,3,7].includes(days))return null;
  const digest=crypto.createHash('sha256').update(JSON.stringify([owner,source,account,messageId])).digest('hex');
  // 09:00 Kampala on the chosen future calendar day, not an extracted deadline.
  const local=new Date(now.getTime()+3*3600000);local.setUTCDate(local.getUTCDate()+days);
  return {id:'mail_'+digest,title:'Follow up: '+subject,dueAt:new Date(local.toISOString().slice(0,10)+'T09:00:00+03:00').toISOString()};
}
module.exports={deadlineCandidate,emailInsights,calendarInsights,ownerAllowed,followupInput};
