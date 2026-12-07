const {test,expect}=require('@playwright/test');
const ROOT='https://serymente.github.io/otrogranprograma/';
const endpoint='**/functions/v1/ogp-analytics';
async function prepare(page){
  const events=[];
  const headers={'Access-Control-Allow-Origin':'https://serymente.github.io','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'content-type'};
  // Serve the candidate assets from the local QA server under the canonical
  // browser origin. No request reaches production or adds actual visits.
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin==='https://serymente.github.io'&&url.pathname.startsWith('/otrogranprograma/')){
      const path=url.pathname.slice('/otrogranprograma/'.length);
      const r=await page.request.get('http://127.0.0.1:4173/'+path+url.search);
      return route.fulfill({response:r});
    }
    return route.abort();
  });
  await page.route('**/rest/v1/**',r=>r.fulfill({status:200,headers:{...headers,'Access-Control-Allow-Headers':'*'},json:[]}));
  await page.route(endpoint,r=>{
    if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
    events.push(...(r.request().postDataJSON().events||[]));
    return r.fulfill({status:202,headers,json:{accepted:1}});
  });
  return events;
}
test('QR instrumentation: page view, session, safe metadata and CTA',async({page})=>{
  const events=await prepare(page);
  await page.goto(ROOT+'comunicacion/?utm_source=volante&utm_term=private%40example.com');
  await expect.poll(()=>events.filter(e=>e.event_name==='page_view').length).toBe(1);
  const view=events.find(e=>e.event_name==='page_view');
  expect(view.path).toBe('/otrogranprograma/comunicacion/');expect(view.campaign_source).toBe('volante');expect(view.campaign_term).toBeNull();
  expect(view.visitor_id).toBeTruthy();expect(view.session_id).toBeTruthy();expect(view.consent_marketing).toBe(false);
  await expect.poll(()=>events.filter(e=>e.event_name==='session_start').length).toBe(1);
  await page.locator('#transparency-details summary').click();
  await expect.poll(()=>events.filter(e=>e.event_name==='cta_click'&&e.cta==='cuentas_claras_embebida').length).toBe(1);
  expect(events.every(e=>!('user_id' in e)&&!('ip' in e)&&!('mac' in e))).toBe(true);
  await page.reload();await expect.poll(()=>events.filter(e=>e.event_name==='page_view').length).toBe(2);
  expect(new Set(events.filter(e=>e.event_name==='page_view').map(e=>e.visitor_id)).size).toBe(1);
});
test('opposition stops telemetry across reload',async({page})=>{
  const events=await prepare(page);await page.goto(ROOT+'comunicacion/');
  await expect.poll(()=>events.filter(e=>e.event_name==='page_view').length).toBe(1);
  await page.locator('[data-ogp-privacy-optout]').click();
  await expect(page.locator('[data-ogp-privacy-optout]')).toContainText('Medición desactivada');
  const before=events.length;
  await page.reload();await page.waitForFunction(()=>window.OGPAnalytics?.getConsent()?.analytics===false);
  await page.locator('#transparency-details summary').click();
  expect(events.length).toBe(before);
  expect(await page.evaluate(()=>localStorage.getItem('ogp.analytics.visitor_id.v1'))).toBeNull();
});
test('existing opposition and local QA never count a visit',async({page})=>{
  const events=await prepare(page);
  await page.addInitScript(()=>localStorage.setItem('ogp.analytics.consent.v1',JSON.stringify({analytics:false,marketing:false})));
  await page.goto(ROOT+'comunicacion/');await page.waitForFunction(()=>window.OGPAnalytics?.getConsent()?.analytics===false);
  expect(events).toHaveLength(0);
  await page.unrouteAll();await page.route('**/rest/v1/**',r=>r.fulfill({json:[]}));await page.route(endpoint,r=>{events.push(r.request().postData());return r.abort()});
  await page.goto('http://127.0.0.1:4173/comunicacion/');
  await page.waitForFunction(()=>!!window.OGPAnalytics);
  await page.evaluate(()=>window.OGPAnalytics.setConsent({analytics:true}));
  expect(events).toHaveLength(0);
});

test('only confirmed comment submission is a conversion; no content is sent to analytics',async({page})=>{
  const events=await prepare(page);let writes=0;
  await page.route('**/rest/v1/ogp_communication_comments**',r=>{
    const headers={'Access-Control-Allow-Origin':'https://serymente.github.io','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS'};
    if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
    if(r.request().method()==='POST'){writes++;return r.fulfill({status:201,headers,body:''})}
    return r.fulfill({status:200,headers,json:[]});
  });
  await page.goto(ROOT+'comunicacion/');
  await expect(page.locator('#comment-submit')).toBeEnabled();
  await page.locator('#comment-body').fill('Contenido de prueba que no pertenece a analítica');
  expect(events.some(e=>e.event_name==='conversion')).toBe(false);
  await page.locator('#comment-submit').click();
  await expect(page.locator('#comment-status')).toContainText('Comentario recibido');
  await expect.poll(()=>events.filter(e=>e.event_name==='conversion').length).toBe(1);
  expect(writes).toBe(1);
  expect(events.find(e=>e.event_name==='conversion').conversion).toBe('comentario_recibido');
  expect(JSON.stringify(events)).not.toContain('Contenido de prueba');
});
