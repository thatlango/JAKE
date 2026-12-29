const { test, expect } = require('@playwright/test');

test('opportunity details are read-only, complete, editable on demand and responsive', async ({page}) => {
  const deadline = new Date(Date.now()+3*86400000).toISOString().slice(0,10);
  let record = {
    id:'opp-detail-fixture', title:'Institutional resource mobilisation manual with a long descriptive title',
    org:'Example organisation', audience:'Both', opportunity_type:'Consultancy', stage:'Watching',
    deadline, value_amount:15000, currency:'USD', location:'Northern Uganda', fit_score:4,
    opportunity_summary:'First paragraph.\n\nSecond paragraph.', description:'Original description.',
    mandatory_requirements:['Three references'], deliverables:['Final manual'], application_requirements:['Technical proposal'],
    next_action:'Draft application', notes:'Evidence notes', source_url:'https://example.org/notice',
    source_context:'A'.repeat(650), proposal_count:0
  };
  let writes=0;
  await page.route('**/auth/session',route=>route.fulfill({json:{authenticated:true,user:{name:'Fixture user'}}}));
  await page.route(url=>url.pathname.startsWith('/api/'),async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/api/opportunities')return route.fulfill({json:{opportunities:[record],watches:[],proposals:[],sources:[],summary:{}}});
    if(path==='/api/opportunities/'+record.id&&route.request().method()==='PATCH'){
      writes++;record={...record,...route.request().postDataJSON()};return route.fulfill({json:{opportunity:record}});
    }
    if(path==='/api/opportunities/outside-list')return route.fulfill({json:{opportunity:{...record,id:'outside-list',title:'Outside the list'}}});
    return route.fulfill({status:404,json:{error:'Not found'}});
  });
  await page.goto('/?module=opportunities');
  const row=page.locator('#opportunity-row-urgent-'+record.id);
  await row.click();
  await expect(page.getByRole('heading',{name:record.title,exact:true})).toBeFocused();
  await expect(page.locator('.opp-detail input')).toHaveCount(0);
  await expect(page.getByText('Three references',{exact:true})).toBeVisible();
  await expect(page.getByText('Final manual',{exact:true})).toBeVisible();
  await expect(page.getByText('Evidence notes',{exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Open source'})).toHaveAttribute('href','https://example.org/notice');
  await page.getByRole('button',{name:'Edit opportunity'}).click();
  await page.getByLabel('Title',{exact:true}).fill('Unsaved title');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Edit opportunity'})).toBeFocused();
  expect(writes).toBe(0);
  await page.getByRole('button',{name:'Edit opportunity'}).click();
  await page.getByLabel('Title',{exact:true}).fill('Updated opportunity');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Updated opportunity',exact:true})).toBeVisible();
  await expect(page.getByRole('status').filter({hasText:'Opportunity saved.'})).toBeVisible();
  expect(writes).toBe(1);
  for(const width of [320,390,768,1024,1440]){
    await page.setViewportSize({width,height:900});
    const fits=await page.locator('.opp-detail').evaluate(node=>node.scrollWidth<=node.clientWidth+1);
    expect(fits,'Detail fits at '+width).toBe(true);
  }
  await page.getByRole('button',{name:'Back to opportunities'}).click();
  await expect(row).toBeFocused();
  await page.getByRole('button',{name:'Pipeline',exact:true}).click();
  await page.locator('#opportunity-card-'+record.id).click();
  await expect(page).toHaveURL(/view=pipeline/);
  await page.goBack();
  await expect(page.locator('#opportunity-card-'+record.id)).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading',{name:'Updated opportunity',exact:true})).toBeVisible();
  await page.goto('/opportunities/outside-list?view=watches');
  await expect(page.getByRole('heading',{name:'Outside the list'})).toBeVisible();
  await page.goto('/opportunities/missing');
  await expect(page.getByText('Opportunity not found.',{exact:true})).toBeVisible();
});
