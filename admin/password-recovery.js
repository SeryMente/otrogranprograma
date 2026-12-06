/* Supabase-native email recovery. No privileged keys, no custom token generation. */
(function(root){
  'use strict';
  const REDIRECT='https://serymente.github.io/otrogranprograma/admin/';
  const GENERIC='Si el correo está registrado y habilitado para recibir mensajes, recibirás un enlace de recuperación. Revisa también spam o correo no deseado. Usa el enlace más reciente.';
  const get=id=>document.getElementById(id);
  function route(){
    const q=new URLSearchParams(location.search),f=new URLSearchParams(location.hash.slice(1));
    const isRecovery=q.get('type')==='recovery'||f.get('type')==='recovery'||(f.has('access_token')&&!['signup','invite','magiclink','email_change'].includes(f.get('type')));
    const error=q.has('error')||f.has('error')||q.has('error_code')||f.has('error_code');
    if(error)return {mode:'invalid'};
    if(isRecovery)return {mode:'callback',valid:!!(f.get('access_token')&&f.get('refresh_token')&&f.get('type')==='recovery')};
    if(q.get('recuperar')==='1')return {mode:'request'};
    return null;
  }
  function clean(){history.replaceState(null,'',location.pathname);}
  function start(){
    const r=route();if(!r)return false;
    const cfg=root.OGP_BACKEND_CONFIG||{},view=get('recovery-view'),request=get('recovery-request'),change=get('recovery-change'),title=get('recovery-title'),intro=get('recovery-intro'),message=get('recovery-message'),again=get('recovery-new'),back=get('recovery-back');
    const password=get('recovery-password'),confirm=get('recovery-confirm'),send=get('recovery-send'),save=get('recovery-save');
    get('auth-view').classList.add('hidden');get('dashboard-view').classList.add('hidden');view.classList.remove('hidden');
    function status(s,t='neutral'){message.textContent=s;message.dataset.tone=t;}
    function fail(s){change.classList.add('hidden');request.classList.add('hidden');again.classList.remove('hidden');title.textContent='Enlace no disponible';intro.textContent='Solicita un enlace nuevo para recuperar el acceso.';password.value=confirm.value='';status(s,'error');}
    if(r.mode==='invalid'||r.mode==='callback'&&!r.valid){clean();fail('El enlace de verificación es inválido, está incompleto, ha caducado o ya fue utilizado.');return true;}
    if(!cfg.supabaseUrl||!cfg.supabasePublishableKey||!root.supabase){if(r.mode==='callback')clean();fail('No fue posible conectar con el servicio de autenticación.');return true;}
    // A separate in-memory storage key prevents recovery tokens from being shared with regular login tabs.
    const client=root.supabase.createClient(cfg.supabaseUrl,cfg.supabasePublishableKey,{auth:{flowType:'implicit',persistSession:false,autoRefreshToken:false,detectSessionInUrl:r.mode==='callback',storageKey:'ogp-password-recovery-v1'}});
    if(r.mode==='request'){
      request.classList.remove('hidden');let busy=false,nextAllowed=0;
      request.addEventListener('submit',async e=>{
        e.preventDefault();if(busy)return;
        if(Date.now()<nextAllowed){status('Espera un minuto antes de solicitar otro enlace.');return;}
        if(!request.reportValidity())return;
        busy=true;send.disabled=true;status('Solicitando enlace de verificación…');
        try{
          const {error}=await client.auth.resetPasswordForEmail(get('recovery-email').value.trim(),{redirectTo:REDIRECT});
          nextAllowed=Date.now()+60000;
          if(error&&(error.status===429||error.code==='over_email_send_rate_limit'))status('El servicio limita los reenvíos. Espera antes de volver a intentarlo.','error');
          else if(error&&(!error.status||error.status>=500))status('No fue posible confirmar la solicitud. Intenta más tarde.','error');
          else status(GENERIC,'ok');
        }catch(_){status('No fue posible confirmar la solicitud. Intenta más tarde.','error');}
        finally{busy=false;send.disabled=false;}
      });
      return true;
    }
    title.textContent='Establecer nueva contraseña';intro.textContent='Estamos verificando el enlace recibido por correo…';status('Verificando sesión de recuperación…');
    let verified=false,finished=false,busy=false,validating=false;
    const timer=setTimeout(()=>{if(!verified&&!finished){finished=true;clean();fail('No se pudo verificar el enlace. Solicita uno nuevo.');}},15000);
    client.auth.onAuthStateChange((event,session)=>{
      if(finished)return;
      if(event==='PASSWORD_RECOVERY'&&session?.user?.id&&!validating){
        validating=true;
        // API calls execute outside the auth event callback.
        setTimeout(async()=>{
          if(finished)return;
          try{
            const {data,error}=await client.auth.getUser();
            if(finished)return;
            if(error||data?.user?.id!==session.user.id)throw Error('invalid recovery');
            clearTimeout(timer);clean();verified=true;
            intro.textContent='Correo verificado. Elige una contraseña nueva para esta cuenta.';
            change.classList.remove('hidden');status('Enlace verificado.','ok');password.focus();
          }catch(_){finished=true;clearTimeout(timer);clean();fail('No se pudo verificar la sesión. Solicita un nuevo enlace.');}
        },0);
      }
      if(event==='SIGNED_OUT'&&verified&&!busy){verified=false;finished=true;clearTimeout(timer);clean();fail('La sesión de recuperación terminó. Solicita otro enlace.');}
    });
    // Handle lost, malformed and rejected links without displaying credentials or provider error payloads.
    Promise.resolve(client.auth.getSession()).then(result=>{
      if(finished||verified||validating)return;
      if(result?.error||!result?.data?.session){finished=true;clearTimeout(timer);clean();fail('El enlace no pudo verificarse. Solicita otro enlace.');}
      // A normal session alone is never sufficient; wait for PASSWORD_RECOVERY.
    }).catch(()=>{if(!finished&&!verified){finished=true;clearTimeout(timer);clean();fail('No se pudo verificar el enlace.');}});
    change.addEventListener('submit',async e=>{
      e.preventDefault();if(!verified||finished||busy)return;
      if(password.value.length<12||password.value.length>128){status('Utiliza entre 12 y 128 caracteres.','error');return;}
      if(password.value!==confirm.value){status('Las contraseñas no coinciden.','error');return;}
      busy=true;save.disabled=true;status('Guardando nueva contraseña…');
      try{
        const result=await client.auth.updateUser({password:password.value});
        if(result.error){
          if([401,403].includes(result.error.status)||['session_not_found','session_expired','refresh_token_not_found','bad_jwt'].includes(result.error.code)){finished=true;verified=false;fail('La sesión de recuperación ya no es válida. Solicita otro enlace.');}
          else if(result.error.code==='same_password')status('Elige una contraseña diferente de la anterior.','error');
          else status('No se pudo guardar. Elige una contraseña válida y vuelve a intentarlo.','error');
          return;
        }
        if(!result.data?.user){status('No se pudo confirmar el cambio de contraseña.','error');return;}
        finished=true;verified=false;password.value=confirm.value='';change.classList.add('hidden');clean();
        title.textContent='Contraseña actualizada';intro.textContent='La nueva contraseña quedó registrada en el servicio de autenticación.';
        let revoked=false;
        try{const out=await client.auth.signOut({scope:'global'});revoked=!out.error;}catch(_){}
        status(revoked?'Sesión de recuperación finalizada. Vuelve al acceso e inicia sesión con tu nueva contraseña.':'La contraseña se actualizó, pero no se pudo confirmar el cierre de todas las sesiones. Vuelve al acceso.','ok');
        back.textContent='Iniciar sesión';
      }catch(_){status('No se pudo confirmar el cambio. Si la conexión se interrumpió, solicita otro enlace o intenta entrar con la nueva contraseña.','error');}
      finally{busy=false;save.disabled=false;}
    });
    return true;
  }
  root.OGPPasswordRecovery=Object.freeze({start});
})(window);
