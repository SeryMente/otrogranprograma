/* Cuentas Claras v3: derivaciones del único libro público. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.OGPFinancePlan=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const integer=n=>Number.isSafeInteger(n)&&n>=0;
  const fail=m=>{throw Error(m);};
  const safe=(a,b)=>{const n=a+b;if(!integer(n))fail('Total fuera de rango');return n;};
  const total=a=>a.reduce(safe,0);
  const sumRows=a=>total(a.map(r=>r.monto_centavos));
  const add=(m,k,n)=>m.set(k,safe(m.get(k)||0,n));
  const stateLabels={activa:'Activa',prevista:'Prevista',cumplida:'Cumplida',cancelada:'Cancelada'};
  function derive(d){
    if(!d||d.version!==3||!Array.isArray(d.ingresos)||!Array.isArray(d.egresos)||!Array.isArray(d.necesidades)||!Array.isArray(d.asignaciones)||!Array.isArray(d.reservas_meta))fail('Esquema de planificación inválido');
    if(!d.periodo_recaudacion||!(d.periodo_recaudacion.inicio===null||(/^\d{4}-\d{2}-\d{2}$/.test(d.periodo_recaudacion.inicio)&&new Date(d.periodo_recaudacion.inicio+'T00:00:00Z').toISOString().slice(0,10)===d.periodo_recaudacion.inicio)))fail('Inicio de recaudación inválido');
    const inicio=d.periodo_recaudacion.inicio;
    if(inicio&&inicio>d.actualizado)fail('Inicio posterior a la actualización');
    const need=new Map(),orders=new Set();
    for(const n of d.necesidades){
      if(!n||typeof n.id!=='string'||!n.id.trim()||need.has(n.id)||typeof n.titulo!=='string'||!n.titulo.trim()||!['recurrente','puntual'].includes(n.tipo)||!Object.hasOwn(stateLabels,n.estado)||!(n.costo_centavos===null||integer(n.costo_centavos)&&n.costo_centavos>0))fail('Necesidad inválida');
      if(n.tipo==='puntual'&&n.orden!==null){
        if(!integer(n.orden)||n.orden===0||orders.has(n.orden))fail('Secuencia inválida');
        orders.add(n.orden);
      }
      need.set(n.id,n);
    }
    const inc=new Map(),exp=new Map(),ids=new Set();
    for(const [list,m] of [[d.ingresos,inc],[d.egresos,exp]])for(const r of list){
      if(!r||typeof r.id!=='string'||!r.id.trim()||ids.has(r.id)||!integer(r.monto_centavos)||!r.monto_centavos)fail('Movimiento inválido');
      ids.add(r.id);m.set(r.id,r);
    }
    const isLegacyCash=r=>r.origen_tipo==='limosna'&&r.medio==='efectivo';
    const isNewCash=r=>r.origen_tipo==='aportacion'&&r.medio==='efectivo';
    const isAlms=r=>isLegacyCash(r)||isNewCash(r);
    for(const i of d.ingresos){
      if(i.origen_tipo==='limosna'&&(!isLegacyCash(i)||!inicio||i.fecha<inicio))fail('Ayuda en efectivo sin medio o periodo válido');
      if(i.origen_tipo==='aportacion'&&(!['efectivo','transferencia'].includes(i.medio)||!inicio||i.fecha<inicio))fail('Aportación sin medio o periodo válido');
    }
    const used=new Map(),byExpense=new Map(),spentAlms=new Map(),reserved=new Map(),reservedAlms=new Map(),pairs=new Set();
    let otherAlms=0,goalSpentAlms=0,recurringSpentAlms=0;
    for(const a of d.asignaciones){
      if(!inc.has(a.ingreso_id)||!exp.has(a.egreso_id)||!integer(a.monto_centavos)||!a.monto_centavos)fail('Asignación inválida');
      add(used,a.ingreso_id,a.monto_centavos);add(byExpense,a.egreso_id,a.monto_centavos);
      if(!isAlms(inc.get(a.ingreso_id)))continue;
      const n=need.get(exp.get(a.egreso_id).necesidad_id);
      if(n)add(spentAlms,n.id,a.monto_centavos);
      if(n?.tipo==='recurrente')recurringSpentAlms=safe(recurringSpentAlms,a.monto_centavos);
      else if(n?.tipo==='puntual')goalSpentAlms=safe(goalSpentAlms,a.monto_centavos);
      else otherAlms=safe(otherAlms,a.monto_centavos);
    }
    for(const [id,v] of byExpense)if(v>exp.get(id).monto_centavos)fail('Gasto sobreasignado');
    for(const a of d.reservas_meta){
      const n=need.get(a.necesidad_id),i=inc.get(a.ingreso_id);
      const key=JSON.stringify([a.ingreso_id,a.necesidad_id]);
      if(!n||n.tipo!=='puntual'||!['prevista','activa'].includes(n.estado)||n.orden===null||!i||pairs.has(key)||!integer(a.monto_centavos)||!a.monto_centavos)fail('Reserva inválida');
      pairs.add(key);add(used,a.ingreso_id,a.monto_centavos);add(reserved,n.id,a.monto_centavos);
      if(isAlms(i))add(reservedAlms,n.id,a.monto_centavos);
    }
    for(const [id,v] of used)if(v>inc.get(id).monto_centavos)fail('Ingreso sobreasignado entre gasto y reserva');
    const receipt=sumRows(d.ingresos),expense=sumRows(d.egresos),totalReserve=total([...reserved.values()]);
    if(totalReserve>Math.max(0,receipt-expense))fail('Reservas superiores al saldo registrado');
    const punctual=d.necesidades.filter(n=>n.tipo==='puntual');
    const queue=punctual.filter(n=>n.orden!==null).sort((a,b)=>a.orden-b.orden);
    const current=queue.find(n=>['prevista','activa'].includes(n.estado))||null;
    const describe=n=>{
      const paid=sumRows(d.egresos.filter(r=>r.necesidad_id===n.id));
      const reserve=reserved.get(n.id)||0;
      const accumulated=safe(paid,reserve);
      return {...n,paid,reserve,accumulated,paidAlms:spentAlms.get(n.id)||0,reserveAlms:reservedAlms.get(n.id)||0,
        missing:n.costo_centavos===null?null:Math.max(0,n.costo_centavos-accumulated)};
    };
    const alms=sumRows(d.ingresos.filter(isAlms)),almsReserved=total([...reservedAlms.values()]);
    const almsAssigned=total([recurringSpentAlms,goalSpentAlms,otherAlms,almsReserved]);
    if(almsAssigned>alms)fail('Limosnas sobreasignadas');
    return {inicio,current:current?describe(current):null,recurring:d.necesidades.filter(n=>n.tipo==='recurrente'&&n.estado==='activa').map(describe),
      queue:queue.map(describe),unsequenced:punctual.filter(n=>n.orden===null).map(describe),
      plannedRecurring:d.necesidades.filter(n=>n.tipo==='recurrente'&&n.estado!=='activa').map(describe),
      alms,legacyCash:sumRows(d.ingresos.filter(isLegacyCash)),newCash:sumRows(d.ingresos.filter(isNewCash)),recurringSpentAlms,goalSpentAlms,almsReserved,otherAlms,unallocatedAlms:alms-almsAssigned};
  }
  return {derive,stateLabels};
});
