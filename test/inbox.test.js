'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {inboxSnapshot}=require('../server/inbox');
const env={JAKE_INBOX_OWNER_ID:'owner',JAKE_GMAIL_CLIENT_ID:'client',JAKE_GMAIL_CLIENT_SECRET:'secret',JAKE_GMAIL_REFRESH_TOKEN:'refresh',JAKE_GMAIL_ACCOUNT:'owner@example.com',JAKE_TUKUMAIL_INBOX_URL:'https://mail.example/v1/inbox',JAKE_TUKUMAIL_INBOX_SERVICE_TOKEN:'service'};
const owner={coreUserId:'owner',provider:'tuku'};
test('wrong identity or test bearer cannot read inbox',async()=>{
  const fetcher=()=>{throw Error('must not fetch')};
  assert.equal(await inboxSnapshot({coreUserId:'other',provider:'tuku'},{env,fetcher}),null);
  assert.equal(await inboxSnapshot({coreUserId:'owner',provider:'test'},{env,fetcher}),null);
});
test('merges sources, counts and orders metadata only',async()=>{
  const fetcher=async(url,opts)=>{
    assert.equal(opts.redirect,'error');
    let body;
    if(url.includes('oauth2'))body={access_token:'access'};
    else if(url.endsWith('/profile'))body={emailAddress:'owner@example.com'};
    else if(url.endsWith('/labels/INBOX'))body={messagesUnread:2};
    else if(url.includes('messages?'))body={messages:[{id:'a'}]};
    else if(url.includes('messages/a?format=metadata'))body={id:'a',internalDate:'1760000000000',labelIds:['UNREAD'],payload:{headers:[{name:'Subject',value:'Hello'}]}};
    else if(url==='https://mail.example/v1/inbox')body={accounts:[{account:'jacob@tukutuku.org',status:'connected',unreadCount:3,messages:[{id:'b',receivedAt:'2026-12-15T10:00:00Z',sender:'Tuku',subject:'Business',unread:true}]}]};
    else throw Error('unexpected');
    return {ok:true,json:async()=>body};
  };
  const result=await inboxSnapshot(owner,{env,fetcher});
  assert.equal(result.unreadCount,5);
  assert.deepEqual(result.messages.map(x=>x.source),['tuku','gmail']);
  assert.ok(!JSON.stringify(result).includes('secret'));
});
test('partial provider outage cannot become zero unread',async()=>{
  const result=await inboxSnapshot(owner,{env,fetcher:async()=>{throw Error('sensitive error')}});
  assert.equal(result.unreadCount,null);assert.equal(result.accounts[0].status,'unavailable');
  assert.ok(!JSON.stringify(result).includes('sensitive error'));
});
