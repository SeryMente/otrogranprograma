/* OGP Analytics — first-party telemetry, existing consent/identity keys.
 * No raw IP, MAC, hardware fingerprint, comment content or contact data.
 */
(function(){
  'use strict';
  const config=Object.assign({enabled:false,endpoint:'',implicitConsent:true,consentKey:'ogp.analytics.consent.v1',visitorKey:'ogp.analytics.visitor_id.v1',sessionKey:'ogp.analytics.session_id.v1',sessionMaxAgeMs:30*60*1000},window.OGP_ANALYTICS_CONFIG||{});
  const state={consent:null,visitorId:null,sessionId:null,initialized:false,pageView:false,engagement:false,lastActive:null,maxScroll:0};
  const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const blocked=()=>navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1';
  const read=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch(_){return null}};
  const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch(_){return false}};
  const remove=k=>{try{localStorage.removeItem(k)}catch(_){}};
  const uuid=()=>window.crypto?.randomUUID?.()||null;
  function emit(type,detail){try{window.dispatchEvent(new CustomEvent('ogp:analytics',{detail:{type,...detail}}))}catch(_){}}
  function getConsent(){const c=read(config.consentKey);return c&&typeof c==='object'?{analytics:c.analytics===true,marketing:false,source:c.source||'stored',updatedAt:c.updatedAt||null}:null}
  function reflect(){
    document.querySelectorAll('[data-ogp-privacy-optout]').forEach(el=>{if(state.consent?.analytics===false||blocked()){el.textContent='Medición desactivada';el.setAttribute('aria-disabled','true')}});
  }
  function stop(){state.visitorId=null;state.sessionId=null;state.lastActive=null;remove(config.visitorKey);remove(config.sessionKey);reflect()}
  function setConsent(value){
    const c={analytics:value.analytics===true&&!blocked(),marketing:false,source:value.source||'explicit',updatedAt:new Date().toISOString()};
    if(!write(config.consentKey,c))c.analytics=false;
    state.consent=c;
    if(c.analytics&&config.enabled)start();else stop();
    emit('consent_change',c);return c;
  }
  function identity(){
    if(!config.enabled||!state.consent?.analytics||blocked())return false;
    let v=read(config.visitorKey);
    if(!v||!UUID.test(v.id||'')){const id=uuid();if(!id)return false;v={id,createdAt:Date.now()};if(!write(config.visitorKey,v))return false}
    const now=Date.now();let s=read(config.sessionKey);const fresh=!s||!UUID.test(s.id||'')||!Number.isFinite(s.lastSeen)||now-s.lastSeen>config.sessionMaxAgeMs||s.lastSeen>now;
    if(fresh){const id=uuid();if(!id)return false;s={id,lastSeen:now}}else s.lastSeen=now;
    if(!write(config.sessionKey,s))return false;
    state.visitorId=v.id;state.sessionId=s.id;
    if(fresh)send(build('session_start'));
    return true;
  }
  function safeCampaign(value){return typeof value==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(value)?value:null}
  function campaign(){const p=new URLSearchParams(location.search);return Object.fromEntries(['source','medium','name','content','term'].map(k=>['campaign_'+k,safeCampaign(p.get('utm_'+(k==='name'?'campaign':k)))]))}
  function referrer(){try{const u=new URL(document.referrer);return /^https?:$/.test(u.protocol)?u.origin:null}catch(_){return null}}
  function build(name,extra={}){
    const width=Math.max(document.documentElement.clientWidth||0,window.innerWidth||0),ua=navigator.userAgent||'';
    const browser=/Edg\//i.test(ua)?'edge':/Chrome\//i.test(ua)?'chrome':/Firefox\//i.test(ua)?'firefox':/Safari\//i.test(ua)?'safari':'other';
    const os=/Windows/i.test(ua)?'windows':/Android/i.test(ua)?'android':/iPhone|iPad|iPod/i.test(ua)?'ios':/Mac OS X/i.test(ua)?'macos':/Linux/i.test(ua)?'linux':'other';
    const device=width<768?'mobile':width<1200?'tablet':'desktop';
    const viewport=width<480?'xs':width<768?'sm':width<1200?'md':width<1600?'lg':'xl';
    const detail={};
    if(name==='engagement'&&Number.isInteger(extra.scroll_depth)&&[25,50,75,100].includes(extra.scroll_depth))detail.scroll_depth=extra.scroll_depth;
    if(name==='engagement'&&Number.isInteger(extra.active_seconds)&&extra.active_seconds>=5&&extra.active_seconds<=60)detail.active_seconds=extra.active_seconds;
    if(name==='cta_click'&&['cuentas_claras','cuentas_claras_embebida','volver_ogp','comunicacion'].includes(extra.cta))detail.cta=extra.cta;
    if(name==='conversion'&&extra.conversion==='comentario_recibido')detail.conversion=extra.conversion;
    return {event_name:name,path:config.canonicalPath||location.pathname,referrer:referrer(),...campaign(),visitor_id:state.visitorId,session_id:state.sessionId,device_class:device,browser_family:browser,os_family:os,viewport_class:viewport,language:navigator.language||null,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||null,consent_analytics:true,consent_marketing:false,schema_version:'2',...detail};
  }
  function send(event){
    if(!config.enabled||!config.endpoint||!state.consent?.analytics||blocked())return false;
    fetch(config.endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({events:[event]}),keepalive:true,credentials:'omit',referrerPolicy:'no-referrer'}).then(r=>{if(!r.ok)throw Error('analytics '+r.status);emit('accepted',{event_name:event.event_name})}).catch(()=>emit('delivery_failed',{event_name:event.event_name}));
    return true;
  }
  function track(name,extra){
    if(!['page_view','session_start','engagement','cta_click','conversion'].includes(name)||!identity())return null;
    const event=build(name,extra);send(event);return event;
  }
  function flush(){
    if(state.lastActive===null)return;const now=performance.now(),seconds=Math.min(60,Math.floor((now-state.lastActive)/1000));state.lastActive=document.visibilityState==='visible'&&state.consent?.analytics?now:null;
    if(seconds>=5)track('engagement',{active_seconds:seconds});
  }
  function startEngagement(){
    if(state.engagement)return;state.engagement=true;
    window.addEventListener('scroll',()=>{if(!state.consent?.analytics||document.visibilityState!=='visible')return;const height=Math.max(document.body.scrollHeight,document.documentElement.scrollHeight,1);const pct=Math.min(100,Math.floor((window.scrollY+window.innerHeight)/height*4)*25);if(pct>=25&&pct>state.maxScroll){state.maxScroll=pct;track('engagement',{scroll_depth:pct})}},{passive:true});
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){flush();state.lastActive=null}else if(state.consent?.analytics)state.lastActive=performance.now()});
    window.addEventListener('pagehide',()=>{flush();state.lastActive=null});
    window.addEventListener('pageshow',()=>{if(document.visibilityState==='visible'&&state.consent?.analytics)state.lastActive=performance.now()});
    window.setInterval(()=>{if(document.visibilityState==='visible')flush()},15000);
  }
  function start(){
    if(!config.enabled||!state.consent?.analytics||!identity())return;
    if(!state.pageView){state.pageView=true;send(build('page_view'))}
    if(state.lastActive===null&&document.visibilityState==='visible')state.lastActive=performance.now();
    startEngagement();
  }
  function init(){
    if(state.initialized)return;state.initialized=true;
    document.addEventListener('click',e=>{
      const opt=e.target.closest?.('[data-ogp-privacy-optout]');
      if(opt){e.preventDefault();setConsent({analytics:false,source:'opposition'});return}
      const c=e.target.closest?.('[data-analytics-cta]');
      if(c&&c.tagName!=='DETAILS')track('cta_click',{cta:c.dataset.analyticsCta});
    });
    document.querySelectorAll('details[data-analytics-cta]').forEach(d=>d.addEventListener('toggle',()=>{if(d.open)track('cta_click',{cta:d.dataset.analyticsCta})}));
    window.addEventListener('storage',e=>{if(e.key===config.consentKey||e.key===null){state.consent=getConsent();if(!state.consent?.analytics)stop();else if(config.enabled)start()}});
    state.consent=getConsent();
    if(blocked()){setConsent({analytics:false,source:'browser_privacy_signal'});return}
    if(config.enabled&&state.consent===null&&config.implicitConsent){setConsent({analytics:true,source:'tacit'});return}
    if(state.consent?.analytics)start();else reflect();
  }
  window.OGPAnalytics={init,track,getConsent:()=>state.consent,setConsent,reset:()=>setConsent({analytics:false,source:'opposition'})};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
