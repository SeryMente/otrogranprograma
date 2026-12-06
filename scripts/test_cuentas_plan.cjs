const {test}=require('node:test');
const assert=require('node:assert/strict');
const {derive}=require('../assets/js/cuentas-plan.js');
const empty=require('./fixtures/cuentas-plan-empty.json');
test('current public ledger satisfies the planning contract',()=>{assert.doesNotThrow(()=>derive(require('../libro-publico.json')));});
const seed=()=>structuredClone(empty);
function fixture(){
  const d=seed();d.periodo_recaudacion.inicio='2026-12-06';d.actualizado='2026-12-06';
  const printer=d.necesidades.find(n=>n.id==='impresora');printer.orden=2;printer.costo_centavos=10000;
  d.necesidades.push({id:'objetivo-qa',titulo:'Meta QA',tipo:'puntual',estado:'prevista',orden:1,costo_centavos:5000});
  d.ingresos=[{id:'i-qa',fecha:'2026-12-06',origen_tipo:'limosna',medio:'efectivo',monto_centavos:8000}];
  d.egresos=[{id:'e-qa',fecha:'2026-12-06',necesidad_id:'alimentacion',monto_centavos:2000}];
  d.asignaciones=[{ingreso_id:'i-qa',egreso_id:'e-qa',monto_centavos:2000}];
  d.reservas_meta=[{ingreso_id:'i-qa',necesidad_id:'objetivo-qa',monto_centavos:5000}];
  return d;
}
test('initial ledger has no invented active target or amounts',()=>{const x=derive(seed());assert.equal(x.current,null);assert.equal(x.alms,0);assert.equal(x.inicio,null);assert.deepEqual(x.recurring.map(r=>r.id),['cibercafe','alimentacion']);});
test('cash partition and goal progress use explicit assignments',()=>{const x=derive(fixture());assert.equal(x.current.id,'objetivo-qa');assert.equal(x.current.accumulated,5000);assert.equal(x.current.missing,0);assert.equal(x.alms,8000);assert.equal(x.recurringSpentAlms,2000);assert.equal(x.almsReserved,5000);assert.equal(x.unallocatedAlms,1000);assert.equal(x.goalSpentAlms,0);});
test('reservation converted to paid amount without double counting',()=>{const d=fixture();d.egresos.push({id:'e-meta',fecha:'2026-12-06',necesidad_id:'objetivo-qa',monto_centavos:5000});d.asignaciones.push({ingreso_id:'i-qa',egreso_id:'e-meta',monto_centavos:5000});d.reservas_meta=[];const x=derive(d);assert.equal(x.current.accumulated,5000);assert.equal(x.current.reserve,0);assert.equal(x.current.paidAlms,5000);assert.equal(x.unallocatedAlms,1000);d.necesidades.find(n=>n.id==='objetivo-qa').estado='cumplida';assert.equal(derive(d).current.id,'impresora');});
test('overassignment and global reserve overflow are rejected',()=>{let d=fixture();d.reservas_meta[0].monto_centavos=7000;assert.throws(()=>derive(d),/sobreasignado/);d=fixture();d.egresos.push({id:'other',monto_centavos:2500});assert.throws(()=>derive(d),/saldo/);});
test('unassigned receipts do not inflate target or infer source',()=>{const d=fixture();d.asignaciones=[];d.reservas_meta=[];const x=derive(d);assert.equal(x.current.accumulated,0);assert.equal(x.recurringSpentAlms,0);assert.equal(x.unallocatedAlms,8000);});
test('unknown price, missing sequence and invalid sequence',()=>{const d=fixture();d.necesidades.find(n=>n.id==='objetivo-qa').costo_centavos=null;assert.equal(derive(d).current.missing,null);d.necesidades.find(n=>n.id==='impresora').orden=1;assert.throws(()=>derive(d),/Secuencia/);});
test('alms without declared period are rejected',()=>{const d=fixture();d.periodo_recaudacion.inicio=null;assert.throws(()=>derive(d),/periodo/);});

test('new cash contributions are included, legacy classification remains distinguishable, transfers are not cash',()=>{
  const d=fixture();d.ingresos.push({id:'new-cash',fecha:'2026-12-06',origen_tipo:'aportacion',medio:'efectivo',monto_centavos:1200},{id:'new-bank',fecha:'2026-12-06',origen_tipo:'aportacion',medio:'transferencia',monto_centavos:3000});
  const before=JSON.stringify(d);const x=derive(d);assert.equal(x.alms,9200);assert.equal(x.legacyCash,8000);assert.equal(x.newCash,1200);assert.equal(x.unallocatedAlms,2200);assert.equal(JSON.stringify(d),before);
});
test('new contributions require valid medium and declared period',()=>{
  const d=fixture();d.ingresos[0].origen_tipo='aportacion';d.ingresos[0].medio='otro';
  assert.throws(()=>derive(d),/Aportación sin medio/);d.ingresos[0].medio='efectivo';d.periodo_recaudacion.inicio=null;
  assert.throws(()=>derive(d),/periodo/);
});
