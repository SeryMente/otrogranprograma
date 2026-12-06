const {test,expect}=require('@playwright/test');
const {mockPublic}=require('./lib/finance-fixture.cjs');
const url='http://127.0.0.1:4173/';
for(const [width,height] of [[240,320],[320,568],[390,844],[768,1024],[1280,900]]){
 test('public finances distinct accessible layout '+width+'x'+height,async({page})=>{
  await page.setViewportSize({width,height});
  await mockPublic(page);
  await page.goto(url+'transparencia.html');
  await expect(page.locator('#load-state')).toContainText('Libro consultado');
  await expect(page.locator('.public-identity')).toContainText('Servidor público freelancer');
  await expect(page.locator('.public-identity')).toContainText('sin cargo ni representación gubernamental');
  const layout=await page.evaluate(()=>{
   const a=document.querySelector('#goal-card'),b=document.querySelector('#recurring-card'),x=a.getBoundingClientRect(),y=b.getBoundingClientRect(),w=document.documentElement.clientWidth;
   const nodes=[...document.querySelectorAll('.main-elements,.main-elements .card,.card-kicker,.recurring-row,.recurring-top,.distribution-panel,.distribution-row,.tabs button')].filter(e=>e.getClientRects().length);
   return {different:getComputedStyle(a).backgroundColor!==getComputedStyle(b).backgroundColor,columns:Math.abs(x.top-y.top)<2,overlap:x.right>y.left+1&&x.bottom>y.top+1,overflow:document.documentElement.scrollWidth-w,clipped:nodes.filter(e=>e.scrollWidth>e.clientWidth+2||e.getBoundingClientRect().right>w+1).map(e=>e.className||e.tagName)};
  });
  expect(layout.different).toBe(true);expect(layout.columns).toBe(width>720);expect(layout.overlap).toBe(false);expect(layout.overflow).toBeLessThanOrEqual(1);expect(layout.clipped).toEqual([]);
  await expect(page.locator('#recurring-card')).toContainText('Transporte');
  await expect(page.locator('#recurring-card')).toContainText('Salud');
  if(await page.locator('#goal-card .card-action').isVisible()){
   await page.locator('#goal-card .card-action').click();
   await expect(page.locator('#necesidades')).toBeVisible();
   await expect(page.locator('#tab-necesidades')).toBeFocused();
   await page.keyboard.press('Home');
   await expect(page.locator('#resumen')).toBeVisible();
  }
 });
}
test('public identity and financial design are embedded in Normalidad',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await mockPublic(page);
  await page.goto(url+'comunicacion/',{waitUntil:'domcontentloaded'});
 await expect(page.locator('.independent-role')).toContainText('Servidor público freelancer');
 await expect(page.locator('.independent-role')).toContainText('sin cargo ni representación gubernamental');
 await page.locator('#transparency-details>summary').click();
 const frame=page.frameLocator('#transparency-frame');
 await expect(frame.locator('#load-state')).toContainText('Libro consultado');
 await expect(frame.locator('#goal-card')).toBeVisible();
 await expect(frame.locator('#recurring-card')).toBeVisible();
 await expect(frame.locator('#recurring-card')).toContainText('Salud');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
 const inner=await page.locator('#transparency-frame').contentFrame().locator('html').evaluate(e=>e.scrollWidth-e.clientWidth);
 expect(inner).toBeLessThanOrEqual(1);
});
