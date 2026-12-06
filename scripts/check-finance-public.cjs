// Anonymous, read-only verification of the deployed source and assets.
const fs=require('node:fs');const vm=require('node:vm');const assert=require('node:assert/strict');
const L=require('../assets/js/cuentas-ledger.js');
const root=(process.argv[2]||'https://serymente.github.io/otrogranprograma/').replace(/\/$/,'')+'/';
async function fetchText(url){const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('HTTP '+r.status+' '+new URL(url).pathname);return r.text();}
(async()=>{
 let last;
 for(let attempt=1;attempt<=6;attempt++){
  try{
    const context={window:{}};vm.runInNewContext(fs.readFileSync('assets/js/backend-config.js','utf8'),context);
    const cfg=context.window.OGP_BACKEND_CONFIG;
    const query=cfg.supabaseUrl+'/rest/v1/ogp_finance_revisions?select=revision,request_id,book,reason,published_at&order=revision.desc&limit=1';
    const response=await fetch(query,{headers:{apikey:cfg.supabasePublishableKey,Accept:'application/json'},signal:AbortSignal.timeout(15000),cache:'no-store'});
    if(!response.ok)throw Error('Ledger HTTP '+response.status);const data=await response.json();assert.equal(data.length,1);const row=data[0],plan=L.derive(row.book);assert(Number.isSafeInteger(row.revision));
    const [publicHtml,adminHtml,comm,client,admin,model,worker]=await Promise.all(['transparencia.html','admin/','comunicacion/','assets/js/cuentas-ledger-client.js','admin/finance-admin.js','assets/js/cuentas-ledger.js','sw.js'].map(p=>fetchText(root+p+'?verify='+Date.now())));
    assert(publicHtml.includes('OGPFinanceClient.latest()')&&publicHtml.includes('id="tab-actividad"')&&publicHtml.includes('id="revision-history"'));
    assert(adminHtml.includes('id="panel-finance"')&&adminHtml.includes('finance-admin.js?v=4'));
    const recovery=await fetchText(root+'admin/password-recovery.js?verify='+Date.now());assert(adminHtml.includes('id="forgot-password"')&&adminHtml.includes('id="recovery-change"')&&recovery.includes('PASSWORD_RECOVERY')&&recovery.includes('resetPasswordForEmail'));
    assert(comm.includes('id="transparency-frame"')&&comm.includes('id="copy-clabe" type="button" disabled'));
    assert(client.includes('request_id')&&client.includes('ogp_finance_revisions'));
    assert(admin.includes('finance-publish'));assert(model.includes('case \'reembolso\''));assert(worker.includes('finance-v4'));
    console.log(JSON.stringify({result:'LIVE_READ_ONLY_PASS',revision:row.revision,version:row.book.version,inicio:plan.inicio,ingresos:row.book.ingresos.length,egresos:row.book.egresos.length,matching:row.book.igualacion.estado}));return;
  }catch(e){last=e;console.log('Verificación '+attempt+': '+e.message);if(attempt<6)await new Promise(r=>setTimeout(r,5000));}
 }
 throw last;
})().catch(e=>{console.error(e.message);process.exitCode=1});
