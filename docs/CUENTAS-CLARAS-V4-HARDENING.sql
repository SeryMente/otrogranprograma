-- Refinement before public cutover: real returns, pending counts, partial reconciliation, campaign cutoff.
begin;
create or replace function private.ogp_finance_validate(b jsonb) returns void language plpgsql set search_path=pg_catalog as $$
declare record_json jsonb; k text; start_date text; updated text; m jsonb; recon_json jsonb; bal_cash bigint; bal_bank bigint; mv bigint;
begin
  if not coalesce(jsonb_typeof(b)='object' and b ?& array['version','moneda','actualizado','responsable','necesidades','ingresos','egresos','reembolsos','asignaciones','reservas_meta','correcciones','cortes','sesiones','especie','periodo_recaudacion','igualacion','conciliacion'] and b-array['version','moneda','actualizado','responsable','necesidades','ingresos','egresos','reembolsos','asignaciones','reservas_meta','correcciones','cortes','sesiones','especie','devoluciones','periodo_recaudacion','igualacion','conciliacion']='{}'::jsonb and b->'version'='4'::jsonb and b->>'moneda'='MXN' and b->>'responsable'='Víctor Hugo Torres Méndez' and private.ogp_finance_field(b->'actualizado','date'),false) then raise exception 'Libro inválido'; end if;
  updated:=b->>'actualizado';
  if updated>(now() at time zone 'America/Mexico_City')::date::text then raise exception 'Fecha futura'; end if;
  if b ? 'devoluciones' and (jsonb_typeof(b->'devoluciones')<>'array' or jsonb_array_length(b->'devoluciones')>5000) then raise exception 'Lista de devoluciones inválida'; end if;
  foreach k in array array['necesidades','ingresos','egresos','reembolsos','asignaciones','reservas_meta','correcciones','cortes','sesiones','especie'] loop
    if not coalesce(jsonb_typeof(b->k)='array',false) then raise exception 'Lista inválida: %',k; end if;
    if jsonb_array_length(b->k)>5000 then raise exception 'Capacidad operativa de libro agotada; requiere archivado controlado'; end if;
  end loop;
