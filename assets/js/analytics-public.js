/* Reconnect the documented first-party analytics on canonical public pages only.
   Development, previews, admin, and embedded documents must not pollute the ledger. */
(function(){
  'use strict';
  const backend=window.OGP_BACKEND_CONFIG||{};
  const paths={'/otrogranprograma/':'/otrogranprograma/','/otrogranprograma/index.html':'/otrogranprograma/','/otrogranprograma/comunicacion':'/otrogranprograma/comunicacion/','/otrogranprograma/comunicacion/':'/otrogranprograma/comunicacion/','/otrogranprograma/comunicacion/index.html':'/otrogranprograma/comunicacion/'};
  const path=paths[location.pathname];
  const enabled=location.origin==='https://serymente.github.io'&&window.top===window.self&&!!path&&!!backend.supabaseUrl&&backend.analyticsFunction==='ogp-analytics';
  window.OGP_ANALYTICS_CONFIG=Object.freeze({enabled,canonicalPath:path,endpoint:enabled?backend.supabaseUrl+'/functions/v1/'+backend.analyticsFunction:'',implicitConsent:true,debug:false});
})();
