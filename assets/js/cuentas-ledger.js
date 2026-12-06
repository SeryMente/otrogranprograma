/* Cuentas Claras v4: libro de proyecto, caja, anticipos y actividad. No IO. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.OGPFinanceLedger=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const fail=m=>{throw Error(m);};
const MAX=100000000000, LIMIT=5000;
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const cents=n=>integer(n)&&n<=MAX;
const positive=n=>cents(n)&&n>0;
const sum=a=>a.reduce((s,n)=>{const t=s+n;if(!integer(t))fail('Total fuera de rango');return t;},0);
const amount=a=>sum(a.map(x=>x.monto_centavos));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const txt=(v,n=300)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=n;
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const publicLink=v=>v===null||typeof v==='string'&&v.length<=400&&/^https:\/\/[A-Za-z0-9.-]+(?:\/[^?#\s]*)?$/.test(v);
const states={activa:'Activa',prevista:'Prevista',cumplida:'Cumplida',cancelada:'Cancelada'};
const obj=(x,fields,msg)=>{if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).some(k=>!fields.includes(k)))fail(msg);};
const own=(o,k)=>Object.hasOwn(o,k);
const media=['efectivo','transferencia'];
const origins=['aportacion','propia','igualacion','limosna'];
const arrays=['necesidades','ingresos','egresos','reembolsos','asignaciones','reservas_meta','correcciones','cortes','sesiones','especie'];
function today(){const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;}
function derive(d){
  obj(d,['version','moneda','actualizado','responsable',...arrays,'devoluciones','periodo_recaudacion','igualacion','conciliacion'],'Libro inválido');
  if(d.version!==4||d.moneda!=='MXN'||!day(d.actualizado)||d.responsable!=='Víctor Hugo Torres Méndez')fail('Versión o responsable inválido');
  for(const k of arrays)if(!Array.isArray(d[k])||d[k].length>LIMIT)fail('Lista inválida: '+k);const returns=own(d,'devoluciones')?d.devoluciones:[];if(!Array.isArray(returns)||returns.length>LIMIT)fail('Lista de devoluciones inválida');
  obj(d.periodo_recaudacion,['inicio'],'Periodo inválido');
  const inicio=d.periodo_recaudacion.inicio;
  if(inicio!==null&&(!day(inicio)||inicio>d.actualizado))fail('Periodo inválido');
  const need=new Map(),orders=new Set(),all=new Map();
  for(const n of d.necesidades){
    obj(n,['id','titulo','tipo','estado','costo_centavos','orden'],'Necesidad inválida');
    if(!id(n.id)||need.has(n.id)||!txt(n.titulo,100)||!['recurrente','puntual'].includes(n.tipo)||!own(states,n.estado)||!(n.costo_centavos===null||positive(n.costo_centavos)))fail('Necesidad inválida');
    if(n.tipo==='puntual'){if(n.orden!==null){if(!integer(n.orden)||n.orden<1||n.orden>LIMIT||orders.has(n.orden))fail('Secuencia inválida');orders.add(n.orden);}}
    else if(n.orden!=null)fail('Recurrente no puede secuenciarse como meta');
    need.set(n.id,n);
  }
  const dated=(r,label)=>{if(!id(r.id)||all.has(r.id)||!day(r.fecha)||!inicio||r.fecha<inicio||r.fecha>d.actualizado)fail('ID, fecha o periodo inválido: '+label);all.set(r.id,r);};
  const known=n=>typeof n==='string'&&need.has(n);
  const directNeed=n=>known(n)&&need.get(n).estado!=='cancelada';
  for(const i of d.ingresos){
    obj(i,['id','fecha','monto_centavos','origen_tipo','medio','necesidad_id','concepto','comprobante','campana_id'],'Ingreso inválido');dated(i,'ingreso');
    if(!positive(i.monto_centavos)||!origins.includes(i.origen_tipo)||!media.includes(i.medio)||!(i.necesidad_id===null||known(i.necesidad_id))||!txt(i.concepto)||!publicLink(i.comprobante)||!(i.campana_id===null||id(i.campana_id)))fail('Ingreso inválido');
    if(i.origen_tipo==='limosna'&&i.medio!=='efectivo'||i.origen_tipo!=='igualacion'&&i.campana_id!==null)fail('Origen incompatible');
  }
  for(const e of d.egresos){
    obj(e,['id','fecha','monto_centavos','necesidad_id','concepto','financiacion','medio','comprobante'],'Gasto inválido');dated(e,'gasto');
    if(!positive(e.monto_centavos)||!known(e.necesidad_id)||!txt(e.concepto)||!publicLink(e.comprobante)||!(e.financiacion==='caja'&&media.includes(e.medio)||e.financiacion==='anticipo_propio'&&e.medio==='propio'))fail('Gasto fuera del proyecto o financiación inválida');
  }
  const expenses=new Map(d.egresos.map(e=>[e.id,e]));
  for(const r of d.reembolsos){
    obj(r,['id','fecha','monto_centavos','egreso_id','medio','concepto','comprobante'],'Reembolso inválido');dated(r,'reembolso');const e=expenses.get(r.egreso_id);
    if(!positive(r.monto_centavos)||!e||e.financiacion!=='anticipo_propio'||r.fecha<e.fecha||!media.includes(r.medio)||!txt(r.concepto)||!publicLink(r.comprobante))fail('Reembolso sin anticipo válido');
  }
  const incoming=new Map(d.ingresos.map(i=>[i.id,i]));
  for(const r of returns){
    obj(r,['id','fecha','ingreso_id','monto_centavos','medio','concepto','comprobante'],'Devolución inválida');dated(r,'devolución');
    const i=incoming.get(r.ingreso_id);
    if(!i||i.origen_tipo==='propia'||r.fecha<i.fecha||r.medio!==i.medio||!positive(r.monto_centavos)||!txt(r.concepto)||!publicLink(r.comprobante))fail('Devolución sin aportación externa compatible');
  }
  const financialIds=new Set(all.keys()),voided=new Set();
  for(const c of d.correcciones){
    obj(c,['id','fecha','movimiento_id','motivo','accion'],'Corrección inválida');dated(c,'corrección');
    if(!financialIds.has(c.movimiento_id)||voided.has(c.movimiento_id)||c.accion!=='anular'||!txt(c.motivo,400)||c.fecha<all.get(c.movimiento_id).fecha)fail('Corrección inválida');
    voided.add(c.movimiento_id);
  }
  const live=a=>a.filter(r=>!voided.has(r.id));
  const inc=live(d.ingresos),exp=live(d.egresos),refund=live(d.reembolsos),returned=live(returns),incMap=new Map(inc.map(x=>[x.id,x])),expMap=new Map(exp.map(x=>[x.id,x]));
  const paidBack=new Map(),returnedByIncome=new Map(),add=(m,k,v)=>m.set(k,sum([m.get(k)||0,v]));for(const r of returned){if(!incMap.has(r.ingreso_id))fail('Devolución de ingreso anulado');add(returnedByIncome,r.ingreso_id,r.monto_centavos);}
  for(const r of refund){const e=expMap.get(r.egreso_id);if(!e)fail('Reembolso de gasto anulado');add(paidBack,e.id,r.monto_centavos);if(paidBack.get(e.id)>e.monto_centavos)fail('Reembolso superior al anticipo');}
  const outs=new Map(exp.filter(x=>x.financiacion==='caja').map(x=>[x.id,x]));
  for(const r of refund)outs.set(r.id,{...r,necesidad_id:expMap.get(r.egreso_id).necesidad_id});
  const assigned=new Map(),funded=new Map(),reserved=new Map(),pairs=new Set();
  const splits={};for(const o of [...origins,'externas','todos','efectivo','transferencia'])splits[o]={received:0,recurring:0,goal:0,reserved:0,unallocated:0,other:0,returned:0};
  const ext=i=>['aportacion','limosna','igualacion'].includes(i.origen_tipo);
  const groups=i=>[i.origen_tipo,'todos',i.medio,...(ext(i)?['externas']:[])];
  const addSplit=(i,k,v)=>{for(const g of groups(i))splits[g][k]=sum([splits[g][k],v]);};
  const spentByNeed=new Map(),cashByNeed=new Map(),externalByNeed=new Map(),reservedCash=new Map(),reservedExternal=new Map();
  for(const i of inc){addSplit(i,'received',i.monto_centavos);addSplit(i,'returned',returnedByIncome.get(i.id)||0);}
  for(const a of d.asignaciones){
    obj(a,['ingreso_id','egreso_id','monto_centavos'],'Asignación inválida');
    const i=incMap.get(a.ingreso_id),e=outs.get(a.egreso_id),k=a.ingreso_id+'|'+a.egreso_id;
    if(!i||!e||pairs.has(k)||!positive(a.monto_centavos)||i.medio!==e.medio||i.fecha>e.fecha||i.necesidad_id!==null&&i.necesidad_id!==e.necesidad_id)fail('Asignación incompatible: origen, fecha, medio o destino');
    pairs.add(k);add(assigned,i.id,a.monto_centavos);add(funded,e.id,a.monto_centavos);
    add(spentByNeed,e.necesidad_id,a.monto_centavos);if(i.medio==='efectivo')add(cashByNeed,e.necesidad_id,a.monto_centavos);if(ext(i))add(externalByNeed,e.necesidad_id,a.monto_centavos);
    addSplit(i,need.get(e.necesidad_id).tipo==='recurrente'?'recurring':'goal',a.monto_centavos);
  }
  for(const [k,e] of outs)if((funded.get(k)||0)!==e.monto_centavos)fail('Salida sin financiación completa: '+k);
  for(const a of d.reservas_meta){
    obj(a,['ingreso_id','necesidad_id','monto_centavos'],'Reserva inválida');
    const i=incMap.get(a.ingreso_id),n=need.get(a.necesidad_id),k='r|'+a.ingreso_id+'|'+a.necesidad_id;
    if(!i||!n||n.tipo!=='puntual'||!['activa','prevista'].includes(n.estado)||n.orden===null||pairs.has(k)||!positive(a.monto_centavos)||i.necesidad_id!==null&&i.necesidad_id!==n.id)fail('Reserva inválida o destino restringido');
    pairs.add(k);add(assigned,i.id,a.monto_centavos);add(reserved,n.id,a.monto_centavos);if(i.medio==='efectivo')add(reservedCash,n.id,a.monto_centavos);if(ext(i))add(reservedExternal,n.id,a.monto_centavos);addSplit(i,'reserved',a.monto_centavos);
  }
  for(const i of inc){const used=sum([assigned.get(i.id)||0,returnedByIncome.get(i.id)||0]);if(used>i.monto_centavos)fail('Ingreso sobreasignado');addSplit(i,'unallocated',i.monto_centavos-used);}
  const balances=Object.fromEntries(media.map(m=>[m,amount(inc.filter(i=>i.medio===m))-amount([...outs.values()].filter(e=>e.medio===m))-amount(returned.filter(r=>r.medio===m))]));
  if(Object.values(balances).some(v=>v<0))fail('Caja negativa');
  const pending=exp.filter(e=>e.financiacion==='anticipo_propio').map(e=>({...e,reembolsado:paidBack.get(e.id)||0,pendiente:e.monto_centavos-(paidBack.get(e.id)||0)}));
  const describe=n=>{const paid=amount(exp.filter(r=>r.necesidad_id===n.id)),reserve=reserved.get(n.id)||0,fundedAmount=spentByNeed.get(n.id)||0,accumulated=sum([reserve,fundedAmount]);return {...n,paid,reserve,accumulated,funded:fundedAmount,pendingAdvance:sum(pending.filter(e=>e.necesidad_id===n.id).map(e=>e.pendiente)),paidAlms:cashByNeed.get(n.id)||0,reserveAlms:reservedCash.get(n.id)||0,paidExternal:externalByNeed.get(n.id)||0,reserveExternal:reservedExternal.get(n.id)||0,missing:n.costo_centavos===null?null:Math.max(0,n.costo_centavos-accumulated)};};
  const punctual=d.necesidades.filter(n=>n.tipo==='puntual'),queue=punctual.filter(n=>n.orden!==null).sort((a,b)=>a.orden-b.orden),current=queue.find(n=>['activa','prevista'].includes(n.estado))||null;
  let open=0;const sessions=new Map(),days=new Map();
  for(const s of d.sesiones){
    obj(s,['id','fecha','frente','objetivo','estado','fecha_cierre','minutos','resultado','siguiente'],'Sesión inválida');dated(s,'sesión');
    if(!txt(s.frente,100)||!txt(s.objetivo,350)||!['abierta','cerrada','interrumpida'].includes(s.estado))fail('Sesión inválida');
    if(s.estado==='abierta'){open++;if(s.fecha_cierre!==null||s.minutos!==null||s.resultado!==null||s.siguiente!==null)fail('Sesión abierta con cierre ficticio');}
    else{if(!day(s.fecha_cierre)||s.fecha_cierre<s.fecha||s.fecha_cierre>d.actualizado||!(s.minutos===null||integer(s.minutos)&&s.minutos<=1440)||!txt(s.resultado,500)||!txt(s.siguiente,350))fail('Cierre de sesión inválido');if(s.minutos!==null&&s.fecha===s.fecha_cierre)add(days,s.fecha,s.minutos);}
    sessions.set(s.id,s);
  }
  if(open>1||[...days.values()].some(v=>v>1440))fail('Sesiones superpuestas o duración diaria inválida');
  const cutIncome=new Set(),cutSessions=new Set();
  for(const c of d.cortes){
    obj(c,['id','fecha','monto_centavos','ingreso_id','sesion_id','estado','motivo','fecha_conteo'],'Corte inválido');dated(c,'corte');
    const s=sessions.get(c.sesion_id),i=d.ingresos.find(x=>x.id===c.ingreso_id);
    if(!s||s.fecha!==c.fecha||cutSessions.has(c.sesion_id)||!['contado','pendiente'].includes(c.estado))fail('Corte duplicado o sin sesión');
    if(c.estado==='pendiente'){
      if(c.monto_centavos!==null||c.ingreso_id!==null||c.fecha_conteo!==null||!txt(c.motivo,300))fail('Corte pendiente sin motivo o con importe ficticio');
    }else{
      if(!cents(c.monto_centavos)||!day(c.fecha_conteo)||c.fecha_conteo<c.fecha||c.fecha_conteo>d.actualizado||!(c.motivo===null||txt(c.motivo,300))||c.monto_centavos===0&&c.ingreso_id!==null||c.monto_centavos>0&&(!i||i.monto_centavos!==c.monto_centavos||i.fecha!==c.fecha_conteo||i.origen_tipo!=='aportacion'||i.medio!=='efectivo'||cutIncome.has(i.id)))fail('Corte sin ingreso correspondiente');
    }
    cutSessions.add(c.sesion_id);if(i)cutIncome.add(i.id);
  }
  if(cutSessions.size!==sessions.size)fail('Sesión sin corte de efectivo');
  for(const x of d.especie){obj(x,['id','fecha','necesidad_id','concepto'],'Aporte en especie inválido');dated(x,'especie');if(!known(x.necesidad_id)||!txt(x.concepto))fail('Aporte en especie inválido');}
  const m=d.igualacion;obj(m,['estado','id','aliado','inicio','cierre','techo_centavos','comprometido_centavos','necesidad_id','medio','evidencia','condiciones','fin_efectivo'],'Igualación inválida');
  const matches=inc.filter(i=>i.origen_tipo==='igualacion');
  let matching={eligible:0,expected:0,received:0,pending:0,excess:0,items:[]};
  if(m.estado==='en_preparacion'){
    if(Object.keys(m).some(k=>k!=='estado'&&m[k]!==null)||matches.length)fail('Campaña no activada');
  }else{
    if(!['activa','cerrada','suspendida'].includes(m.estado)||!id(m.id)||!txt(m.aliado,120)||!day(m.inicio)||!day(m.cierre)||!inicio||m.inicio<inicio||m.cierre<m.inicio||!positive(m.techo_centavos)||!positive(m.comprometido_centavos)||m.comprometido_centavos>m.techo_centavos||!(m.necesidad_id===null||known(m.necesidad_id))||!['todos',...media].includes(m.medio)||!m.evidencia||!publicLink(m.evidencia)||!txt(m.condiciones,500))fail('Campaña sin compromiso acreditado');
    if(m.estado==='activa'&&m.fin_efectivo!=null||m.estado!=='activa'&&(!day(m.fin_efectivo)||m.fin_efectivo>d.actualizado))fail('Cierre de campaña inválido');
    const cutoff=m.fin_efectivo&&m.fin_efectivo<m.cierre?m.fin_efectivo:m.cierre;
    const eligible=inc.filter(i=>i.origen_tipo==='aportacion'&&i.fecha>=m.inicio&&i.fecha<=cutoff&&(m.medio==='todos'||i.medio===m.medio)&&(m.necesidad_id===null||i.necesidad_id===m.necesidad_id)).sort((a,b)=>a.fecha.localeCompare(b.fecha)||a.id.localeCompare(b.id));
    let cap=m.comprometido_centavos;const items=eligible.map(i=>{const net=i.monto_centavos-(returnedByIncome.get(i.id)||0),v=Math.min(cap,net);cap-=v;return {id:i.id,elegible:net,igualado:v};});
    if(matches.some(i=>i.campana_id!==m.id||i.fecha<m.inicio||i.necesidad_id!==m.necesidad_id))fail('Ingreso del aliado incompatible');
    const expected=m.comprometido_centavos-cap,received=sum(matches.map(i=>i.monto_centavos-(returnedByIncome.get(i.id)||0)));
    if(received>m.comprometido_centavos)fail('Igualación superior al compromiso acreditado');
    matching={eligible:sum(items.map(i=>i.elegible)),expected,received,pending:Math.max(0,expected-received),excess:Math.max(0,received-expected),items};
  }
  const c=d.conciliacion;obj(c,['estado','fecha','efectivo_centavos','banco_centavos','esperado_efectivo','esperado_banco','movimientos','evidencia'],'Conciliación inválida');
  const movements=d.ingresos.length+d.egresos.length+d.reembolsos.length+returns.length+d.correcciones.length;
  if(c.estado==='pendiente'){if(Object.keys(c).some(k=>k!=='estado'&&c[k]!==null))fail('Conciliación pendiente con importes');}
  else if(c.estado!=='declarada'||!day(c.fecha)||!inicio||c.fecha<inicio||c.fecha>d.actualizado||!(c.efectivo_centavos===null||cents(c.efectivo_centavos))||!(c.banco_centavos===null||cents(c.banco_centavos))||c.efectivo_centavos===null&&c.banco_centavos===null||![c.esperado_efectivo,c.esperado_banco].every(cents)||!integer(c.movimientos)||c.movimientos>movements||!publicLink(c.evidencia)||c.movimientos===movements&&(c.esperado_efectivo!==balances.efectivo||c.esperado_banco!==balances.transferencia))fail('Conciliación inválida');
  const totalCash=balances.efectivo+balances.transferencia,totalReserve=sum([...reserved.values()]);
  return {inicio,current:current?describe(current):null,recurring:d.necesidades.filter(n=>n.tipo==='recurrente'&&n.estado==='activa').map(describe),queue:queue.map(describe),unsequenced:punctual.filter(n=>n.orden===null).map(describe),plannedRecurring:d.necesidades.filter(n=>n.tipo==='recurrente'&&n.estado!=='activa').map(describe),splits,balances,totalCash,totalReserve,available:totalCash-totalReserve,paid:amount(exp),pendingAdvances:sum(pending.map(e=>e.pendiente)),advances:pending,refundTotal:amount(refund),returnedTotal:amount(returned),income:amount(inc),matching,voided:[...voided],movements,conciliationCurrent:c.estado==='declarada'&&c.movimientos===movements,
    alms:splits.efectivo.received,legacyCash:amount(inc.filter(i=>i.origen_tipo==='limosna')),newCash:amount(inc.filter(i=>i.origen_tipo==='aportacion'&&i.medio==='efectivo')),recurringSpentAlms:splits.efectivo.recurring,goalSpentAlms:splits.efectivo.goal,almsReserved:splits.efectivo.reserved,otherAlms:0,unallocatedAlms:splits.efectivo.unallocated};
}
const clone=o=>JSON.parse(JSON.stringify(o));
function apply(book,op,uid){
 const d=clone(book),x=clone(op),make=()=>uid(),date=x.fecha||today();if(!own(d,'devoluciones'))d.devoluciones=[];if(!day(date))fail('Fecha inválida');if(date>d.actualizado)d.actualizado=date;
 const active=()=>derive(d),need=n=>d.necesidades.find(v=>v.id===n),exists=n=>{if(!need(n))fail('Selecciona necesidad del proyecto');};
 const record=(data)=>({id:make(),fecha:date,...data});
 function reserve(i,n,v){if(!positive(v))fail('Importe de reserva inválido');const a=d.reservas_meta.find(x=>x.ingreso_id===i&&x.necesidad_id===n);if(a)a.monto_centavos=sum([a.monto_centavos,v]);else d.reservas_meta.push({ingreso_id:i,necesidad_id:n,monto_centavos:v});}
 function allocate(target,n,m,v){
   let left=v;const invalid=new Set(d.correcciones.map(c=>c.movimiento_id));
   const eligible=d.ingresos.filter(i=>!invalid.has(i.id)&&i.medio===m&&i.fecha<=date&&(i.necesidad_id===null||i.necesidad_id===n)).sort((a,b)=>a.fecha.localeCompare(b.fecha)||a.id.localeCompare(b.id));
   const assign=(i,a)=>{if(a<=0)return;const row=d.asignaciones.find(z=>z.ingreso_id===i&&z.egreso_id===target);if(row)row.monto_centavos+=a;else d.asignaciones.push({ingreso_id:i,egreso_id:target,monto_centavos:a});left-=a;};
   for(const i of eligible){const z=d.reservas_meta.find(r=>r.ingreso_id===i.id&&r.necesidad_id===n);if(z&&left){const v=Math.min(left,z.monto_centavos);z.monto_centavos-=v;assign(i.id,v);}}
   d.reservas_meta=d.reservas_meta.filter(r=>r.monto_centavos>0);
   for(const i of eligible){if(!left)break;const used=amount(d.asignaciones.filter(r=>r.ingreso_id===i.id))+amount(d.reservas_meta.filter(r=>r.ingreso_id===i.id))+amount(d.devoluciones.filter(r=>r.ingreso_id===i.id&&!invalid.has(r.id)));assign(i.id,Math.min(left,i.monto_centavos-used));}
   if(left)fail('Fondos disponibles compatibles insuficientes; registra un anticipo propio si realmente lo pagaste de tu bolsillo.');
 }
 switch(x.tipo){
 case 'inaugurar':if(d.periodo_recaudacion.inicio!==null)fail('Periodo ya inaugurado');d.periodo_recaudacion.inicio=date;break;
 case 'necesidad':{
   const n=need(x.id);const val={id:x.id||make(),titulo:x.titulo,tipo:x.clase,estado:x.estado,costo_centavos:x.costo_centavos, ...(x.clase==='puntual'?{orden:x.orden}:{})};
   if(n){if(n.tipo!==val.tipo)fail('No cambies el tipo histórico');d.necesidades[d.necesidades.indexOf(n)]=val;}else d.necesidades.push(val);
   break;}
 case 'secuencia':{
   const queued=d.necesidades.filter(n=>n.tipo==='puntual'&&n.orden!==null&&['activa','prevista'].includes(n.estado)).sort((a,b)=>a.orden-b.orden);
   if(!Array.isArray(x.ids)||x.ids.length!==queued.length||new Set(x.ids).size!==queued.length||queued.some(n=>!x.ids.includes(n.id)))fail('Secuencia no corresponde a metas pendientes');
   const priorities=queued.map(n=>n.orden);x.ids.forEach((id,i)=>{need(id).orden=priorities[i];});break;}
 case 'ingreso':{
   const i=record({monto_centavos:x.monto,origen_tipo:x.origen,medio:x.medio,necesidad_id:x.destino||null,concepto:x.concepto,comprobante:x.comprobante||null,campana_id:x.origen==='igualacion'?d.igualacion.id:null});
   d.ingresos.push(i);if(x.reserva>0){exists(x.meta);reserve(i.id,x.meta,x.reserva);}break;}
 case 'reservar':exists(x.meta);reserve(x.ingreso_id,x.meta,x.monto);break;
 case 'liberar':{const a=d.reservas_meta.find(v=>v.ingreso_id===x.ingreso_id&&v.necesidad_id===x.meta);if(!a||!positive(x.monto)||x.monto>a.monto_centavos)fail('Reserva insuficiente');a.monto_centavos-=x.monto;d.reservas_meta=d.reservas_meta.filter(v=>v.monto_centavos);break;}
 case 'gasto':{
   exists(x.necesidad_id);if(need(x.necesidad_id).estado==='cancelada')fail('Necesidad cancelada');
   const e=record({monto_centavos:x.monto,necesidad_id:x.necesidad_id,concepto:x.concepto,financiacion:x.financiacion,medio:x.financiacion==='anticipo_propio'?'propio':x.medio,comprobante:x.comprobante||null});
   if(e.financiacion==='caja')allocate(e.id,e.necesidad_id,e.medio,e.monto_centavos);d.egresos.push(e);break;}
 case 'reembolso':{
   const p=active().advances.find(a=>a.id===x.egreso_id);if(!p||!positive(x.monto)||x.monto>p.pendiente)fail('Anticipo insuficiente');
   const r=record({monto_centavos:x.monto,egreso_id:p.id,medio:x.medio,concepto:'Recuperación de anticipo propio',comprobante:x.comprobante||null});allocate(r.id,p.necesidad_id,r.medio,r.monto_centavos);d.reembolsos.push(r);break;}
 case 'devolucion':{
   const p=active(),i=d.ingresos.find(v=>v.id===x.ingreso_id&&!p.voided.includes(v.id));if(!i||i.origen_tipo==='propia')fail('Selecciona una aportación externa');
   d.devoluciones.push(record({ingreso_id:i.id,monto_centavos:x.monto,medio:i.medio,concepto:x.concepto,comprobante:x.comprobante||null}));break;}
 case 'anular':{
   const p=active(),v=[...d.ingresos,...d.egresos,...d.reembolsos,...d.devoluciones].find(a=>a.id===x.movimiento_id);if(!v||p.voided.includes(v.id))fail('Movimiento no anulable');
   if(d.ingresos.includes(v)&&(d.asignaciones.some(a=>a.ingreso_id===v.id)||d.devoluciones.some(r=>r.ingreso_id===v.id&&!p.voided.includes(r.id))))fail('Anula antes los gastos dependientes o corrige su financiación');
   if(d.reembolsos.some(a=>a.egreso_id===v.id&&!p.voided.includes(a.id)))fail('Anula antes los reembolsos dependientes');
   d.reservas_meta=d.reservas_meta.filter(a=>a.ingreso_id!==v.id);d.asignaciones=d.asignaciones.filter(a=>a.egreso_id!==v.id);d.correcciones.push(record({movimiento_id:v.id,motivo:x.motivo,accion:'anular'}));break;}
 case 'inicio_sesion':{
   if(d.sesiones.some(s=>s.estado==='abierta'))fail('Cierra la sesión anterior');
   const s=record({frente:x.frente,objetivo:x.objetivo,estado:'abierta',fecha_cierre:null,minutos:null,resultado:null,siguiente:null});let i=null;
   if(x.monto===null){if(!txt(x.motivo,300)||x.reserva>0)fail('Explica el recuento pendiente sin inventar una cantidad');}
   else if(!cents(x.monto)||x.monto===0&&x.reserva>0)fail('Declara el efectivo contado; no reserves lo no recibido');
   if(x.monto){i=record({monto_centavos:x.monto,origen_tipo:'aportacion',medio:'efectivo',necesidad_id:x.destino||null,concepto:'Recuento de aportaciones en efectivo',comprobante:null,campana_id:null});d.ingresos.push(i);if(x.reserva>0)reserve(i.id,x.meta,x.reserva);}
   d.sesiones.push(s);d.cortes.push(record({monto_centavos:x.monto,ingreso_id:i?.id||null,sesion_id:s.id,estado:x.monto===null?'pendiente':'contado',motivo:x.monto===null?x.motivo:null,fecha_conteo:x.monto===null?null:date}));break;}
 case 'resolver_corte':{
   const c=d.cortes.find(c=>c.id===x.corte_id&&c.estado==='pendiente');if(!c||!cents(x.monto)||x.monto===0&&x.reserva>0)fail('Recuento no válido');let i=null;
   if(x.monto){i=record({monto_centavos:x.monto,origen_tipo:'aportacion',medio:'efectivo',necesidad_id:x.destino||null,concepto:'Regularización de recuento pendiente',comprobante:null,campana_id:null});d.ingresos.push(i);if(x.reserva>0)reserve(i.id,x.meta,x.reserva);}
   Object.assign(c,{estado:'contado',monto_centavos:x.monto,ingreso_id:i?.id||null,fecha_conteo:date});break;}
 case 'cerrar_sesion':{const s=d.sesiones.find(s=>s.estado==='abierta');if(!s)fail('No hay sesión abierta');Object.assign(s,{estado:x.estado||'cerrada',fecha_cierre:date,minutos:x.minutos,resultado:x.resultado,siguiente:x.siguiente});break;}
 case 'especie':exists(x.necesidad_id);d.especie.push(record({necesidad_id:x.necesidad_id,concepto:x.concepto}));break;
 case 'conciliar':{const p=active();d.conciliacion={estado:'declarada',fecha:date,efectivo_centavos:x.efectivo,banco_centavos:x.banco,esperado_efectivo:p.balances.efectivo,esperado_banco:p.balances.transferencia,movimientos:p.movements,evidencia:x.comprobante||null};break;}
 case 'campana':{
   if(d.igualacion.estado!=='en_preparacion')fail('Ya existe una campaña; conserva su historia');
   d.igualacion={estado:'activa',id:make(),aliado:x.aliado,inicio:x.inicio,cierre:x.cierre,techo_centavos:x.techo,comprometido_centavos:x.compromiso,necesidad_id:x.destino||null,medio:x.medio,evidencia:x.evidencia,condiciones:x.condiciones,fin_efectivo:null};break;}
 case 'estado_campana':if(!['cerrada','suspendida'].includes(x.estado)||d.igualacion.estado!=='activa')fail('Transición de campaña inválida');d.igualacion.estado=x.estado;d.igualacion.fin_efectivo=date;break;
 default:fail('Operación desconocida');
 }
 const next=derive(d);if(x.tipo==='ingreso'&&x.origen==='igualacion'&&next.matching.excess>0)fail('Igualación superior al importe devengado');return d;
}
return {derive,apply,today,stateLabels:states,integer,cents,positive,day};
});
