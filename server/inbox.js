'use strict';
const {emailInsights,ownerAllowed}=require('./personal-intelligence');
const clean=(v,n)=>String(v??'').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,n);
const source=(name,status,account=null)=>({source:name,account,status,unreadCount:null});
const unavailable=(name)=>({accounts:[source(name,'unavailable')],messages:[]});
const disconnected=(name)=>({accounts:[source(name,'not_configured')],messages:[]});
async function json(fetcher,url,options={},timeout=12000){
  const res=await fetcher(url,{...options,signal:AbortSignal.timeout(timeout),redirect:'error'});
  if(!res.ok)throw Error('provider request failed');
  return res.json();
}
function normalizeMessage(m,name,account){
  const date=new Date(m.receivedAt);
  if(!m.id||!Number.isFinite(date.getTime()))return null;
  return {id:clean(m.id,200),source:name,account,sender:clean(m.sender||'Unknown sender',160),
    subject:clean(m.subject||'(No subject)',240),receivedAt:date.toISOString(),unread:m.unread===true,priority:m.priority===true};
}
async function gmail(env,fetcher){
  if(!env.JAKE_GMAIL_CLIENT_ID||!env.JAKE_GMAIL_CLIENT_SECRET||!env.JAKE_GMAIL_REFRESH_TOKEN||!env.JAKE_GMAIL_ACCOUNT)return disconnected('gmail');
  const token=await json(fetcher,'https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({client_id:env.JAKE_GMAIL_CLIENT_ID,client_secret:env.JAKE_GMAIL_CLIENT_SECRET,refresh_token:env.JAKE_GMAIL_REFRESH_TOKEN,grant_type:'refresh_token'})});
  if(!token.access_token)throw Error('missing token');
  const request=(path)=>json(fetcher,'https://gmail.googleapis.com/gmail/v1/users/me/'+path,{headers:{authorization:'Bearer '+token.access_token}});
  const profile=await request('profile');
  if(!profile.emailAddress||profile.emailAddress.toLowerCase()!==env.JAKE_GMAIL_ACCOUNT.toLowerCase())throw Error('unexpected mailbox');
  const account=profile.emailAddress.toLowerCase();
  const [label,listing]=await Promise.all([request('labels/INBOX'),request('messages?labelIds=INBOX&maxResults=15')]);
  const messages=await Promise.all((listing.messages||[]).slice(0,15).map(async item=>{
    const m=await request('messages/'+encodeURIComponent(item.id)+'?format=metadata&metadataHeaders=From&metadataHeaders=Subject');
    const header=(name)=>m.payload?.headers?.find(h=>h.name.toLowerCase()===name)?.value;
    return normalizeMessage({id:m.id,sender:header('from'),subject:header('subject'),receivedAt:Number(m.internalDate),unread:m.labelIds?.includes('UNREAD'),priority:m.labelIds?.includes('IMPORTANT')||m.labelIds?.includes('STARRED')},'gmail',account);
  }));
  return {accounts:[{source:'gmail',account,status:'connected',unreadCount:Number.isSafeInteger(label.messagesUnread)?label.messagesUnread:null}],messages:messages.filter(Boolean)};
}
async function tuku(env,fetcher){
  if(!env.JAKE_TUKUMAIL_INBOX_URL||!env.JAKE_TUKUMAIL_INBOX_SERVICE_TOKEN)return disconnected('tuku');
  const endpoint=new URL(env.JAKE_TUKUMAIL_INBOX_URL);
  if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.pathname!=='/v1/inbox')throw Error('invalid endpoint');
  const body=await json(fetcher,endpoint.toString(),{headers:{authorization:'Bearer '+env.JAKE_TUKUMAIL_INBOX_SERVICE_TOKEN,'x-tuku-owner-id':env.JAKE_INBOX_OWNER_ID}},22000);
  if(!Array.isArray(body.accounts))throw Error('invalid inbox contract');
  if(!body.accounts.length)return disconnected('tuku');
  const accounts=[],messages=[];
  for(const a of body.accounts.slice(0,10)){
    const account=clean(a.account,320).toLowerCase();
    if(!account.endsWith('@tukutuku.org'))throw Error('invalid account');
    const connected=a.status==='connected';
    accounts.push({source:'tuku',account,status:connected?'connected':a.status==='not_authorized'?'not_authorized':'unavailable',transport:connected&&['hostinger','imap'].includes(a.transport)?a.transport:null,unreadCount:connected&&Number.isSafeInteger(a.unreadCount)&&a.unreadCount>=0?a.unreadCount:null});
    if(connected)for(const m of (Array.isArray(a.messages)?a.messages:[]).slice(0,15)){
      const normalized=normalizeMessage(m,'tuku',account);if(normalized)messages.push(normalized);
    }
  }
  return {accounts,messages};
}
async function inboxSnapshot(user,{env=process.env,fetcher=fetch}={}){
  if(!ownerAllowed(user,env))return null;
  const results=await Promise.all([gmail(env,fetcher).catch(()=>unavailable('gmail')),tuku(env,fetcher).catch(()=>unavailable('tuku'))]);
  const accounts=results.flatMap(x=>x.accounts),messages=results.flatMap(x=>x.messages).sort((a,b)=>b.receivedAt.localeCompare(a.receivedAt)).slice(0,50);
  const complete=accounts.every(a=>a.status==='connected'&&Number.isSafeInteger(a.unreadCount));
  return {accounts,messages:emailInsights(messages),unreadCount:complete?accounts.reduce((n,a)=>n+a.unreadCount,0):null,generatedAt:new Date().toISOString()};
}
module.exports={inboxSnapshot};
