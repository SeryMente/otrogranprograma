/* Owner-only form capture. Server RLS and validation remain authoritative. */
(function(root){'use strict';
const L=root.OGPFinanceLedger,C=root.OGPFinanceClient;
const fmt=new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}),money=n=>fmt.format(n/100);
const opLabels={inaugurar:'Inaugurar periodo',necesidad:'Crear o editar necesidad',secuencia:'Reordenar metas',inicio_sesion:'Contar efectivo e iniciar sesión',cerrar_sesion:'Cerrar sesión y reportar resultado',ingreso:'Registrar aportación',gasto:'Registrar gasto del proyecto',reembolso:'Recuperar anticipo propio',reservar:'Reservar fondos para meta',liberar:'Liberar reserva',especie:'Registrar aportación en especie',conciliar:'Conciliar efectivo y banco',anular:'Anular movimiento erróneo',campana:'Configurar y activar Peso por peso',estado_campana:'Cerrar o suspender campaña',resolver_corte:'Regularizar recuento pendiente',devolucion:'Registrar devolución a un aportante'};
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
const append=(e,...children)=>{e.append(...children);return e;};
const opt=(v,t)=>new Option(t,v);
const safeAmount=(raw,optional=false)=>{const s=String(raw??'').trim();if(optional&&!s)return null;if(!/^\d+(?:\.\d{1,2})?$/.test(s))throw Error('Introduce un importe válido, con hasta dos decimales. Usa 0 solo si corresponde.');const [w,f='']=s.split('.'),n=Number(w)*100+Number(f.padEnd(2,'0'));if(!L.cents(n))throw Error('Importe fuera de rango');return n;};
function mount(container,client){
 let disposed=false,head=null,plan=null,draft=null,busy=false,attempted=false,epoch=0,sequence=[];
 const shell=el('div',null,'card finance-card'),header=el('h3','Registro del responsable'),status=el('p','Consultando el libro publicado…','finance-status');status.id='finance-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const refresh=el('button','Actualizar y cotejar','ghost');refresh.type='button';refresh.id='finance-refresh';
 const summary=el('div',null,'finance-summary');summary.id='finance-summary';
 const sessionState=el('p',null,'muted');sessionState.id='finance-session-state';
 const form=el('form');form.id='finance-form';
 const operation=el('select');operation.id='finance-operation';operation.required=true;operation.disabled=true;
 const fields=el('fieldset',null,'finance-fields');fields.id='finance-fields';
 const reason=el('input');reason.id='finance-reason';reason.maxLength=400;reason.required=true;
 const previewBtn=el('button','Revisar cambio antes de publicar','primary');previewBtn.id='finance-prepare';previewBtn.type='submit';previewBtn.disabled=true;
 const preview=el('section',null,'finance-preview');preview.id='finance-preview';preview.hidden=true;
 const review=el('input');review.type='checkbox';review.id='finance-review';const reviewLabel=append(el('label',null,'finance-review'),review,el('span','Confirmo que el cambio es real, corresponde al proyecto y no contiene datos privados, clínicos, ubicaciones precisas ni referencias bancarias.'));
 const publish=el('button','Publicar cambio','primary');publish.type='button';publish.id='finance-publish';publish.disabled=true;
 const cancel=el('button','Volver a editar','ghost');cancel.type='button';cancel.id='finance-cancel';
 const reviewActions=append(el('div',null,'finance-actions'),publish,cancel);
 const reviewContent=el('div');reviewContent.id='finance-preview-content';
 preview.append(el('h3','Previsualización pública'),reviewContent,reviewLabel,reviewActions);
 form.append(append(el('label','Operación'),operation),fields,append(el('label','Motivo público del cambio'),reason),append(el('div',null,'finance-actions'),previewBtn));
 shell.append(header,el('p','Registra únicamente recursos y actividad del proyecto. Cada publicación crea una revisión; las reservas no son gastos y recuperar un anticipo no duplica el gasto original.','muted'),append(el('div',null,'finance-actions'),refresh),status,summary,sessionState,form,preview);
 container.replaceChildren(shell);
 const setStatus=(s,t='neutral')=>{if(disposed)return;status.textContent=s;status.dataset.tone=t;};
 const field=(name,label,kind='text',opts={})=>{
   const wrap=el('label',label,opts.wide?'wide':undefined),input=el(kind==='select'?'select':kind==='textarea'?'textarea':'input');
   input.id='finance-'+name;input.name=name;if(kind!=='select'&&kind!=='textarea')input.type=kind;
   if(kind==='select'){for(const [v,t] of opts.options||[])input.append(opt(v,t));}
   if(opts.value!=null)input.value=String(opts.value);if(opts.required!==false)input.required=true;
   if(opts.maxLength)input.maxLength=opts.maxLength;if(opts.min!=null)input.min=String(opts.min);if(opts.max!=null)input.max=String(opts.max);if(opts.step!=null)input.step=String(opts.step);
   if(opts.placeholder)input.placeholder=opts.placeholder;
   wrap.append(input);if(opts.hint)wrap.append(el('span',opts.hint,'muted'));fields.append(wrap);return input;
 };
 const val=n=>fields.querySelector('[name="'+n+'"]')?.value??'';
 const inputAmount=(n,label,required=true,hint)=>field(n,label,'text',{required,placeholder:required?'0.00':'Opcional',hint});
 const textField=(n,label,max=300,required=true,hint)=>field(n,label,'text',{required,maxLength:max,hint});
 const memo=(n,label,max=500,hint)=>field(n,label,'textarea',{wide:true,maxLength:max,hint});
 const dateField=(n='fecha',label='Fecha real',value=L.today(),max=L.today())=>field(n,label,'date',{value,max,required:true});
 const publicProof=()=>textField('comprobante','Enlace público de evidencia (opcional)',400,false,'Solo HTTPS sin parámetros ni datos personales. Dejar vacío si no existe.');
 const needOptions=(filter=()=>true)=>head.book.necesidades.filter(filter).map(n=>[n.id,n.titulo+(n.estado==='cancelada'?' · cancelada':'')]);
 const dest=()=>field('destino','Destino restringido acordado','select',{options:[['','Sin restricción expresa'],...needOptions(n=>n.estado!=='cancelada')],required:false,hint:'Selecciona un destino solo si se aceptó expresamente esa restricción.'});
 const metaOptions=()=>plan.queue.filter(n=>['activa','prevista'].includes(n.estado)).map(n=>[n.id,'Prioridad '+n.orden+' · '+n.titulo]);
 const reserveFields=()=>{inputAmount('reserva','Reservar para una adquisición (opcional)',false);field('meta','Meta para la reserva','select',{required:false,options:[['','Sin reserva'],...metaOptions()],value:plan.current?.id||''});};
 const media=()=>field('medio','Medio real','select',{options:[['efectivo','Efectivo'],['transferencia','Transferencia / cuenta del proyecto']]});
 const liveIncome=()=>head.book.ingresos.filter(i=>!plan.voided.includes(i.id));
 function availability(i){return i.monto_centavos-head.book.asignaciones.filter(a=>a.ingreso_id===i.id).reduce((s,a)=>s+a.monto_centavos,0)-head.book.reservas_meta.filter(a=>a.ingreso_id===i.id).reduce((s,a)=>s+a.monto_centavos,0)-(head.book.devoluciones||[]).filter(r=>r.ingreso_id===i.id&&!plan.voided.includes(r.id)).reduce((s,r)=>s+r.monto_centavos,0);}
 const availableIncome=()=>liveIncome().filter(i=>availability(i)>0).map(i=>[i.id,i.fecha+' · '+i.medio+' · disponible '+money(availability(i))+' · '+i.concepto]);
 const recordOptions=()=>[...head.book.ingresos.map(r=>({...r,tipo:'Ingreso'})),...head.book.egresos.map(r=>({...r,tipo:'Gasto'})),...head.book.reembolsos.map(r=>({...r,tipo:'Reembolso'})),...(head.book.devoluciones||[]).map(r=>({...r,tipo:'Devolución'}))].filter(r=>!plan.voided.includes(r.id)).map(r=>[r.id,r.tipo+' · '+r.fecha+' · '+money(r.monto_centavos)+' · '+r.concepto]);
 function metric(label,value){return append(el('div',null,'metric'),el('span',label,'label'),el('strong',value));}
 function paintSummary(){
   summary.replaceChildren(metric('Revisión',String(head.revision)),metric('Caja del proyecto',money(plan.totalCash)),metric('Disponible sin reserva',money(plan.available)),metric('Reservado',money(plan.totalReserve)),metric('Anticipos por recuperar',money(plan.pendingAdvances)),metric('Gasto económico',money(plan.paid)));
   const s=head.book.sesiones.find(s=>s.estado==='abierta');
   sessionState.textContent=plan.inicio?'Periodo desde '+plan.inicio+'. '+(s?'Sesión abierta: '+s.frente+' · '+s.objetivo:'No hay una sesión abierta.'):'Periodo no inaugurado. Puedes preparar necesidades sin registrar movimientos.';
 }
 function availableOps(){
  const a=['necesidad'];if(plan.queue.filter(n=>['activa','prevista'].includes(n.estado)).length>1)a.push('secuencia');
  if(!plan.inicio)return ['inaugurar',...a];
  a.unshift(head.book.sesiones.some(s=>s.estado==='abierta')?'cerrar_sesion':'inicio_sesion','ingreso','gasto');
  if(plan.advances.some(a=>a.pendiente>0))a.push('reembolso');
  if(metaOptions().length&&availableIncome().length)a.push('reservar');
  if(head.book.reservas_meta.length)a.push('liberar');if(liveIncome().some(i=>i.origen_tipo!=='propia'&&availability(i)>0))a.push('devolucion');if(head.book.cortes.some(c=>c.estado==='pendiente'))a.push('resolver_corte');
  a.push('especie','conciliar');if(recordOptions().length)a.push('anular');
  if(head.book.igualacion.estado==='en_preparacion')a.push('campana');
  if(head.book.igualacion.estado==='activa')a.push('estado_campana');
  return a;
 }
 function clearPreview(){draft=null;attempted=false;preview.hidden=true;review.checked=false;publish.disabled=true;reviewContent.replaceChildren();cancel.disabled=false;}
 function lockForm(lock){operation.disabled=lock||!head;fields.disabled=lock;reason.disabled=lock;previewBtn.disabled=lock||!head;cancel.disabled=lock;}
 function resetOps(prefer){
   const choices=availableOps();operation.replaceChildren(...choices.map(k=>opt(k,opLabels[k])));if(choices.includes(prefer))operation.value=prefer;
   operation.disabled=false;previewBtn.disabled=false;buildFields();
 }
 function renderSequence(list){
   list.replaceChildren();
   sequence.forEach((id,i)=>{
     const n=head.book.necesidades.find(x=>x.id===id),row=el('div'),up=el('button','Subir','ghost'),down=el('button','Bajar','ghost');
     up.type=down.type='button';up.disabled=i===0;down.disabled=i===sequence.length-1;
     const move=j=>{[sequence[i],sequence[j]]=[sequence[j],sequence[i]];clearPreview();renderSequence(list);};
     up.onclick=()=>move(i-1);down.onclick=()=>move(i+1);row.append(el('strong',(i+1)+'. '+n.titulo),up,down);list.append(row);
   });
 }
 function buildFields(){
   if(!head||disposed)return;clearPreview();fields.replaceChildren();reason.value=opLabels[operation.value];const k=operation.value;
   dateField();
   switch(k){
    case 'inaugurar':fields.append(el('p','Declara el primer día real del nuevo periodo. No se importan ayudas anteriores ni se inventa saldo inicial.','wide muted'));break;
    case 'necesidad':{
      const pick=field('need_id','Necesidad a editar','select',{options:[['','Nueva necesidad'],...needOptions()],required:false});
      const title=textField('titulo','Nombre público',100),clase=field('clase','Tipo','select',{options:[['recurrente','Recurrente'],['puntual','Adquisición puntual']]}),state=field('estado','Estado','select',{options:[['prevista','Prevista'],['activa','Activa'],['cumplida','Cumplida'],['cancelada','Cancelada']]});
      const cost=inputAmount('costo','Costo previsto (vacío = desconocido)',false),order=field('orden','Prioridad de adquisición (vacía = sin secuenciar)','number',{required:false,min:1,max:5000,step:1});
      const update=()=>{const n=head.book.necesidades.find(x=>x.id===pick.value);title.value=n?.titulo||'';clase.value=n?.tipo||'puntual';clase.disabled=!!n;state.value=n?.estado||'prevista';cost.value=n?.costo_centavos!=null?(n.costo_centavos/100).toFixed(2):'';order.value=n?.orden??'';order.disabled=clase.value==='recurrente';};
      pick.onchange=update;clase.onchange=()=>{order.disabled=clase.value==='recurrente';if(order.disabled)order.value='';};update();break;}
    case 'secuencia':{sequence=plan.queue.filter(n=>['activa','prevista'].includes(n.estado)).map(n=>n.id);const list=el('div',null,'wide finance-sequence');fields.append(list);renderSequence(list);break;}
    case 'inicio_sesion':textField('frente','Proyecto o frente',100);memo('objetivo','Objetivo público de esta sesión',350,'No incluyas ubicación ni información privada.');{const state=field('estado_corte','Estado del recuento','select',{options:[['contado','Contado'],['pendiente','Pendiente: todavía no conozco el importe']]});const amount=inputAmount('monto','Aportaciones en efectivo recibidas desde el corte anterior',true,'Registra lo recibido en bruto, sin duplicar ingresos. Si realmente fue cero, escribe 0.');const why=textField('motivo_corte','Motivo de recuento pendiente',300,false);why.disabled=true;state.onchange=()=>{const pending=state.value==='pendiente';amount.disabled=pending;amount.required=!pending;why.disabled=!pending;why.required=pending;};}dest();reserveFields();break;
    case 'resolver_corte':field('corte_id','Corte pendiente','select',{options:head.book.cortes.filter(c=>c.estado==='pendiente').map(c=>[c.id,c.fecha+' · '+c.motivo])});inputAmount('monto','Importe exacto pendiente, no registrado anteriormente');dest();reserveFields();fields.append(el('p','Regulariza solo si conoces el importe atribuible a este corte. No mezcles dinero ya registrado ni inventes una cantidad.','wide muted'));break;
    case 'cerrar_sesion':field('estado_sesion','Estado de cierre','select',{options:[['cerrada','Cerrada'],['interrumpida','Interrumpida']]});field('minutos','Minutos efectivos (vacío = no medido)','number',{required:false,min:0,max:1440,step:1});memo('resultado','Resultado público',500);memo('siguiente','Siguiente paso público',350);break;
    case 'ingreso':field('origen','Origen','select',{options:[['aportacion','Aportación externa'],['propia','Aportación propia definitiva'],...(head.book.igualacion.estado!=='en_preparacion'?[['igualacion','Igualación del aliado recibida']]:[])]});media();inputAmount('monto','Importe recibido');textField('concepto','Concepto público',300);dest();reserveFields();publicProof();break;
    case 'gasto':field('necesidad_id','Necesidad del proyecto','select',{options:needOptions(n=>n.estado!=='cancelada')});inputAmount('monto','Gasto real');textField('concepto','Concepto público (sin datos clínicos)',300);{const f=field('financiacion','Financiación','select',{options:[['caja','Caja del proyecto'],['anticipo_propio','Anticipo pagado con dinero propio, recuperable']]});const m=media();f.onchange=()=>{m.disabled=f.value==='anticipo_propio';};}publicProof();fields.append(el('p','Si se paga con caja se utilizan primero las reservas compatibles de la meta y después fondos libres compatibles, por fecha e identificador. Revisa las asignaciones antes de publicar.','wide muted'));break;
    case 'reembolso':field('egreso_id','Anticipo a recuperar','select',{options:plan.advances.filter(a=>a.pendiente>0).map(a=>[a.id,a.fecha+' · '+a.concepto+' · pendiente '+money(a.pendiente)])});inputAmount('monto','Importe realmente recuperado');media();publicProof();break;
    case 'reservar':field('ingreso_id','Ingreso con fondos libres','select',{options:availableIncome()});field('meta','Adquisición','select',{options:metaOptions()});inputAmount('monto','Importe a reservar');break;
    case 'liberar':{
      const options=head.book.reservas_meta.map((r,i)=>[String(i),head.book.necesidades.find(n=>n.id===r.necesidad_id)?.titulo+' · '+money(r.monto_centavos)+' · ingreso '+r.ingreso_id]);field('reservation','Reserva a liberar','select',{options});inputAmount('monto','Importe a liberar');break;}
    case 'devolucion':field('ingreso_id','Aportación externa con fondos libres','select',{options:liveIncome().filter(i=>i.origen_tipo!=='propia'&&availability(i)>0).map(i=>[i.id,i.fecha+' · '+i.concepto+' · libre '+money(availability(i))])});inputAmount('monto','Importe realmente devuelto');textField('concepto','Motivo público de la devolución',300);publicProof();fields.append(el('p','Registra solo una devolución ya realizada, por el mismo medio del ingreso. Si hay reservas vinculadas, libéralas primero. No es un gasto del proyecto.','wide muted'));break;
    case 'especie':field('necesidad_id','Necesidad','select',{options:needOptions(n=>n.estado!=='cancelada')});textField('concepto','Bien o servicio recibido, sin asignarle valor monetario',300);break;
    case 'conciliar':inputAmount('efectivo','Efectivo del proyecto contado',false);inputAmount('banco','Saldo bancario del proyecto comprobado',false);publicProof();fields.append(el('p','Introduce al menos un saldo realmente contrastado. Deja vacío lo no comprobado; vacío no significa cero.','wide muted'));break;
    case 'anular':field('movimiento_id','Movimiento erróneo','select',{options:recordOptions()});memo('motivo','Motivo de la anulación',400,'La operación original queda en la historia. No utilices anulación para ocultar una devolución real.');break;
    case 'campana':textField('aliado','Identidad pública autorizada del aliado',120);dateField('inicio','Inicio acordado',L.today(),'');dateField('cierre','Cierre acordado','','');inputAmount('techo','Techo del aliado');inputAmount('compromiso','Compromiso acreditado');field('medio','Aportaciones elegibles','select',{options:[['todos','Efectivo y transferencia'],['efectivo','Efectivo'],['transferencia','Transferencia']]});dest();textField('evidencia','Enlace HTTPS al compromiso publicado',400);memo('condiciones','Condiciones acordadas, devoluciones y excedentes',500);fields.append(el('p','No actives una campaña sin aceptación escrita del aliado, consentimiento para publicar su identidad y reglas claras. El simulador público no activa nada.','wide muted'));break;
    case 'estado_campana':field('estado','Nuevo estado','select',{options:[['cerrada','Cerrar'],['suspendida','Suspender']]});break;
   }
   lockForm(false);
 }
 function readOp(){
   const k=operation.value,x={tipo:k,fecha:val('fecha')},str=n=>val(n).trim(),amt=(n,optional=false)=>safeAmount(val(n),optional);
   const proof=()=>str('comprobante')||null,extras=()=>({destino:str('destino')||null,meta:str('meta')||null,reserva:amt('reserva',true)||0});
   switch(k){
    case 'necesidad':return {...x,id:str('need_id')||null,titulo:str('titulo'),clase:str('clase'),estado:str('estado'),costo_centavos:amt('costo',true),orden:str('orden')?Number(str('orden')):null};
    case 'secuencia':return {...x,ids:[...sequence]};
    case 'inicio_sesion':return {...x,monto:str('estado_corte')==='pendiente'?null:amt('monto'),motivo:str('motivo_corte'),frente:str('frente'),objetivo:str('objetivo'),...extras()};
    case 'resolver_corte':return {...x,corte_id:str('corte_id'),monto:amt('monto'),...extras()};
    case 'cerrar_sesion':return {...x,estado:str('estado_sesion'),minutos:str('minutos')===''?null:Number(str('minutos')),resultado:str('resultado'),siguiente:str('siguiente')};
    case 'ingreso':return {...x,origen:str('origen'),medio:str('medio'),monto:amt('monto'),concepto:str('concepto'),comprobante:proof(),...extras()};
    case 'gasto':return {...x,necesidad_id:str('necesidad_id'),monto:amt('monto'),concepto:str('concepto'),financiacion:str('financiacion'),medio:str('medio'),comprobante:proof()};
    case 'reembolso':return {...x,egreso_id:str('egreso_id'),monto:amt('monto'),medio:str('medio'),comprobante:proof()};
    case 'reservar':return {...x,ingreso_id:str('ingreso_id'),meta:str('meta'),monto:amt('monto')};
    case 'liberar':{const r=head.book.reservas_meta[Number(str('reservation'))];return {...x,ingreso_id:r?.ingreso_id,meta:r?.necesidad_id,monto:amt('monto')};}
    case 'devolucion':return {...x,ingreso_id:str('ingreso_id'),monto:amt('monto'),concepto:str('concepto'),comprobante:proof()};
    case 'especie':return {...x,necesidad_id:str('necesidad_id'),concepto:str('concepto')};
    case 'conciliar':return {...x,efectivo:amt('efectivo',true),banco:amt('banco',true),comprobante:proof()};
    case 'anular':return {...x,movimiento_id:str('movimiento_id'),motivo:str('motivo')};
    case 'campana':return {...x,aliado:str('aliado'),inicio:str('inicio'),cierre:str('cierre'),techo:amt('techo'),compromiso:amt('compromiso'),medio:str('medio'),destino:str('destino')||null,evidencia:str('evidencia'),condiciones:str('condiciones')};
    case 'estado_campana':return {...x,estado:str('estado')};default:return x;
   }
 }
 function previewChange(candidate,op){
   const next=L.derive(candidate),p=el('div');p.append(el('p',opLabels[op.tipo]+' · fecha '+op.fecha+' · revisión '+(head.revision+1)));
   const grid=el('div',null,'finance-summary');
   for(const [label,before,after] of [['Caja',plan.totalCash,next.totalCash],['Disponible',plan.available,next.available],['Reservas',plan.totalReserve,next.totalReserve],['Gasto económico',plan.paid,next.paid],['Anticipos pendientes',plan.pendingAdvances,next.pendingAdvances]])grid.append(metric(label,money(before)+' → '+money(after)));
   p.append(grid);
   const changed=el('ul');
   for(const [k,label] of [['ingresos','Ingreso'],['egresos','Gasto'],['reembolsos','Reembolso'],['devoluciones','Devolución'],['especie','En especie'],['cortes','Corte'],['correcciones','Corrección']]){
     for(const r of (candidate[k]||[]).filter(r=>!(head.book[k]||[]).some(o=>o.id===r.id)))changed.append(el('li',label+': '+(r.concepto||r.motivo||r.fecha)+(r.monto_centavos!=null?' · '+money(r.monto_centavos):'')+' · '+r.id));
   }
   for(const r of candidate.asignaciones.filter(a=>!head.book.asignaciones.some(o=>C.stable(o)===C.stable(a))))changed.append(el('li','Financiación '+r.ingreso_id+' → '+r.egreso_id+' · '+money(r.monto_centavos)));
   for(const r of candidate.reservas_meta.filter(a=>!head.book.reservas_meta.some(o=>C.stable(o)===C.stable(a))))changed.append(el('li','Reserva '+r.ingreso_id+' → '+r.necesidad_id+' · '+money(r.monto_centavos)));
   for(const r of candidate.sesiones.filter(s=>!head.book.sesiones.some(o=>C.stable(o)===C.stable(s))))changed.append(el('li','Sesión '+r.estado+' · '+r.frente+' · '+(r.resultado||r.objetivo)));
   if(next.current)changed.append(el('li','Meta visible: '+next.current.titulo+' · financiación '+money(next.current.accumulated)));
   if(op.tipo==='campana')changed.append(el('li','Activación expresa de igualación: '+candidate.igualacion.aliado+' · compromiso '+money(candidate.igualacion.comprometido_centavos)));
   if(changed.childElementCount)p.append(changed);
   p.append(el('p','Toda publicación queda en el historial público. Revisa también las cifras y los textos antes de confirmar.','muted'));return p;
 }
 function prepare(e){
   e.preventDefault();if(disposed||busy||attempted||!head||!form.reportValidity())return;
   try{const op=readOp();if(op.fecha>L.today())throw Error('No registres una fecha futura.');const candidate=L.apply(head.book,op,()=>crypto.randomUUID());const why=reason.value.trim();if(!why)throw Error('Indica el motivo público.');
     draft={revision:head.revision+1,request_id:crypto.randomUUID(),book:candidate,reason:why};attempted=false;reviewContent.replaceChildren(previewChange(candidate,op));preview.hidden=false;review.checked=false;publish.disabled=true;cancel.disabled=false;setStatus('Cambio preparado. Todavía no está publicado.');preview.scrollIntoView({block:'nearest'});
   }catch(e){clearPreview();setStatus(e.message||'No se pudo validar el cambio','error');}
 }
 async function finish(r){
   head=r;plan=L.derive(r.book);clearPreview();paintSummary();resetOps(operation.value);setStatus('Revisión '+r.revision+' guardada y releída desde la fuente pública.','ok');
 }
 async function read(){
   if(disposed||busy)return;busy=true;refresh.disabled=true;const t=++epoch;
   try{
     if(draft&&attempted){
       const r=await C.request(draft.request_id);if(disposed||t!==epoch)return;
       if(r){if(r.revision!==draft.revision||r.reason!==draft.reason||C.stable(r.book)!==C.stable(draft.book))throw Error('La solicitud tiene una respuesta distinta. No se afirma guardado.');await finish(r);return;}
       const latest=await C.latest();if(disposed||t!==epoch)return;
       if(latest.revision<draft.revision){setStatus('La solicitud aún no aparece. Se conserva íntegra; reintenta el mismo ID. No prepares otra operación.','error');return;}
       // A different revision occupied the expected number. The old candidate can no longer commit.
       const values=Object.fromEntries([...fields.querySelectorAll('[name]')].map(e=>[e.name,e.value])),why=reason.value,preferred=operation.value;
       head=latest;plan=L.derive(latest.book);clearPreview();paintSummary();resetOps(preferred);
       if(operation.value===preferred){for(const e of fields.querySelectorAll('[name]'))if(Object.hasOwn(values,e.name)&&(e.tagName!=='SELECT'||[...e.options].some(o=>o.value===values[e.name]))){e.value=values[e.name];if(e.name==='need_id')e.dispatchEvent(new Event('change'));}reason.value=why;}
       setStatus('La revisión cambió y la solicitud anterior no se publicó. Revisa nuevamente todos los campos y prepara el cambio sobre el libro actualizado.','error');return;
     }
     const current=await C.latest();if(disposed||t!==epoch)return;
     const prefer=operation.value;head=current;plan=L.derive(current.book);paintSummary();resetOps(prefer);setStatus('Libro vigente leído · revisión '+head.revision+'.','ok');
   }catch(e){setStatus('No se pudo confirmar el libro: '+(e.message||e),'error');if(!head)lockForm(true);}
   finally{if(!disposed&&t===epoch){busy=false;refresh.disabled=false;publish.disabled=!draft||!review.checked;}}
 }
 async function send(){
   if(!draft||!review.checked||busy||disposed)return;busy=true;attempted=true;lockForm(true);refresh.disabled=true;publish.disabled=true;const t=++epoch;
   setStatus('Publicando y verificando la misma solicitud…');
   try{const r=await C.publish(client,draft);if(disposed||t!==epoch)return;await finish(r);}
   catch(e){if(!disposed&&t===epoch)setStatus((e.message||e)+'\nNo cambies ni dupliques la solicitud. Reintenta o pulsa Actualizar y cotejar.','error');}
   finally{if(!disposed&&t===epoch){busy=false;refresh.disabled=false;publish.disabled=!draft||!review.checked;}}
 }
 operation.onchange=buildFields;form.addEventListener('input',()=>{if(draft&&!attempted)clearPreview();});form.addEventListener('submit',prepare);
 review.onchange=()=>publish.disabled=!draft||!review.checked||busy;publish.onclick=send;cancel.onclick=()=>{if(!attempted){clearPreview();lockForm(false);}};refresh.onclick=read;
 read();
 return {dispose(){disposed=true;epoch++;container.replaceChildren();}};
}
root.OGPFinanceAdmin=Object.freeze({mount,safeAmount});
})(typeof globalThis!=='undefined'?globalThis:this);
