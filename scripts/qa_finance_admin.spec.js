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

// The SDK and all network writes are mocked. This exercises actual auth/tab code, not a real sign-in.
test('admin authentication routing and documented human moderation',async({page})=>{
 await page.route('**/supabase.co/**',r=>r.abort());
 await page.route('**/supabase-js@*/**',r=>r.fulfill({contentType:'application/javascript',body:`
 (function(){
  const user={id:'qa-admin',email:'qa@example.invalid',app_metadata:{provider:'email'}};
  const profile={user_id:user.id,email:user.email,role:'admin'};
  const comment={id:'qa-comment',display_name:'QA',body:'<script>opinion QA</script>',reply:null,status:'pending',created_at:'2026-12-06T00:00:00Z'};
  let auth;
  window.__qaReview=[];
  window.supabase={createClient(){return {
    auth:{onAuthStateChange(cb){auth=cb;},async getSession(){return {data:{session:{user}}}},async signOut(){auth('SIGNED_OUT',null);return {error:null}}},
    async rpc(name,p){if(name==='ogp_moderate_comment'){window.__qaReview.push(p);if(p.p_status==='rejected'&&p.p_category==='discrepancia')return {error:{message:'El desacuerdo no justifica rechazo'}};comment.status=p.p_status;comment.reply=p.p_reply;return {data:comment.id,error:null}}return {data:[],error:null}},
    from(name){let filter;const q={select(){return q},eq(k,v){if(k==='status')filter=v;return q},order(){return q},limit(){return q},async maybeSingle(){return {data:profile,error:null}},then(resolve){return Promise.resolve({data:name==='ogp_communication_comments'?(comment.status===filter?[comment]:[]):[],error:null}).then(resolve)}};return q;},
    functions:{async invoke(){return {data:null,error:null}}}
  }}};})();
 `}));
 await page.goto('http://127.0.0.1:4173/admin/',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#dashboard-view')).toBeVisible();await page.locator('[data-panel="comments"]').click();
 await expect(page.locator('.moderation-card')).toContainText('<script>opinion QA</script>');await expect(page.locator('.moderation-card script')).toHaveCount(0);
 const card=page.locator('.moderation-card');await card.getByRole('button',{name:'Guardar moderación'}).click();await expect(page.locator('#moderation-status')).toContainText('confirma la revisión humana');
 await card.getByLabel('Estado de moderación').selectOption('rejected');await card.getByLabel('Criterio de revisión').selectOption('discrepancia');await card.locator('textarea').nth(1).fill('Motivo QA sin valorar persona');await card.locator('input[type=checkbox]').check();
 await card.getByRole('button',{name:'Guardar moderación'}).click();await expect(page.locator('#moderation-status')).toContainText('El desacuerdo no justifica rechazo');
 await card.getByLabel('Estado de moderación').selectOption('approved');await card.locator('textarea').first().fill('Respuesta QA');
 await card.getByRole('button',{name:'Guardar moderación'}).click();await expect(page.locator('#moderation-status')).toContainText('Moderación y criterio registrados');
 const calls=await page.evaluate(()=>window.__qaReview);expect(calls).toHaveLength(2);expect(calls[1]).toMatchObject({p_expected_status:'pending',p_expected_reply:null,p_status:'approved',p_category:'discrepancia',p_reviewed:true,p_reply:'Respuesta QA'});
 await page.locator('#signout').click();await expect(page.locator('#auth-view')).toBeVisible();await expect(page.locator('#dashboard-view')).toBeHidden();
});
