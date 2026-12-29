const {test,expect}=require('@playwright/test');

test('expired leads and data-quality review keep application history and reopen correctly',async({page})=>{
  const expiredDate='2020-01-01',futureDate='2035-01-01';
  let records=[
    {id:'late',title:'Fixture expired draft',org:'Fixture org',stage:'Pursuing',deadline:expiredDate,fit_score:5,watch_profile_id:'watch-1'},
    {id:'newlate',title:'Fixture expired discovery',org:'Fixture org',stage:'Discover',deadline:expiredDate,watch_profile_id:'watch-1'},
    {id:'submitted',title:'Fixture submitted application',org:'Fixture org',stage:'Submitted',deadline:expiredDate,watch_profile_id:'watch-1'},
    {id:'open',title:'Fixture open opportunity',org:'Fixture org',stage:'Watching',deadline:futureDate,watch_profile_id:'watch-1',source_url:'https://example.org/notice',fit_score:4},
    {id:'complete',title:'Fixture complete opportunity',org:'Fixture org',stage:'Watching',deadline:futureDate,watch_profile_id:'watch-1',source_url:'https://example.org/verified',fit_score:5,fit_summary:'Recorded evidence',assessment_status:'Verified',assessed_at:'2026-12-28T00:00:00Z',source_verified_at:'2026-12-28T00:00:00Z',eligibility_status:'Eligible',next_action:'Respond',opportunity_summary:'Scope'}
  ];
  let writes=[];
  await page.route('**/auth/session',route=>route.fulfill({json:{authenticated:true,user:{name:'Fixture user'}}}));
  await page.route(url=>url.pathname.startsWith('/api/'),async route=>{
    const url=new URL(route.request().url()),path=url.pathname,method=route.request().method();
    if(path==='/api/opportunities'&&method==='GET')return route.fulfill({json:{opportunities:records,sources:[],proposals:[],watches:[{id:'watch-1',name:'Fixture watch',active:true,cadence:'Daily'}],summary:{active:999,due14:999}}});
    const id=path.split('/').pop(),record=records.find(o=>o.id===id);
    if(path.startsWith('/api/opportunities/')&&method==='PATCH'&&record){
      const payload=route.request().postDataJSON();writes.push(payload);
      records=records.map(o=>o.id===id?{...o,...payload}:o);
      return route.fulfill({json:{opportunity:records.find(o=>o.id===id)}});
    }
    if(path.startsWith('/api/opportunities/')&&record)return route.fulfill({json:{opportunity:record}});
    return route.fulfill({status:404,json:{error:'Not found'}});
  });
  await page.goto('/?module=opportunities');
  await expect(page.getByText('2 of 3 active opportunities need review',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Discover',exact:true}).click();
  await expect(page.getByText('No untriaged discoveries')).toBeVisible();
  await page.getByRole('button',{name:'Pipeline',exact:true}).click();
  await expect(page.getByText('Fixture submitted application',{exact:true})).toBeVisible();
  await expect(page.getByText('Fixture expired draft',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Watches',exact:true}).click();
  await expect(page.getByText('Daily · 3 active · 3 tracked · 2 expired')).toBeVisible();
  await expect(page.getByText('Fixture expired discovery',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Expired',exact:true}).click();
  await page.getByText('Fixture expired draft',{exact:true}).click();
  await expect(page.getByText('This unsubmitted lead is expired.',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Start proposal'})).toBeDisabled();
  await page.getByRole('button',{name:'Review deadline / edit'}).click();
  await page.getByLabel('Deadline',{exact:true}).fill(futureDate);
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.getByText('Opportunity saved.',{exact:true})).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0].deadline).toBe(futureDate);
  expect(writes[0].sourceChecked).toBe(false);
  expect(writes[0].assessmentRecorded).toBe(false);
  await page.getByRole('button',{name:'Back to opportunities'}).click();
  await expect(page.getByText('Fixture expired draft',{exact:true})).toHaveCount(0);
  await expect(page.getByText('Fixture expired discovery',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Data quality',exact:true}).click();
  await page.getByRole('combobox',{name:'Filter by issue'}).selectOption('source');
  await expect(page.getByText('2 records requiring review',{exact:true})).toBeVisible();
  await expect(page.getByText('Fixture open opportunity',{exact:true})).toHaveCount(0);
  await page.getByRole('combobox',{name:'Filter by issue'}).selectOption('verification');
  await expect(page.getByText('3 records requiring review',{exact:true})).toBeVisible();
  await page.getByText('Fixture open opportunity',{exact:true}).click();
  await page.getByRole('button',{name:'Edit opportunity'}).click();
  await page.getByText('I checked the original source and recorded the evidence.',{exact:true}).click();
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.getByText('Record a valid original source link and your verification notes before confirming the source check.',{exact:true}).last()).toBeVisible();
  expect(writes).toHaveLength(1);
  await page.getByLabel('Source verification notes').fill('Manual fixture review evidence.');
  await page.getByText('I checked the original source and recorded the evidence.',{exact:true}).click();
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.getByText('Opportunity saved.',{exact:true})).toBeVisible();
  expect(writes[1].sourceChecked).toBe(true);
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:844});
    expect(await page.locator('.opp-detail').evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
  }
  await page.goto('/opportunities/newlate?view=expired');
  await expect(page.getByRole('heading',{name:'Fixture expired discovery',exact:true})).toBeVisible();
  await expect(page.getByText('This unsubmitted lead is expired.',{exact:true})).toBeVisible();
});
