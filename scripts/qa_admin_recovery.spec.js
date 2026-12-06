const {test,expect}=require('@playwright/test');
const url='http://127.0.0.1:4173/admin/';
async function mock(page,mode){
 await page.route('**/supabase.co/**',r=>r.abort());
 await page.route('**/supabase-js@*/**',r=>r.fulfill({contentType:'application/javascript',body:
  '(function(){const mode='+JSON.stringify(mode)+';window.qaCalls=[];const session={user:{id:"qa-user"}};window.supabase={createClient(_u,_k,options){window.qaCalls.push({kind:"client",options});return {auth:{onAuthStateChange(cb){if(mode==="valid")setTimeout(()=>cb("PASSWORD_RECOVERY",session),0);if(mode==="wrong-event")setTimeout(()=>cb("SIGNED_IN",session),0);},async getSession(){return {data:{session:mode==="expired"?null:session},error:mode==="expired"?{status:401}:null}},async getUser(){window.qaCalls.push({kind:"verify"});return {data:{user:session.user},error:null}},async resetPasswordForEmail(email,opts){window.qaCalls.push({kind:"request",email,opts});return {error:mode==="rate"?{status:429}:mode==="unknown"?{status:400}:null}},async updateUser(data){window.qaCalls.push({kind:"update",length:data.password.length});return {data:{user:session.user},error:null}},async signOut(opts){window.qaCalls.push({kind:"signout",opts});return {error:null}}}}}};})();'
 }));
}
test('email recovery request is neutral, uses the allowed production destination, and limits retries',async({page})=>{
 await mock(page,'unknown');await page.goto(url+'?recuperar=1');
 await expect(page.locator('#recovery-request')).toBeVisible();await expect(page.locator('#dashboard-view')).toBeHidden();
 await page.locator('#recovery-email').fill('qa@example.invalid');await page.locator('#recovery-send').click();
 await expect(page.locator('#recovery-message')).toContainText('Si el correo está registrado');
 await page.locator('#recovery-send').click();await expect(page.locator('#recovery-message')).toContainText('Espera un minuto');
 const calls=await page.evaluate(()=>window.qaCalls);
 expect(calls.filter(c=>c.kind==='request')).toEqual([{kind:'request',email:'qa@example.invalid',opts:{redirectTo:'https://serymente.github.io/otrogranprograma/admin/'}}]);
 expect(calls[0].options.auth).toMatchObject({persistSession:false,autoRefreshToken:false,detectSessionInUrl:false});
});
test('expired recovery link cannot open reset or admin',async({page})=>{
 await mock(page,'expired');await page.goto(url+'#error=access_denied&error_code=otp_expired&error_description=private');
 await expect(page.locator('#recovery-message')).toContainText('ha caducado');
 await expect(page.locator('#recovery-change')).toBeHidden();await expect(page.locator('#dashboard-view')).toBeHidden();
 expect(new URL(page.url()).hash).toBe('');expect(await page.evaluate(()=>window.qaCalls)).toEqual([]);
});
test('verified recovery sets password only after confirmation and signs out globally',async({page})=>{
 await mock(page,'valid');await page.goto(url+'#access_token=qa-token&refresh_token=qa-refresh&type=recovery');
 await expect(page.locator('#recovery-change')).toBeVisible();await expect(page.locator('#dashboard-view')).toBeHidden();expect(new URL(page.url()).hash).toBe('');
 const p=page.locator('#recovery-password'),c=page.locator('#recovery-confirm');
 await p.fill('qa-password-123456');await c.fill('qa-password-different');await page.locator('#recovery-save').click();
 await expect(page.locator('#recovery-message')).toContainText('no coinciden');
 expect((await page.evaluate(()=>window.qaCalls)).filter(x=>x.kind==='update')).toHaveLength(0);
 await c.fill('qa-password-123456');await page.locator('#recovery-save').click();
 await expect(page.locator('#recovery-title')).toHaveText('Contraseña actualizada');
 await expect(page.locator('#recovery-message')).toContainText('Sesión de recuperación finalizada');
 await expect(page.locator('#recovery-change')).toBeHidden();await expect(page.locator('#dashboard-view')).toBeHidden();
 const calls=await page.evaluate(()=>window.qaCalls);expect(calls.map(x=>x.kind)).toEqual(['client','verify','update','signout']);expect(calls.at(-1).opts).toEqual({scope:'global'});expect(calls[0].options.auth).toMatchObject({persistSession:false,autoRefreshToken:false,detectSessionInUrl:true,storageKey:'ogp-password-recovery-v1'});
});
test('an ordinary sign-in event or unverified URL cannot authorize a recovery form',async({page})=>{
 await mock(page,'wrong-event');await page.goto(url+'#access_token=qa-token&refresh_token=qa-refresh&type=recovery');
 await expect(page.locator('#recovery-change')).toBeHidden();await expect(page.locator('#dashboard-view')).toBeHidden();
 await expect(page.locator('#recovery-title')).toHaveText('Enlace no disponible',{timeout:18000});
 expect((await page.evaluate(()=>window.qaCalls)).filter(c=>c.kind==='update'||c.kind==='verify')).toHaveLength(0);
});
test('recovery request handles rate limits',async({page})=>{
 await mock(page,'rate');await page.goto(url+'?recuperar=1');await page.locator('#recovery-email').fill('qa@example.invalid');await page.locator('#recovery-send').click();
 await expect(page.locator('#recovery-message')).toContainText('limita los reenvíos');
});

test('recovery fails closed when the module fails to load',async({page})=>{
 await mock(page,'valid');await page.route('**/admin/password-recovery.js?*',r=>r.abort());
 await page.goto(url+'#access_token=qa-token&refresh_token=qa-refresh&type=recovery');
 await expect(page.locator('#recovery-message')).toContainText('No se pudo cargar la recuperación');
 await expect(page.locator('#dashboard-view')).toBeHidden();expect(await page.evaluate(()=>window.qaCalls)).toHaveLength(0);
 expect(new URL(page.url()).hash).toBe('');
});
test('malformed token callback fails closed',async({page})=>{
 await mock(page,'valid');await page.goto(url+'#access_token=qa-token&refresh_token=qa-refresh');
 await expect(page.locator('#recovery-message')).toContainText('inválido');
 await expect(page.locator('#dashboard-view')).toBeHidden();expect(await page.evaluate(()=>window.qaCalls)).toHaveLength(0);
});
