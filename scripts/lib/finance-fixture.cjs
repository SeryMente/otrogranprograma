const L=require('../../assets/js/cuentas-ledger.js');
const seed=require('../fixtures/cuentas-v4-empty.json');
const fresh=()=>structuredClone(seed);
function fixture(){let d=fresh(),n=0;const op=x=>d=L.apply(d,{fecha:'2026-12-06',...x},()=>`qa-${++n}`);
op({tipo:'inaugurar'});op({tipo:'necesidad',id:'impresora',titulo:'Insumos de impresora para los volantes',clase:'puntual',estado:'prevista',orden:1,costo_centavos:10000});
op({tipo:'inicio_sesion',monto:10000,frente:'QA',objetivo:'QA',reserva:6000,meta:'impresora'});
op({tipo:'gasto',monto:2000,necesidad_id:'alimentacion',concepto:'QA',financiacion:'caja',medio:'efectivo'});return d;}
const envelope=(book,revision=1,request_id='00000000-0000-4000-8000-000000000004',reason='QA')=>({revision,request_id,book,reason,published_at:'2026-12-06T00:00:00Z'});
async function mockPublic(page,book=fresh()){await page.route('**/rest/v1/ogp_finance_revisions?*',r=>r.fulfill({json:[envelope(book)]}));}
module.exports={L,fresh,fixture,envelope,mockPublic};