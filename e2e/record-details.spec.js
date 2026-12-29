const {test,expect}=require('@playwright/test');

test('Work task details show context and history without editing; Kampala time stays correct',async({page})=>{
  const today=new Date().toISOString().slice(0,10);
  const item={id:'work-fixture',title:'Review application evidence',description:'Complete the evidence register before review.',status:'ready',priority:'high',due_at:today+'T13:00:00Z',estimated_minutes:30,metadata:{completion_definition:'Verified record',evidence_required:'Receipt reference'}};
  let writes=0;
  await page.route('**/auth/session',r=>r.fulfill({json:{authenticated:true,user:{name:'QA user'}}}));
  await page.route(url=>url.pathname.startsWith('/api/'),r=>{
    const path=new URL(r.request().url()).pathname;
    if(r.request().method()!=='GET'){writes++;return r.fulfill({status:422,json:{error:'Unexpected mutation'}});}
    if(path==='/api/work/items/work-fixture')return r.fulfill({json:{item,history:[{event_type:'created',created_at:today+'T10:00:00Z'}]}});
    if(path==='/api/work/today')return r.fulfill({json:{priorities:[item],events:[]}});
    if(path==='/api/work/items')return r.fulfill({json:{items:[item]}});
    if(path==='/api/work/inbox')return r.fulfill({json:{items:[]}});
    if(path==='/api/work/projects')return r.fulfill({json:{projects:[]}});
    if(path==='/api/portfolio')return r.fulfill({json:{daily_outcomes:[item]}});
    return r.fulfill({status:404,json:{error:'Fixture not found'}});
  });
  await page.goto('/?module=work');
  await page.getByRole('button',{name:item.title,exact:true}).click();
  const detail=page.getByRole('dialog');
  await expect(detail.getByRole('heading',{name:item.title})).toBeVisible();
  await expect(detail.getByText(item.description)).toBeVisible();
  await expect(detail.getByText('Receipt reference')).toBeVisible();
  await expect(detail.getByText(/created ·/)).toBeVisible();
  await expect(detail.getByText(today+' 16:00')).toBeVisible();
  await expect(detail.locator('input,textarea')).toHaveCount(0);
  await detail.getByRole('button',{name:'Edit work item'}).click();
  await expect(page.locator('input[type=datetime-local]')).toHaveValue(today+'T16:00');
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(detail.getByText('Verified record')).toBeVisible();
  expect(writes).toBe(0);
  await page.keyboard.press('Escape');
  await expect(detail).toHaveCount(0);
  await page.goto('/work/work-fixture');
  await expect(detail.getByText('Verified record')).toBeVisible();
});

test('Calendar opens local and Google commitment details, preserving read-only Google boundary',async({page})=>{
  const today=new Date().toISOString().slice(0,10);
  const local={id:'event-local',title:'Local planning session',date:today,starts_at:today+'T06:00:00Z',ends_at:today+'T07:00:00Z',type:'meeting',source:'jakeos',notes:'Prepare materials'};
  const google={id:'event-google',title:'External commitment',date:today,starts_at:today+'T10:00:00Z',type:'meeting',source:'google',notes:'External invitation'};
  let writes=0;
  await page.route('**/auth/session',r=>r.fulfill({json:{authenticated:true,user:{name:'QA user'}}}));
  await page.route(url=>url.pathname.startsWith('/api/'),r=>{
    const path=new URL(r.request().url()).pathname;
    if(r.request().method()!=='GET'){writes++;return r.fulfill({status:422,json:{error:'Unexpected mutation'}});}
    if(path==='/api/calendar/events')return r.fulfill({json:{events:[local]}});
    if(path==='/api/gcal/status')return r.fulfill({json:{configured:true,connected:true}});
    if(path==='/api/gcal/events')return r.fulfill({json:{events:[google]}});
    return r.fulfill({status:404,json:{error:'Fixture not found'}});
  });
  await page.goto('/?module=calendar');
  await page.getByRole('button',{name:/Local planning session/}).click();
  const detail=page.getByRole('dialog');
  await expect(detail.getByRole('heading',{name:local.title})).toBeVisible();
  await expect(detail.getByText('Prepare materials')).toBeVisible();
  await expect(detail.getByText(/09:00–10:00 EAT/)).toBeVisible();
  await expect(detail.locator('input,textarea')).toHaveCount(0);
  await detail.getByRole('button',{name:'Edit event'}).click();
  await expect(detail.getByRole('textbox',{name:'Title',exact:true})).toHaveValue(local.title);
  await expect(detail.locator('input[type=time]')).toHaveValue('09:00');
  await detail.getByRole('button',{name:'Cancel'}).click();
  await expect(detail.getByRole('heading',{name:local.title})).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:/External commitment/}).click();
  await expect(detail.getByText('Google Calendar (read only)')).toBeVisible();
  await expect(detail.getByRole('button',{name:'Edit event'})).toHaveCount(0);
  await expect(detail.getByRole('button',{name:'Mark done'})).toHaveCount(0);
  await expect(detail.getByText('External invitation')).toBeVisible();
  expect(writes).toBe(0);
  await page.setViewportSize({width:320,height:780});
  expect(await detail.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
});
