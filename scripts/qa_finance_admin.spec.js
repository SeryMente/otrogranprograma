const {test,expect}=require('@playwright/test');
const {fresh,envelope}=require('./lib/finance-fixture.cjs');
test('owner capture, review, lost response, exact read-back, and public activity',async({page})=>{
 const rows=[envelope(fresh())];let writes=0;
 await page.route('**/rest/v1/ogp_finance_revisions?*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'*'}});
   if(req.method()==='POST'){const d=req.postDataJSON();writes++;rows.push({...d,published_at:'2026-12-06T00:00:00Z'});if(writes===1)return route.abort('failed');return route.fulfill({json:rows.at(-1)});}
   let r=[...rows].reverse();const id=u.searchParams.get('request_id'),rev=u.searchParams.get('revision');if(id?.startsWith('eq.'))r=r.filter(x=>x.request_id===id.slice(3));if(rev?.startsWith('eq.'))r=r.filter(x=>x.revision===Number(rev.slice(3)));return route.fulfill({json:r.slice(0,Number(u.searchParams.get('limit')||30))});
 });
 await page.route('**/supabase-js@*/**',r=>r.abort());
 await page.goto('http://127.0.0.1:4173/admin/',{waitUntil:'domcontentloaded'});
 await page.evaluate(()=>{
   document.getElementById('auth-view').classList.add('hidden');document.getElementById('dashboard-view').classList.remove('hidden');document.getElementById('panel-finance').classList.add('active');
   const client={from(){return {insert(d){return {select(){return {async single(){try{const r=await fetch(window.OGP_BACKEND_CONFIG.supabaseUrl+'/rest/v1/ogp_finance_revisions?select=*',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)});return {data:await r.json(),error:null}}catch(e){return {error:e}}}}}}}}}};
   window.OGPFinanceAdmin.mount(document.getElementById('finance-admin'),client);
 });
 await expect(page.locator('#finance-status')).toContainText('revisión 1');
 const publish=async(n)=>{await page.locator('#finance-prepare').click();await expect(page.locator('#finance-preview')).toBeVisible();await expect(page.locator('#finance-publish')).toBeDisabled();await page.locator('#finance-review').check();await page.locator('#finance-publish').click();await expect(page.locator('#finance-status')).toContainText('Revisión '+n+' guardada y releída');};
 await page.locator('#finance-operation').selectOption('inaugurar');await page.locator('#finance-fecha').fill('2026-12-06');await publish(2);expect(writes).toBe(1);
 await page.locator('#finance-operation').selectOption('inicio_sesion');await page.locator('#finance-fecha').fill('2026-12-06');await page.locator('#finance-frente').fill('QA proyecto');await page.locator('#finance-objetivo').fill('QA objetivo');await page.locator('#finance-monto').fill('100.00');await publish(3);
 await page.locator('#finance-operation').selectOption('cerrar_sesion');await page.locator('#finance-fecha').fill('2026-12-06');await page.locator('#finance-minutos').fill('45');await page.locator('#finance-resultado').fill('QA resultado');await page.locator('#finance-siguiente').fill('QA siguiente');await publish(4);expect(writes).toBe(3);
 await page.goto('http://127.0.0.1:4173/transparencia.html');await expect(page.locator('#load-state')).toContainText('Libro consultado');await page.locator('#tab-actividad').click();await expect(page.locator('#activity-list')).toContainText('QA resultado');await expect(page.locator('#cuts-list')).toContainText('100.00');
});