for record_json in select value from jsonb_array_elements(b->'necesidades') loop
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['id','titulo','tipo','estado','costo_centavos']::text[] and (record_json-array['id','titulo','tipo','estado','costo_centavos','orden']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: necesidades'; end if;
    if not private.ogp_finance_field(record_json->'id','id') or not private.ogp_finance_field(record_json->'titulo','text100') or not private.ogp_finance_field(record_json->'tipo','enum:recurrente,puntual') or not private.ogp_finance_field(record_json->'estado','enum:activa,prevista,cumplida,cancelada') or not private.ogp_finance_field(record_json->'costo_centavos','?positive') or not private.ogp_finance_field(record_json->'orden','?order') then raise exception 'Campo inválido: necesidades'; end if;
    end loop;
for record_json in select value from jsonb_array_elements(b->'ingresos') loop
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['id','fecha','monto_centavos','origen_tipo','medio','necesidad_id','concepto','comprobante','campana_id']::text[] and (record_json-array['id','fecha','monto_centavos','origen_tipo','medio','necesidad_id','concepto','comprobante','campana_id']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: ingresos'; end if;
    if not private.ogp_finance_field(record_json->'id','id') or not private.ogp_finance_field(record_json->'fecha','date') or not private.ogp_finance_field(record_json->'monto_centavos','positive') or not private.ogp_finance_field(record_json->'origen_tipo','enum:aportacion,propia,igualacion,limosna') or not private.ogp_finance_field(record_json->'medio','enum:efectivo,transferencia') or not private.ogp_finance_field(record_json->'necesidad_id','?id') or not private.ogp_finance_field(record_json->'concepto','text300') or not private.ogp_finance_field(record_json->'comprobante','?link') or not private.ogp_finance_field(record_json->'campana_id','?id') then raise exception 'Campo inválido: ingresos'; end if;
    end loop;
for record_json in select value from jsonb_array_elements(b->'egresos') loop
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['id','fecha','monto_centavos','necesidad_id','concepto','financiacion','medio','comprobante']::text[] and (record_json-array['id','fecha','monto_centavos','necesidad_id','concepto','financiacion','medio','comprobante']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: egresos'; end if;
    if not private.ogp_finance_field(record_json->'id','id') or not private.ogp_finance_field(record_json->'fecha','date') or not private.ogp_finance_field(record_json->'monto_centavos','positive') or not private.ogp_finance_field(record_json->'necesidad_id','id') or not private.ogp_finance_field(record_json->'concepto','text300') or not private.ogp_finance_field(record_json->'financiacion','enum:caja,anticipo_propio') or not private.ogp_finance_field(record_json->'medio','enum:efectivo,transferencia,propio') or not private.ogp_finance_field(record_json->'comprobante','?link') then raise exception 'Campo inválido: egresos'; end if;
    end loop;
for record_json in select value from jsonb_array_elements(b->'reembolsos') loop
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['id','fecha','monto_centavos','egreso_id','medio','concepto','comprobante']::text[] and (record_json-array['id','fecha','monto_centavos','egreso_id','medio','concepto','comprobante']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: reembolsos'; end if;
    if not private.ogp_finance_field(record_json->'id','id') or not private.ogp_finance_field(record_json->'fecha','date') or not private.ogp_finance_field(record_json->'monto_centavos','positive') or not private.ogp_finance_field(record_json->'egreso_id','id') or not private.ogp_finance_field(record_json->'medio','enum:efectivo,transferencia') or not private.ogp_finance_field(record_json->'concepto','text300') or not private.ogp_finance_field(record_json->'comprobante','?link') then raise exception 'Campo inválido: reembolsos'; end if;
    end loop;
for record_json in select value from jsonb_array_elements(b->'asignaciones') loop
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['ingreso_id','egreso_id','monto_centavos']::text[] and (record_json-array['ingreso_id','egreso_id','monto_centavos']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: asignaciones'; end if;
    if not private.ogp_finance_field(record_json->'ingreso_id','id') or not private.ogp_finance_field(record_json->'egreso_id','id') or not private.ogp_finance_field(record_json->'monto_centavos','positive') then raise exception 'Campo inválido: asignaciones'; end if;
    end loop;
for record_json in select value from jsonb_array_elements(b->'reservas_meta') loop
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['ingreso_id','necesidad_id','monto_centavos']::text[] and (record_json-array['ingreso_id','necesidad_id','monto_centavos']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: reservas_meta'; end if;
    if not private.ogp_finance_field(record_json->'ingreso_id','id') or not private.ogp_finance_field(record_json->'necesidad_id','id') or not private.ogp_finance_field(record_json->'monto_centavos','positive') then raise exception 'Campo inválido: reservas_meta'; end if;
    end loop;
for record_json in select value from jsonb_array_elements(b->'correcciones') loop
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['id','fecha','movimiento_id','motivo','accion']::text[] and (record_json-array['id','fecha','movimiento_id','motivo','accion']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: correcciones'; end if;
    if not private.ogp_finance_field(record_json->'id','id') or not private.ogp_finance_field(record_json->'fecha','date') or not private.ogp_finance_field(record_json->'movimiento_id','id') or not private.ogp_finance_field(record_json->'motivo','text400') or not private.ogp_finance_field(record_json->'accion','enum:anular') then raise exception 'Campo inválido: correcciones'; end if;
    end loop;
for record_json in select value from jsonb_array_elements(b->'cortes') loop
  if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['id','fecha','monto_centavos','ingreso_id','sesion_id','estado','motivo','fecha_conteo'] and (record_json-array['id','fecha','monto_centavos','ingreso_id','sesion_id','estado','motivo','fecha_conteo'])='{}'::jsonb,false) then raise exception 'Forma inválida: cortes'; end if;
  if not private.ogp_finance_field(record_json->'id','id') or not private.ogp_finance_field(record_json->'fecha','date') or not private.ogp_finance_field(record_json->'monto_centavos','?cents') or not private.ogp_finance_field(record_json->'ingreso_id','?id') or not private.ogp_finance_field(record_json->'sesion_id','id') or not private.ogp_finance_field(record_json->'estado','enum:contado,pendiente') or not private.ogp_finance_field(record_json->'motivo','?text300') or not private.ogp_finance_field(record_json->'fecha_conteo','?date') then raise exception 'Campo inválido: cortes'; end if;
end loop;
for record_json in select value from jsonb_array_elements(coalesce(b->'devoluciones','[]'::jsonb)) loop
  if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['id','fecha','ingreso_id','monto_centavos','medio','concepto','comprobante'] and (record_json-array['id','fecha','ingreso_id','monto_centavos','medio','concepto','comprobante'])='{}'::jsonb,false) then raise exception 'Forma inválida: devolución'; end if;
  if not private.ogp_finance_field(record_json->'id','id') or not private.ogp_finance_field(record_json->'fecha','date') or not private.ogp_finance_field(record_json->'ingreso_id','id') or not private.ogp_finance_field(record_json->'monto_centavos','positive') or not private.ogp_finance_field(record_json->'medio','enum:efectivo,transferencia') or not private.ogp_finance_field(record_json->'concepto','text300') or not private.ogp_finance_field(record_json->'comprobante','?link') then raise exception 'Campo inválido: devolución'; end if;
end loop;
for record_json in select value from jsonb_array_elements(b->'sesiones') loop
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['id','fecha','frente','objetivo','estado','fecha_cierre','minutos','resultado','siguiente']::text[] and (record_json-array['id','fecha','frente','objetivo','estado','fecha_cierre','minutos','resultado','siguiente']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: sesiones'; end if;
    if not private.ogp_finance_field(record_json->'id','id') or not private.ogp_finance_field(record_json->'fecha','date') or not private.ogp_finance_field(record_json->'frente','text100') or not private.ogp_finance_field(record_json->'objetivo','text350') or not private.ogp_finance_field(record_json->'estado','enum:abierta,cerrada,interrumpida') or not private.ogp_finance_field(record_json->'fecha_cierre','?date') or not private.ogp_finance_field(record_json->'minutos','?minutes') or not private.ogp_finance_field(record_json->'resultado','?text500') or not private.ogp_finance_field(record_json->'siguiente','?text350') then raise exception 'Campo inválido: sesiones'; end if;
    end loop;
for record_json in select value from jsonb_array_elements(b->'especie') loop
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['id','fecha','necesidad_id','concepto']::text[] and (record_json-array['id','fecha','necesidad_id','concepto']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: especie'; end if;
    if not private.ogp_finance_field(record_json->'id','id') or not private.ogp_finance_field(record_json->'fecha','date') or not private.ogp_finance_field(record_json->'necesidad_id','id') or not private.ogp_finance_field(record_json->'concepto','text300') then raise exception 'Campo inválido: especie'; end if;
    end loop;
record_json:=b->'periodo_recaudacion';
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['inicio']::text[] and (record_json-array['inicio']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: periodo_recaudacion'; end if;
    if not private.ogp_finance_field(record_json->'inicio','?date') then raise exception 'Campo inválido: periodo_recaudacion'; end if;
    
record_json:=b->'igualacion';
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['estado','id','aliado','inicio','cierre','techo_centavos','comprometido_centavos','necesidad_id','medio','evidencia','condiciones']::text[] and (record_json-array['estado','id','aliado','inicio','cierre','techo_centavos','comprometido_centavos','necesidad_id','medio','evidencia','condiciones','fin_efectivo']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: igualacion'; end if;
    if not private.ogp_finance_field(record_json->'estado','enum:en_preparacion,activa,cerrada,suspendida') or not private.ogp_finance_field(record_json->'id','?id') or not private.ogp_finance_field(record_json->'aliado','?text120') or not private.ogp_finance_field(record_json->'inicio','?date') or not private.ogp_finance_field(record_json->'cierre','?date') or not private.ogp_finance_field(record_json->'techo_centavos','?positive') or not private.ogp_finance_field(record_json->'comprometido_centavos','?positive') or not private.ogp_finance_field(record_json->'necesidad_id','?id') or not private.ogp_finance_field(record_json->'medio','?enum:todos,efectivo,transferencia') or not private.ogp_finance_field(record_json->'evidencia','?link') or not private.ogp_finance_field(record_json->'condiciones','?text500') or not private.ogp_finance_field(record_json->'fin_efectivo','?date') then raise exception 'Campo inválido: igualacion'; end if;
    
record_json:=b->'conciliacion';
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['estado','fecha','efectivo_centavos','banco_centavos','esperado_efectivo','esperado_banco','movimientos','evidencia']::text[] and (record_json-array['estado','fecha','efectivo_centavos','banco_centavos','esperado_efectivo','esperado_banco','movimientos','evidencia']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: conciliacion'; end if;
    if not private.ogp_finance_field(record_json->'estado','enum:pendiente,declarada') or not private.ogp_finance_field(record_json->'fecha','?date') or not private.ogp_finance_field(record_json->'efectivo_centavos','?cents') or not private.ogp_finance_field(record_json->'banco_centavos','?cents') or not private.ogp_finance_field(record_json->'esperado_efectivo','?cents') or not private.ogp_finance_field(record_json->'esperado_banco','?cents') or not private.ogp_finance_field(record_json->'movimientos','?count') or not private.ogp_finance_field(record_json->'evidencia','?link') then raise exception 'Campo inválido: conciliacion'; end if;
    
  start_date:=b->'periodo_recaudacion'->>'inicio';
  if start_date>updated then raise exception 'Inicio posterior a corte'; end if;
  if exists(select 1 from jsonb_array_elements(b->'necesidades') x group by x->>'id' having count(*)>1) or exists(select 1 from jsonb_array_elements(b->'necesidades') x where x->>'tipo'='puntual' and x->>'orden' is not null group by x->>'orden' having count(*)>1) or exists(select 1 from jsonb_array_elements(b->'necesidades') x where (x->>'tipo'='recurrente' and x->>'orden' is not null) or (x->>'tipo'='puntual' and not x ? 'orden')) then raise exception 'Necesidad o secuencia inválida'; end if;
  if exists(select 1 from jsonb_array_elements((b->'ingresos')||(b->'egresos')||(b->'reembolsos')||coalesce(b->'devoluciones','[]'::jsonb)||(b->'correcciones')||(b->'cortes')||(b->'sesiones')||(b->'especie')) x group by x->>'id' having count(*)>1) then raise exception 'ID duplicado'; end if;
  if exists(select 1 from jsonb_array_elements((b->'ingresos')||(b->'egresos')||(b->'reembolsos')||coalesce(b->'devoluciones','[]'::jsonb)||(b->'correcciones')||(b->'cortes')||(b->'sesiones')||(b->'especie')) x where start_date is null or x->>'fecha'<start_date or x->>'fecha'>updated) then raise exception 'Movimiento fuera del periodo'; end if;
  if exists(select 1 from jsonb_array_elements(b->'ingresos') i where ((i->>'origen_tipo'='limosna' and i->>'medio'<>'efectivo') or (i->>'origen_tipo'<>'igualacion' and i->>'campana_id' is not null) or (i->>'necesidad_id' is not null and not exists(select 1 from jsonb_array_elements(b->'necesidades') n where n->>'id'=i->>'necesidad_id')))) then raise exception 'Origen o destino inválido'; end if;
  if exists(select 1 from jsonb_array_elements(b->'egresos') e where not exists(select 1 from jsonb_array_elements(b->'necesidades') n where n->>'id'=e->>'necesidad_id') or not ((e->>'financiacion'='caja' and e->>'medio' in ('efectivo','transferencia')) or (e->>'financiacion'='anticipo_propio' and e->>'medio'='propio'))) then raise exception 'Gasto fuera del proyecto o financiación inválida'; end if;
  if exists(select 1 from jsonb_array_elements(b->'reembolsos') r where not exists(select 1 from jsonb_array_elements(b->'egresos') e where e->>'id'=r->>'egreso_id' and e->>'financiacion'='anticipo_propio' and e->>'fecha'<=r->>'fecha')) then raise exception 'Reembolso sin anticipo válido'; end if;
  if exists(select 1 from jsonb_array_elements(b->'correcciones') c group by c->>'movimiento_id' having count(*)>1) or exists(select 1 from jsonb_array_elements(b->'correcciones') c where not exists(select 1 from jsonb_array_elements((b->'ingresos')||(b->'egresos')||(b->'reembolsos')||coalesce(b->'devoluciones','[]'::jsonb)) x where x->>'id'=c->>'movimiento_id' and x->>'fecha'<=c->>'fecha')) then raise exception 'Corrección inválida'; end if;
  if exists(select 1 from jsonb_array_elements(coalesce(b->'devoluciones','[]'::jsonb)) r where not exists(select 1 from jsonb_array_elements(b->'ingresos') i where i->>'id'=r->>'ingreso_id' and i->>'origen_tipo'<>'propia' and i->>'medio'=r->>'medio' and i->>'fecha'<=r->>'fecha')) then raise exception 'Devolución sin aportación externa compatible'; end if;
  -- Live rows exclude annulled movements; explicit allocations cover every cash outflow.
  if exists(
    with voided as(select x->>'movimiento_id' id from jsonb_array_elements(b->'correcciones') x),
    i as(select * from jsonb_to_recordset(b->'ingresos') as z(id text,fecha text,monto_centavos bigint,origen_tipo text,medio text,necesidad_id text,campana_id text) where id not in(select id from voided)),
    e as(select * from jsonb_to_recordset(b->'egresos') as z(id text,fecha text,monto_centavos bigint,necesidad_id text,financiacion text,medio text) where id not in(select id from voided)),
    r as(select * from jsonb_to_recordset(b->'reembolsos') as z(id text,fecha text,monto_centavos bigint,egreso_id text,medio text) where id not in(select id from voided)),
    dr as(select * from jsonb_to_recordset(coalesce(b->'devoluciones','[]'::jsonb)) as z(id text,ingreso_id text,monto_centavos bigint,medio text) where id not in(select id from voided)),
    n as(select * from jsonb_to_recordset(b->'necesidades') as z(id text,tipo text,estado text,orden integer)),
    o as(select id,fecha,monto_centavos,necesidad_id,medio from e where financiacion='caja' union all select r.id,r.fecha,r.monto_centavos,e.necesidad_id,r.medio from r join e on e.id=r.egreso_id),
    a as(select * from jsonb_to_recordset(b->'asignaciones') as z(ingreso_id text,egreso_id text,monto_centavos bigint)),
    v as(select * from jsonb_to_recordset(b->'reservas_meta') as z(ingreso_id text,necesidad_id text,monto_centavos bigint)),
    used as(select ingreso_id,sum(monto_centavos) s from (select ingreso_id,monto_centavos from a union all select ingreso_id,monto_centavos from v union all select ingreso_id,monto_centavos from dr) u group by ingreso_id)
    select 1 where
      exists(select 1 from r left join e on e.id=r.egreso_id where e.id is null) or exists(select 1 from dr left join i on i.id=dr.ingreso_id where i.id is null)
      or exists(select 1 from r join e on e.id=r.egreso_id group by e.id,e.monto_centavos having sum(r.monto_centavos)>e.monto_centavos)
      or exists(select 1 from a group by ingreso_id,egreso_id having count(*)>1)
      or exists(select 1 from v group by ingreso_id,necesidad_id having count(*)>1)
      or exists(select 1 from a left join i on i.id=a.ingreso_id left join o on o.id=a.egreso_id where i.id is null or o.id is null or i.medio<>o.medio or i.fecha>o.fecha or (i.necesidad_id is not null and i.necesidad_id<>o.necesidad_id))
      or exists(select 1 from o left join a on a.egreso_id=o.id group by o.id,o.monto_centavos having coalesce(sum(a.monto_centavos),0)<>o.monto_centavos)
      or exists(select 1 from v left join i on i.id=v.ingreso_id left join n on n.id=v.necesidad_id where i.id is null or n.id is null or n.tipo<>'puntual' or n.estado not in ('activa','prevista') or n.orden is null or (i.necesidad_id is not null and i.necesidad_id<>n.id))
      or exists(select 1 from used join i on i.id=used.ingreso_id where used.s>i.monto_centavos)
  ) then raise exception 'Asignación, caja, reserva o reembolso incompatible'; end if;
  if exists(select 1 from jsonb_array_elements(b->'sesiones') s where (s->>'estado'='abierta' and (s->>'fecha_cierre' is not null or s->>'minutos' is not null or s->>'resultado' is not null or s->>'siguiente' is not null)) or (s->>'estado' in ('cerrada','interrumpida') and (s->>'fecha_cierre' is null or s->>'fecha_cierre'<s->>'fecha' or s->>'fecha_cierre'>updated or s->>'resultado' is null or s->>'siguiente' is null))) or (select count(*) from jsonb_array_elements(b->'sesiones') s where s->>'estado'='abierta')>1 or exists(select 1 from jsonb_array_elements(b->'sesiones') s where s->>'fecha'=s->>'fecha_cierre' group by s->>'fecha' having sum((s->>'minutos')::bigint)>1440) then raise exception 'Sesión inválida'; end if;
  if exists(select 1 from jsonb_array_elements(b->'cortes') c group by c->>'sesion_id' having count(*)>1) or exists(select 1 from jsonb_array_elements(b->'cortes') c where c->>'ingreso_id' is not null group by c->>'ingreso_id' having count(*)>1) or exists(
    select 1 from jsonb_array_elements(b->'cortes') c where not exists(select 1 from jsonb_array_elements(b->'sesiones') s where s->>'id'=c->>'sesion_id' and s->>'fecha'=c->>'fecha')
    or (c->>'estado'='pendiente' and (c->>'monto_centavos' is not null or c->>'ingreso_id' is not null or c->>'fecha_conteo' is not null or c->>'motivo' is null))
    or (c->>'estado'='contado' and (c->>'monto_centavos' is null or c->>'fecha_conteo' is null or c->>'fecha_conteo'<c->>'fecha' or c->>'fecha_conteo'>updated
      or ((c->>'monto_centavos')::bigint=0 and c->>'ingreso_id' is not null)
      or ((c->>'monto_centavos')::bigint>0 and not exists(select 1 from jsonb_array_elements(b->'ingresos') i where i->>'id'=c->>'ingreso_id' and i->>'fecha'=c->>'fecha_conteo' and i->>'monto_centavos'=c->>'monto_centavos' and i->>'origen_tipo'='aportacion' and i->>'medio'='efectivo'))))
  ) or exists(select 1 from jsonb_array_elements(b->'sesiones') s where not exists(select 1 from jsonb_array_elements(b->'cortes') c where c->>'sesion_id'=s->>'id')) then raise exception 'Corte sin sesión o ingreso único'; end if;
  if exists(select 1 from jsonb_array_elements(b->'especie') x where not exists(select 1 from jsonb_array_elements(b->'necesidades') n where n->>'id'=x->>'necesidad_id')) then raise exception 'Especie sin necesidad'; end if;
  m:=b->'igualacion';
  if m->>'estado'='en_preparacion' then
    if exists(select 1 from jsonb_each(m) x where key<>'estado' and value<>'null'::jsonb) or exists(select 1 from jsonb_array_elements(b->'ingresos') i where i->>'origen_tipo'='igualacion' and not exists(select 1 from jsonb_array_elements(b->'correcciones') c where c->>'movimiento_id'=i->>'id')) then raise exception 'Campaña no activa'; end if;
  else
    if m->>'id' is null or m->>'aliado' is null or m->>'inicio' is null or m->>'cierre' is null or start_date is null or m->>'inicio'<start_date or m->>'cierre'<m->>'inicio' or m->>'techo_centavos' is null or m->>'comprometido_centavos' is null or (m->>'comprometido_centavos')::bigint>(m->>'techo_centavos')::bigint or m->>'medio' is null or m->>'evidencia' is null or m->>'condiciones' is null or (m->>'necesidad_id' is not null and not exists(select 1 from jsonb_array_elements(b->'necesidades') n where n->>'id'=m->>'necesidad_id')) then raise exception 'Compromiso de igualación incompleto'; end if;
    if (m->>'estado'='activa' and m->>'fin_efectivo' is not null) or (m->>'estado'<>'activa' and (m->>'fin_efectivo' is null or m->>'fin_efectivo'>updated)) then raise exception 'Cierre de campaña inválido'; end if;
    if exists(
      with i as(select * from jsonb_to_recordset(b->'ingresos') z(id text,fecha text,monto_centavos bigint,origen_tipo text,medio text,necesidad_id text,campana_id text) where id not in(select x->>'movimiento_id' from jsonb_array_elements(b->'correcciones') x)),
      dr as(select ingreso_id,sum(monto_centavos) total from jsonb_to_recordset(coalesce(b->'devoluciones','[]'::jsonb)) z(id text,ingreso_id text,monto_centavos bigint) where id not in(select x->>'movimiento_id' from jsonb_array_elements(b->'correcciones') x) group by ingreso_id)
      select 1 where exists(select 1 from i where origen_tipo='igualacion' and (campana_id is distinct from m->>'id' or fecha<m->>'inicio' or necesidad_id is distinct from m->>'necesidad_id')) or (select coalesce(sum(i.monto_centavos-coalesce(dr.total,0)),0) from i left join dr on dr.ingreso_id=i.id where i.origen_tipo='igualacion')>(m->>'comprometido_centavos')::bigint
    ) then raise exception 'Igualación superior al compromiso o incompatible'; end if;
  end if;
  with voided as(select x->>'movimiento_id' id from jsonb_array_elements(b->'correcciones') x),
  i as(select * from jsonb_to_recordset(b->'ingresos') z(id text,monto_centavos bigint,medio text) where id not in(select id from voided)),
  o as(select * from jsonb_to_recordset((b->'egresos')||(b->'reembolsos')||coalesce(b->'devoluciones','[]'::jsonb)) z(id text,monto_centavos bigint,medio text) where id not in(select id from voided))
  select (select coalesce(sum(monto_centavos),0) from i where medio='efectivo')-(select coalesce(sum(monto_centavos),0) from o where medio='efectivo'),(select coalesce(sum(monto_centavos),0) from i where medio='transferencia')-(select coalesce(sum(monto_centavos),0) from o where medio='transferencia') into bal_cash,bal_bank;
  if bal_cash<0 or bal_bank<0 then raise exception 'Caja negativa'; end if;
  recon_json:=b->'conciliacion';mv:=jsonb_array_length((b->'ingresos')||(b->'egresos')||(b->'reembolsos')||coalesce(b->'devoluciones','[]'::jsonb)||(b->'correcciones'));
  if recon_json->>'estado'='pendiente' then
    if exists(select 1 from jsonb_each(recon_json) x where key<>'estado' and value<>'null'::jsonb) then raise exception 'Conciliación pendiente con cifras'; end if;
  elsif recon_json->>'fecha' is null or start_date is null or recon_json->>'fecha'<start_date or recon_json->>'fecha'>updated or (recon_json->>'efectivo_centavos' is null and recon_json->>'banco_centavos' is null) or recon_json->>'esperado_efectivo' is null or recon_json->>'esperado_banco' is null or recon_json->>'movimientos' is null or (recon_json->>'movimientos')::bigint>mv or ((recon_json->>'movimientos')::bigint=mv and ((recon_json->>'esperado_efectivo')::bigint<>bal_cash or (recon_json->>'esperado_banco')::bigint<>bal_bank)) then raise exception 'Conciliación inválida'; end if;
end $$;
create or replace function private.ogp_finance_guard() returns trigger language plpgsql set search_path=pg_catalog as $$
declare previous public.ogp_finance_revisions%rowtype; k text; s jsonb; n jsonb; latest jsonb;
begin
  perform pg_advisory_xact_lock(2026120604);
  select * into previous from public.ogp_finance_revisions order by revision desc limit 1;
  if new.revision<>coalesce(previous.revision,0)+1 then raise exception 'Conflicto de revisión; actualiza el libro'; end if;
  perform private.ogp_finance_validate(new.book);
  if previous.revision is not null then
    latest:=previous.book;
    if new.book->>'actualizado'<latest->>'actualizado' or (latest->'periodo_recaudacion'->>'inicio' is not null and new.book->'periodo_recaudacion' is distinct from latest->'periodo_recaudacion') then raise exception 'No retroceder periodo ni fecha'; end if;
    foreach k in array array['ingresos','egresos','reembolsos','correcciones','especie'] loop
      if not ((new.book->k) @> (latest->k)) then raise exception 'Historia financiera inmutable: %',k; end if;
    end loop;
    if not (coalesce(new.book->'devoluciones','[]'::jsonb) @> coalesce(latest->'devoluciones','[]'::jsonb)) then raise exception 'Devoluciones históricas no editables'; end if;
    for s in select value from jsonb_array_elements(latest->'cortes') loop
      if not exists(select 1 from jsonb_array_elements(new.book->'cortes') x where x->>'id'=s->>'id' and x->>'fecha'=s->>'fecha' and x->>'sesion_id'=s->>'sesion_id' and (x=s or (s->>'estado'='pendiente' and x->>'estado'='contado' and x->>'motivo' is not distinct from s->>'motivo'))) then raise exception 'Corte histórico no editable salvo regularización'; end if;
    end loop;
    if exists(select 1 from jsonb_array_elements(new.book->'egresos') e where not (latest->'egresos' @> jsonb_build_array(e)) and exists(select 1 from jsonb_array_elements(new.book->'necesidades') n where n->>'id'=e->>'necesidad_id' and n->>'estado'='cancelada')) then raise exception 'Gasto nuevo para necesidad cancelada'; end if;
    for n in select value from jsonb_array_elements(latest->'necesidades') loop
      if not exists(select 1 from jsonb_array_elements(new.book->'necesidades') x where x->>'id'=n->>'id' and x->>'tipo'=n->>'tipo') then raise exception 'Necesidad histórica no eliminable'; end if;
    end loop;
    for s in select value from jsonb_array_elements(latest->'sesiones') loop
      if not exists(select 1 from jsonb_array_elements(new.book->'sesiones') x where x->>'id'=s->>'id' and x->>'fecha'=s->>'fecha' and x->>'frente'=s->>'frente' and x->>'objetivo'=s->>'objetivo' and (s->>'estado'='abierta' or x=s)) then raise exception 'Sesión histórica no editable'; end if;
    end loop;
    for s in select value from jsonb_array_elements(latest->'asignaciones') loop
      if not (new.book->'asignaciones' @> jsonb_build_array(s)) and not exists(select 1 from jsonb_array_elements(new.book->'correcciones') x where x->>'movimiento_id' in (s->>'egreso_id',s->>'ingreso_id')) then raise exception 'No modificar financiación histórica sin corrección'; end if;
    end loop;
    if latest->'igualacion'->>'estado'<>'en_preparacion' and (((new.book->'igualacion')-array['estado','fin_efectivo']) is distinct from ((latest->'igualacion')-array['estado','fin_efectivo']) or (latest->'igualacion'->>'estado'<>'activa' and (new.book->'igualacion'->>'estado'<>latest->'igualacion'->>'estado' or new.book->'igualacion'->>'fin_efectivo' is distinct from latest->'igualacion'->>'fin_efectivo')) or new.book->'igualacion'->>'estado'='en_preparacion') then raise exception 'Condiciones de campaña inmutables'; end if;
    if new.book->'conciliacion' is distinct from latest->'conciliacion' and (new.book->'conciliacion'->>'estado'<>'declarada' or (new.book->'conciliacion'->>'movimientos')::bigint<>jsonb_array_length((new.book->'ingresos')||(new.book->'egresos')||(new.book->'reembolsos')||coalesce(new.book->'devoluciones','[]'::jsonb)||(new.book->'correcciones'))) then raise exception 'Nuevo corte debe corresponder al libro vigente'; end if;
  end if;
  if exists(select 1 from jsonb_array_elements(new.book->'ingresos') x where x->>'origen_tipo'='igualacion' and not coalesce((latest->'ingresos') @> jsonb_build_array(x),false)) and exists(
    with m as(select new.book->'igualacion' x),
    i as(select * from jsonb_to_recordset(new.book->'ingresos') z(id text,fecha text,monto_centavos bigint,origen_tipo text,medio text,necesidad_id text) where id not in(select y->>'movimiento_id' from jsonb_array_elements(new.book->'correcciones') y)),
    dr as(select ingreso_id,sum(monto_centavos) total from jsonb_to_recordset(coalesce(new.book->'devoluciones','[]'::jsonb)) z(id text,ingreso_id text,monto_centavos bigint) where id not in(select y->>'movimiento_id' from jsonb_array_elements(new.book->'correcciones') y) group by ingreso_id),
    net as(select i.*,i.monto_centavos-coalesce(dr.total,0) amount from i left join dr on dr.ingreso_id=i.id)
    select 1 from m where (select coalesce(sum(amount),0) from net where origen_tipo='igualacion')>least((m.x->>'comprometido_centavos')::bigint,(select coalesce(sum(amount),0) from net where origen_tipo='aportacion' and fecha between m.x->>'inicio' and least(m.x->>'cierre',coalesce(m.x->>'fin_efectivo',m.x->>'cierre')) and (m.x->>'medio'='todos' or medio=m.x->>'medio') and (m.x->>'necesidad_id' is null or necesidad_id=m.x->>'necesidad_id')))
  ) then raise exception 'Nuevo ingreso del aliado supera el importe devengado'; end if;
  return new;
end $$;

commit;
