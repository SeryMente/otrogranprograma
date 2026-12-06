/* Public read and owner publication. No financial credentials or private data here. */
(function(root){'use strict';
const table='ogp_finance_revisions';
const stable=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(stable).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';
const fields='revision,request_id,book,reason,published_at';
function check(r){
 if(!r||!Number.isSafeInteger(r.revision)||r.revision<1||typeof r.request_id!=='string'||typeof r.reason!=='string'||!r.published_at)throw Error('Revisión pública inválida');
 root.OGPFinanceLedger.derive(r.book);return r;
}
async function get(query){
 const c=root.OGP_BACKEND_CONFIG;if(!c?.supabaseUrl||!c.supabasePublishableKey)throw Error('Fuente pública no configurada');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{const r=await fetch(c.supabaseUrl.replace(/\/$/,'')+'/rest/v1/'+table+'?'+new URLSearchParams(query),{headers:{apikey:c.supabasePublishableKey,Accept:'application/json'},cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('Fuente pública no disponible ('+r.status+')');const v=await r.json();if(!Array.isArray(v))throw Error('Respuesta inválida');return v;}finally{clearTimeout(timer);}
}
async function latest(){const r=await get({select:fields,order:'revision.desc',limit:'1'});if(r.length!==1)throw Error('Libro público ausente');return check(r[0]);}
async function revision(n){if(!Number.isSafeInteger(n)||n<1)throw Error('Revisión inválida');const r=await get({select:fields,revision:'eq.'+n,limit:'1'});if(r.length!==1)throw Error('Revisión no encontrada');return check(r[0]);}
async function request(id){const r=await get({select:fields,request_id:'eq.'+id,limit:'1'});return r.length?check(r[0]):null;}
async function history(before){const q={select:'revision,reason,published_at',order:'revision.desc',limit:'30'};if(before!=null)q.revision='lt.'+before;return get(q);}
async function publish(client,draft){
 if(!client||!draft||!draft.request_id)throw Error('Publicación inválida');
 root.OGPFinanceLedger.derive(draft.book);
 // A retry first reads the same request. Never create a second movement on uncertainty.
 function verified(r){if(r&&r.revision===draft.revision&&r.request_id===draft.request_id&&r.reason===draft.reason&&stable(r.book)===stable(draft.book))return r;throw Error('El servidor devolvió una revisión distinta; no se afirma guardado.');}
 const existing=await request(draft.request_id);if(existing)return verified(existing);
 const head=await latest();if(head.revision!==draft.revision-1)throw Error('Conflicto de revisión. Actualiza y vuelve a revisar antes de publicar.');
 let err=null;
 try{const result=await client.from(table).insert(draft).select(fields).single();if(result.error)err=result.error;else if(result.data){const read=await request(draft.request_id);return verified(read);}}catch(e){err=e;}
 // The INSERT may have succeeded even if its response was lost.
 const r=await request(draft.request_id);if(r)return verified(r);
 throw Error('No se confirmó la publicación. Conserva la misma solicitud y reintenta. '+(err?.message||''));
}
root.OGPFinanceClient=Object.freeze({latest,revision,request,history,publish,stable,check});
})(typeof globalThis!=='undefined'?globalThis:this);
