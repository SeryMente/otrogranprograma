(function(){
'use strict';
const $=id=>document.getElementById(id);
const cfg=window.OGP_BACKEND_CONFIG;
const form=$('comment-form'),submit=$('comment-submit'),status=$('comment-status'),list=$('comment-list'),listStatus=$('comment-list-status');
const url=cfg&&cfg.supabaseUrl&&cfg.supabasePublishableKey?cfg.supabaseUrl.replace(/\/$/,'')+'/rest/v1/ogp_communication_comments':null;
const headers=cfg?{apikey:cfg.supabasePublishableKey,'Content-Type':'application/json'}:{};
let busy=false,submission=null;
function setStatus(el,txt){el.textContent=txt}
async function api(suffix='',init={}){
  if(!url)throw new Error('unavailable');
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),12000);
  try{return await fetch(url+suffix,{...init,headers:{...headers,...init.headers},signal:controller.signal,cache:'no-store'});}finally{clearTimeout(timer)}
}
function render(rows){
  list.replaceChildren();
  rows.forEach(r=>{
    const li=document.createElement('li'),meta=document.createElement('div'),body=document.createElement('p');
    meta.className='comment-meta';
    const when=new Date(r.created_at);
    meta.textContent=(r.display_name||'Anónimo')+(Number.isNaN(+when)?'':' · '+when.toLocaleDateString('es-MX',{year:'numeric',month:'short',day:'numeric'}));
    body.textContent=r.body;li.append(meta,body);
    if(r.reply){const reply=document.createElement('div'),label=document.createElement('strong'),text=document.createElement('p');reply.className='comment-reply';label.textContent='Respuesta del responsable';text.textContent=r.reply;reply.append(label,text);li.append(reply);}
    list.append(li)
  });
  setStatus(listStatus,rows.length?'':'Todavía no hay comentarios publicados.');
}
async function load(){
  setStatus(listStatus,'Consultando comentarios…');
  try{const r=await api('?select=id,display_name,body,reply,created_at&order=created_at.desc&limit=50');if(!r.ok)throw new Error('read');const rows=await r.json();if(!Array.isArray(rows))throw new Error('read');render(rows);if(!busy)submit.disabled=false;if(status.textContent==='Cargando el servicio de comentarios…'||status.textContent==='El servicio no está disponible por ahora. Intenta actualizar los comentarios.')setStatus(status,'Puedes enviar tu comentario sin iniciar sesión.')}
  catch(e){setStatus(listStatus,'No se pudieron consultar los comentarios. Intenta actualizar.');if(!busy){submit.disabled=true;setStatus(status,'El servicio no está disponible por ahora. Intenta actualizar los comentarios.')}}
}
form.addEventListener('submit',async e=>{
  e.preventDefault();if(busy||submit.disabled)return;
  const name=$('comment-name').value.trim(),body=$('comment-body').value.trim();
  if(!body||body.length>2000||name.length>60){setStatus(status,'Revisa la extensión de tu comentario.');return}
  const draft=JSON.stringify([name,body]);
  if(!submission||submission.draft!==draft){submission={draft,id:crypto.randomUUID()};}
  busy=true;submit.disabled=true;$('comment-name').readOnly=true;$('comment-body').readOnly=true;setStatus(status,'Enviando…');
  try{
    const r=await api('',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({display_name:name||null,body,submission_id:submission.id})});
    if(!r.ok){const detail=await r.json().catch(()=>({}));if(detail.code==='23505'||detail.code==='P0001'){setStatus(status,'No se admiten envíos repetidos o demasiado frecuentes. Intenta más tarde.');return}throw new Error('write')}
    form.reset();submission=null;setStatus(status,'Comentario recibido. Quedó pendiente de moderación. Gracias por participar.');try{window.OGPAnalytics?.track('conversion',{conversion:'comentario_recibido'})}catch(_){}await load();
  }catch(e){setStatus(status,'No se confirmó el envío. Conservamos tu texto en el formulario para que puedas reintentar.')}
  finally{busy=false;submit.disabled=false;$('comment-name').readOnly=false;$('comment-body').readOnly=false}
});
$('comment-refresh').addEventListener('click',load);
$('copy-clabe').addEventListener('click',async()=>{
  const number=$('clabe').textContent.trim();
  try{await navigator.clipboard.writeText(number);setStatus($('bank-status'),'CLABE copiada. Confirma el titular antes de transferir.')}
  catch(e){const range=document.createRange();range.selectNodeContents($('clabe'));const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);setStatus($('bank-status'),'Seleccionamos la CLABE para que puedas copiarla.')}
});
load();
})();
