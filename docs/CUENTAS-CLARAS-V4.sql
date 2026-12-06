-- Cuentas Claras v4. One published ledger, append-only revisions. No private payload.
begin;
create table public.ogp_finance_revisions (
  revision bigint primary key check(revision between 1 and 2147483647),
  request_id uuid not null unique,
  book jsonb not null check(octet_length(book::text)<=1048576),
  reason text not null check(char_length(reason) between 1 and 400 and btrim(reason)=reason),
  published_at timestamptz not null default now()
);
alter table public.ogp_finance_revisions enable row level security;
revoke all on public.ogp_finance_revisions from public,anon,authenticated;
grant select on public.ogp_finance_revisions to anon,authenticated;
grant insert(revision,request_id,book,reason) on public.ogp_finance_revisions to authenticated;
create policy ogp_finance_public_read on public.ogp_finance_revisions for select to anon,authenticated using(true);
create policy ogp_finance_admin_publish on public.ogp_finance_revisions for insert to authenticated with check ((select private.is_admin()));
create function private.ogp_finance_field(v jsonb,t text) returns boolean language plpgsql immutable set search_path=pg_catalog as $$
declare s text; typ text:=t; n numeric;
begin
  if left(typ,1)='?' then
    if v is null or v='null'::jsonb then return true; end if; typ:=substr(typ,2);
  elsif v is null or v='null'::jsonb then return false;
  end if;
  s:=v#>>'{}';
  if typ in ('positive','cents','order','minutes','count') then
    if jsonb_typeof(v)<>'number' or s !~ '^[0-9]+$' then return false; end if;
    n:=s::numeric;
    return case typ when 'positive' then n between 1 and 100000000000 when 'cents' then n between 0 and 100000000000 when 'order' then n between 1 and 5000 when 'minutes' then n between 0 and 1440 else n between 0 and 20000 end;
  end if;
  if jsonb_typeof(v)<>'string' then return false; end if;
  if typ='id' then return s ~ '^[A-Za-z0-9_-]{1,80}$'; end if;
  if typ='date' then
    if s !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
    begin return to_char(s::date,'YYYY-MM-DD')=s; exception when others then return false; end;
  end if;
  if typ='link' then return char_length(s)<=400 and s ~ '^https://[A-Za-z0-9.-]+(/[^?#[:space:]]*)?$'; end if;
  if left(typ,4)='text' then return char_length(s) between 1 and substr(typ,5)::integer and btrim(s)=s; end if;
  if left(typ,5)='enum:' then return s=any(string_to_array(substr(typ,6),',')); end if;
  return false;
end $$;
create function private.ogp_finance_validate(b jsonb) returns void language plpgsql set search_path=pg_catalog as $$
declare record_json jsonb; k text; start_date text; updated text; m jsonb; recon_json jsonb; bal_cash bigint; bal_bank bigint; mv bigint;
begin
  if not coalesce(jsonb_typeof(b)='object' and b ?& array['version','moneda','actualizado','responsable','necesidades','ingresos','egresos','reembolsos','asignaciones','reservas_meta','correcciones','cortes','sesiones','especie','periodo_recaudacion','igualacion','conciliacion'] and b-array['version','moneda','actualizado','responsable','necesidades','ingresos','egresos','reembolsos','asignaciones','reservas_meta','correcciones','cortes','sesiones','especie','periodo_recaudacion','igualacion','conciliacion']='{}'::jsonb and b->'version'='4'::jsonb and b->>'moneda'='MXN' and b->>'responsable'='Víctor Hugo Torres Méndez' and private.ogp_finance_field(b->'actualizado','date'),false) then raise exception 'Libro inválido'; end if;
  updated:=b->>'actualizado';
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
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['id','fecha','monto_centavos','ingreso_id','sesion_id']::text[] and (record_json-array['id','fecha','monto_centavos','ingreso_id','sesion_id']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: cortes'; end if;
    if not private.ogp_finance_field(record_json->'id','id') or not private.ogp_finance_field(record_json->'fecha','date') or not private.ogp_finance_field(record_json->'monto_centavos','cents') or not private.ogp_finance_field(record_json->'ingreso_id','?id') or not private.ogp_finance_field(record_json->'sesion_id','id') then raise exception 'Campo inválido: cortes'; end if;
    end loop;
for record_json in select value from jsonb_array_elements(b->'sesiones') loop
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['id','fecha','frente','objetivo','estado','fecha_cierre','minutos','resultado','siguiente']::text[] and (record_json-array['id','fecha','frente','objetivo','estado','fecha_cierre','minutos','resultado','siguiente']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: sesiones'; end if;
    if not private.ogp_finance_field(record_json->'id','id') or not private.ogp_finance_field(record_json->'fecha','date') or not private.ogp_finance_field(record_json->'frente','text100') or not private.ogp_finance_field(record_json->'objetivo','text350') or not private.ogp_finance_field(record_json->'estado','enum:abierta,cerrada') or not private.ogp_finance_field(record_json->'fecha_cierre','?date') or not private.ogp_finance_field(record_json->'minutos','?minutes') or not private.ogp_finance_field(record_json->'resultado','?text500') or not private.ogp_finance_field(record_json->'siguiente','?text350') then raise exception 'Campo inválido: sesiones'; end if;
    end loop;
for record_json in select value from jsonb_array_elements(b->'especie') loop
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['id','fecha','necesidad_id','concepto']::text[] and (record_json-array['id','fecha','necesidad_id','concepto']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: especie'; end if;
    if not private.ogp_finance_field(record_json->'id','id') or not private.ogp_finance_field(record_json->'fecha','date') or not private.ogp_finance_field(record_json->'necesidad_id','id') or not private.ogp_finance_field(record_json->'concepto','text300') then raise exception 'Campo inválido: especie'; end if;
    end loop;
record_json:=b->'periodo_recaudacion';
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['inicio']::text[] and (record_json-array['inicio']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: periodo_recaudacion'; end if;
    if not private.ogp_finance_field(record_json->'inicio','?date') then raise exception 'Campo inválido: periodo_recaudacion'; end if;
    
record_json:=b->'igualacion';
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['estado','id','aliado','inicio','cierre','techo_centavos','comprometido_centavos','necesidad_id','medio','evidencia','condiciones']::text[] and (record_json-array['estado','id','aliado','inicio','cierre','techo_centavos','comprometido_centavos','necesidad_id','medio','evidencia','condiciones']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: igualacion'; end if;
    if not private.ogp_finance_field(record_json->'estado','enum:en_preparacion,activa,cerrada,suspendida') or not private.ogp_finance_field(record_json->'id','?id') or not private.ogp_finance_field(record_json->'aliado','?text120') or not private.ogp_finance_field(record_json->'inicio','?date') or not private.ogp_finance_field(record_json->'cierre','?date') or not private.ogp_finance_field(record_json->'techo_centavos','?positive') or not private.ogp_finance_field(record_json->'comprometido_centavos','?positive') or not private.ogp_finance_field(record_json->'necesidad_id','?id') or not private.ogp_finance_field(record_json->'medio','?enum:todos,efectivo,transferencia') or not private.ogp_finance_field(record_json->'evidencia','?link') or not private.ogp_finance_field(record_json->'condiciones','?text500') then raise exception 'Campo inválido: igualacion'; end if;
    
record_json:=b->'conciliacion';
    if not coalesce(jsonb_typeof(record_json)='object' and record_json ?& array['estado','fecha','efectivo_centavos','banco_centavos','esperado_efectivo','esperado_banco','movimientos','evidencia']::text[] and (record_json-array['estado','fecha','efectivo_centavos','banco_centavos','esperado_efectivo','esperado_banco','movimientos','evidencia']::text[])='{}'::jsonb,false) then raise exception 'Forma inválida: conciliacion'; end if;
    if not private.ogp_finance_field(record_json->'estado','enum:pendiente,declarada') or not private.ogp_finance_field(record_json->'fecha','?date') or not private.ogp_finance_field(record_json->'efectivo_centavos','?cents') or not private.ogp_finance_field(record_json->'banco_centavos','?cents') or not private.ogp_finance_field(record_json->'esperado_efectivo','?cents') or not private.ogp_finance_field(record_json->'esperado_banco','?cents') or not private.ogp_finance_field(record_json->'movimientos','?count') or not private.ogp_finance_field(record_json->'evidencia','?link') then raise exception 'Campo inválido: conciliacion'; end if;
    
  start_date:=b->'periodo_recaudacion'->>'inicio';
  if start_date>updated then raise exception 'Inicio posterior a corte'; end if;
  if exists(select 1 from jsonb_array_elements(b->'necesidades') x group by x->>'id' having count(*)>1) or exists(select 1 from jsonb_array_elements(b->'necesidades') x where x->>'tipo'='puntual' and x->>'orden' is not null group by x->>'orden' having count(*)>1) or exists(select 1 from jsonb_array_elements(b->'necesidades') x where (x->>'tipo'='recurrente' and x->>'orden' is not null) or (x->>'tipo'='puntual' and not x ? 'orden')) then raise exception 'Necesidad o secuencia inválida'; end if;
  if exists(select 1 from jsonb_array_elements((b->'ingresos')||(b->'egresos')||(b->'reembolsos')||(b->'correcciones')||(b->'cortes')||(b->'sesiones')||(b->'especie')) x group by x->>'id' having count(*)>1) then raise exception 'ID duplicado'; end if;
  if exists(select 1 from jsonb_array_elements((b->'ingresos')||(b->'egresos')||(b->'reembolsos')||(b->'correcciones')||(b->'cortes')||(b->'sesiones')||(b->'especie')) x where start_date is null or x->>'fecha'<start_date or x->>'fecha'>updated) then raise exception 'Movimiento fuera del periodo'; end if;
  if exists(select 1 from jsonb_array_elements(b->'ingresos') i where ((i->>'origen_tipo'='limosna' and i->>'medio'<>'efectivo') or (i->>'origen_tipo'<>'igualacion' and i->>'campana_id' is not null) or (i->>'necesidad_id' is not null and not exists(select 1 from jsonb_array_elements(b->'necesidades') n where n->>'id'=i->>'necesidad_id')))) then raise exception 'Origen o destino inválido'; end if;
  if exists(select 1 from jsonb_array_elements(b->'egresos') e where not exists(select 1 from jsonb_array_elements(b->'necesidades') n where n->>'id'=e->>'necesidad_id') or not ((e->>'financiacion'='caja' and e->>'medio' in ('efectivo','transferencia')) or (e->>'financiacion'='anticipo_propio' and e->>'medio'='propio'))) then raise exception 'Gasto fuera del proyecto o financiación inválida'; end if;
  if exists(select 1 from jsonb_array_elements(b->'reembolsos') r where not exists(select 1 from jsonb_array_elements(b->'egresos') e where e->>'id'=r->>'egreso_id' and e->>'financiacion'='anticipo_propio' and e->>'fecha'<=r->>'fecha')) then raise exception 'Reembolso sin anticipo válido'; end if;
  if exists(select 1 from jsonb_array_elements(b->'correcciones') c group by c->>'movimiento_id' having count(*)>1) or exists(select 1 from jsonb_array_elements(b->'correcciones') c where not exists(select 1 from jsonb_array_elements((b->'ingresos')||(b->'egresos')||(b->'reembolsos')) x where x->>'id'=c->>'movimiento_id' and x->>'fecha'<=c->>'fecha')) then raise exception 'Corrección inválida'; end if;
  -- Live rows exclude annulled movements; explicit allocations cover every cash outflow.
  if exists(
    with voided as(select x->>'movimiento_id' id from jsonb_array_elements(b->'correcciones') x),
    i as(select * from jsonb_to_recordset(b->'ingresos') as z(id text,fecha text,monto_centavos bigint,origen_tipo text,medio text,necesidad_id text,campana_id text) where id not in(select id from voided)),
    e as(select * from jsonb_to_recordset(b->'egresos') as z(id text,fecha text,monto_centavos bigint,necesidad_id text,financiacion text,medio text) where id not in(select id from voided)),
    r as(select * from jsonb_to_recordset(b->'reembolsos') as z(id text,fecha text,monto_centavos bigint,egreso_id text,medio text) where id not in(select id from voided)),
    n as(select * from jsonb_to_recordset(b->'necesidades') as z(id text,tipo text,estado text,orden integer)),
    o as(select id,fecha,monto_centavos,necesidad_id,medio from e where financiacion='caja' union all select r.id,r.fecha,r.monto_centavos,e.necesidad_id,r.medio from r join e on e.id=r.egreso_id),
    a as(select * from jsonb_to_recordset(b->'asignaciones') as z(ingreso_id text,egreso_id text,monto_centavos bigint)),
    v as(select * from jsonb_to_recordset(b->'reservas_meta') as z(ingreso_id text,necesidad_id text,monto_centavos bigint)),
    used as(select ingreso_id,sum(monto_centavos) s from (select ingreso_id,monto_centavos from a union all select ingreso_id,monto_centavos from v) u group by ingreso_id)
    select 1 where
      exists(select 1 from r left join e on e.id=r.egreso_id where e.id is null)
      or exists(select 1 from r join e on e.id=r.egreso_id group by e.id,e.monto_centavos having sum(r.monto_centavos)>e.monto_centavos)
      or exists(select 1 from a group by ingreso_id,egreso_id having count(*)>1)
      or exists(select 1 from v group by ingreso_id,necesidad_id having count(*)>1)
      or exists(select 1 from a left join i on i.id=a.ingreso_id left join o on o.id=a.egreso_id where i.id is null or o.id is null or i.medio<>o.medio or i.fecha>o.fecha or (i.necesidad_id is not null and i.necesidad_id<>o.necesidad_id))
      or exists(select 1 from o left join a on a.egreso_id=o.id group by o.id,o.monto_centavos having coalesce(sum(a.monto_centavos),0)<>o.monto_centavos)
      or exists(select 1 from v left join i on i.id=v.ingreso_id left join n on n.id=v.necesidad_id where i.id is null or n.id is null or n.tipo<>'puntual' or n.estado not in ('activa','prevista') or n.orden is null or (i.necesidad_id is not null and i.necesidad_id<>n.id))
      or exists(select 1 from used join i on i.id=used.ingreso_id where used.s>i.monto_centavos)
  ) then raise exception 'Asignación, caja, reserva o reembolso incompatible'; end if;
  if exists(select 1 from jsonb_array_elements(b->'sesiones') s where (s->>'estado'='abierta' and (s->>'fecha_cierre' is not null or s->>'minutos' is not null or s->>'resultado' is not null or s->>'siguiente' is not null)) or (s->>'estado'='cerrada' and (s->>'fecha_cierre' is null or s->>'fecha_cierre'<s->>'fecha' or s->>'fecha_cierre'>updated or s->>'resultado' is null or s->>'siguiente' is null))) or (select count(*) from jsonb_array_elements(b->'sesiones') s where s->>'estado'='abierta')>1 or exists(select 1 from jsonb_array_elements(b->'sesiones') s where s->>'fecha'=s->>'fecha_cierre' group by s->>'fecha' having sum((s->>'minutos')::bigint)>1440) then raise exception 'Sesión inválida'; end if;
  if exists(select 1 from jsonb_array_elements(b->'cortes') c group by c->>'sesion_id' having count(*)>1) or exists(select 1 from jsonb_array_elements(b->'cortes') c where c->>'ingreso_id' is not null group by c->>'ingreso_id' having count(*)>1) or exists(select 1 from jsonb_array_elements(b->'cortes') c where not exists(select 1 from jsonb_array_elements(b->'sesiones') s where s->>'id'=c->>'sesion_id' and s->>'fecha'=c->>'fecha') or ((c->>'monto_centavos')::bigint=0 and c->>'ingreso_id' is not null) or ((c->>'monto_centavos')::bigint>0 and not exists(select 1 from jsonb_array_elements(b->'ingresos') i where i->>'id'=c->>'ingreso_id' and i->>'fecha'=c->>'fecha' and i->>'monto_centavos'=c->>'monto_centavos' and i->>'origen_tipo'='aportacion' and i->>'medio'='efectivo'))) or exists(select 1 from jsonb_array_elements(b->'sesiones') s where not exists(select 1 from jsonb_array_elements(b->'cortes') c where c->>'sesion_id'=s->>'id')) then raise exception 'Corte sin sesión o ingreso único'; end if;
  if exists(select 1 from jsonb_array_elements(b->'especie') x where not exists(select 1 from jsonb_array_elements(b->'necesidades') n where n->>'id'=x->>'necesidad_id')) then raise exception 'Especie sin necesidad'; end if;
  m:=b->'igualacion';
  if m->>'estado'='en_preparacion' then
    if exists(select 1 from jsonb_each(m) x where key<>'estado' and value<>'null'::jsonb) or exists(select 1 from jsonb_array_elements(b->'ingresos') i where i->>'origen_tipo'='igualacion' and not exists(select 1 from jsonb_array_elements(b->'correcciones') c where c->>'movimiento_id'=i->>'id')) then raise exception 'Campaña no activa'; end if;
  else
    if m->>'id' is null or m->>'aliado' is null or m->>'inicio' is null or m->>'cierre' is null or start_date is null or m->>'inicio'<start_date or m->>'cierre'<m->>'inicio' or m->>'techo_centavos' is null or m->>'comprometido_centavos' is null or (m->>'comprometido_centavos')::bigint>(m->>'techo_centavos')::bigint or m->>'medio' is null or m->>'evidencia' is null or m->>'condiciones' is null or (m->>'necesidad_id' is not null and not exists(select 1 from jsonb_array_elements(b->'necesidades') n where n->>'id'=m->>'necesidad_id')) then raise exception 'Compromiso de igualación incompleto'; end if;
    if exists(
      with i as(select * from jsonb_to_recordset(b->'ingresos') z(id text,fecha text,monto_centavos bigint,origen_tipo text,medio text,necesidad_id text,campana_id text) where id not in(select x->>'movimiento_id' from jsonb_array_elements(b->'correcciones') x)),
      eligible as(select coalesce(sum(monto_centavos),0) as total from i where origen_tipo='aportacion' and fecha between m->>'inicio' and m->>'cierre' and (m->>'medio'='todos' or medio=m->>'medio') and (m->>'necesidad_id' is null or necesidad_id=m->>'necesidad_id'))
      select 1 where exists(select 1 from i where origen_tipo='igualacion' and (campana_id is distinct from m->>'id' or fecha<m->>'inicio' or necesidad_id is distinct from m->>'necesidad_id')) or (select coalesce(sum(monto_centavos),0) from i where origen_tipo='igualacion')>least((select total from eligible),(m->>'comprometido_centavos')::bigint)
    ) then raise exception 'Igualación superior al devengo o incompatible'; end if;
  end if;
  with voided as(select x->>'movimiento_id' id from jsonb_array_elements(b->'correcciones') x),
  i as(select * from jsonb_to_recordset(b->'ingresos') z(id text,monto_centavos bigint,medio text) where id not in(select id from voided)),
  o as(select * from jsonb_to_recordset((b->'egresos')||(b->'reembolsos')) z(id text,monto_centavos bigint,medio text) where id not in(select id from voided))
  select (select coalesce(sum(monto_centavos),0) from i where medio='efectivo')-(select coalesce(sum(monto_centavos),0) from o where medio='efectivo'),(select coalesce(sum(monto_centavos),0) from i where medio='transferencia')-(select coalesce(sum(monto_centavos),0) from o where medio='transferencia') into bal_cash,bal_bank;
  if bal_cash<0 or bal_bank<0 then raise exception 'Caja negativa'; end if;
  recon_json:=b->'conciliacion';mv:=jsonb_array_length((b->'ingresos')||(b->'egresos')||(b->'reembolsos')||(b->'correcciones'));
  if recon_json->>'estado'='pendiente' then
    if exists(select 1 from jsonb_each(recon_json) x where key<>'estado' and value<>'null'::jsonb) then raise exception 'Conciliación pendiente con cifras'; end if;
  elsif recon_json->>'fecha' is null or start_date is null or recon_json->>'fecha'<start_date or recon_json->>'fecha'>updated or recon_json->>'efectivo_centavos' is null or recon_json->>'banco_centavos' is null or recon_json->>'esperado_efectivo' is null or recon_json->>'esperado_banco' is null or recon_json->>'movimientos' is null or (recon_json->>'movimientos')::bigint>mv or ((recon_json->>'movimientos')::bigint=mv and ((recon_json->>'esperado_efectivo')::bigint<>bal_cash or (recon_json->>'esperado_banco')::bigint<>bal_bank)) then raise exception 'Conciliación inválida'; end if;
end $$;
create function private.ogp_finance_guard() returns trigger language plpgsql set search_path=pg_catalog as $$
declare previous public.ogp_finance_revisions%rowtype; k text; s jsonb; n jsonb; latest jsonb;
begin
  perform pg_advisory_xact_lock(2026120604);
  select * into previous from public.ogp_finance_revisions order by revision desc limit 1;
  if new.revision<>coalesce(previous.revision,0)+1 then raise exception 'Conflicto de revisión; actualiza el libro'; end if;
  perform private.ogp_finance_validate(new.book);
  if previous.revision is not null then
    latest:=previous.book;
    if new.book->>'actualizado'<latest->>'actualizado' or (latest->'periodo_recaudacion'->>'inicio' is not null and new.book->'periodo_recaudacion' is distinct from latest->'periodo_recaudacion') then raise exception 'No retroceder periodo ni fecha'; end if;
    foreach k in array array['ingresos','egresos','reembolsos','correcciones','cortes','especie'] loop
      if not ((new.book->k) @> (latest->k)) then raise exception 'Historia financiera inmutable: %',k; end if;
    end loop;
    for n in select value from jsonb_array_elements(latest->'necesidades') loop
      if not exists(select 1 from jsonb_array_elements(new.book->'necesidades') x where x->>'id'=n->>'id' and x->>'tipo'=n->>'tipo') then raise exception 'Necesidad histórica no eliminable'; end if;
    end loop;
    for s in select value from jsonb_array_elements(latest->'sesiones') loop
      if not exists(select 1 from jsonb_array_elements(new.book->'sesiones') x where x->>'id'=s->>'id' and x->>'fecha'=s->>'fecha' and x->>'frente'=s->>'frente' and x->>'objetivo'=s->>'objetivo' and (s->>'estado'='abierta' or x=s)) then raise exception 'Sesión histórica no editable'; end if;
    end loop;
    for s in select value from jsonb_array_elements(latest->'asignaciones') loop
      if not (new.book->'asignaciones' @> jsonb_build_array(s)) and not exists(select 1 from jsonb_array_elements(new.book->'correcciones') x where x->>'movimiento_id' in (s->>'egreso_id',s->>'ingreso_id')) then raise exception 'No modificar financiación histórica sin corrección'; end if;
    end loop;
    if latest->'igualacion'->>'estado'<>'en_preparacion' and (((new.book->'igualacion')-'estado') is distinct from ((latest->'igualacion')-'estado') or (latest->'igualacion'->>'estado'<>'activa' and new.book->'igualacion'->>'estado'<>latest->'igualacion'->>'estado') or new.book->'igualacion'->>'estado'='en_preparacion') then raise exception 'Condiciones de campaña inmutables'; end if;
    if new.book->'conciliacion' is distinct from latest->'conciliacion' and (new.book->'conciliacion'->>'estado'<>'declarada' or (new.book->'conciliacion'->>'movimientos')::bigint<>jsonb_array_length((new.book->'ingresos')||(new.book->'egresos')||(new.book->'reembolsos')||(new.book->'correcciones'))) then raise exception 'Nuevo corte debe corresponder al libro vigente'; end if;
  end if;
  return new;
end $$;
revoke all on function private.ogp_finance_guard() from public,anon,authenticated;
revoke all on function private.ogp_finance_validate(jsonb) from public,anon,authenticated;
revoke all on function private.ogp_finance_field(jsonb,text) from public,anon,authenticated;
grant execute on function private.ogp_finance_validate(jsonb),private.ogp_finance_field(jsonb,text) to authenticated;
create trigger ogp_finance_validate_publish before insert on public.ogp_finance_revisions for each row execute function private.ogp_finance_guard();
-- Empty migration seed, not an inauguration or a movement.
insert into public.ogp_finance_revisions(revision,request_id,book,reason) values (1,'00000000-0000-4000-8000-000000000004','{"version":4,"moneda":"MXN","actualizado":"2026-12-06","responsable":"Víctor Hugo Torres Méndez","necesidades":[{"id":"cibercafe","titulo":"Cibercafé","tipo":"recurrente","estado":"activa","costo_centavos":null},{"id":"alimentacion","titulo":"Alimentación","tipo":"recurrente","estado":"activa","costo_centavos":null},{"id":"transporte","titulo":"Transporte","tipo":"recurrente","estado":"activa","costo_centavos":null},{"id":"salud","titulo":"Salud","tipo":"recurrente","estado":"activa","costo_centavos":null},{"id":"medicamentos","titulo":"Medicamentos (si se incorpora)","tipo":"recurrente","estado":"prevista","costo_centavos":null},{"id":"impresora","titulo":"Insumos de impresora para los volantes","tipo":"puntual","estado":"prevista","orden":null,"costo_centavos":null}],"ingresos":[],"egresos":[],"reembolsos":[],"asignaciones":[],"reservas_meta":[],"correcciones":[],"cortes":[],"sesiones":[],"especie":[],"periodo_recaudacion":{"inicio":null},"igualacion":{"estado":"en_preparacion","id":null,"aliado":null,"inicio":null,"cierre":null,"techo_centavos":null,"comprometido_centavos":null,"necesidad_id":null,"medio":null,"evidencia":null,"condiciones":null},"conciliacion":{"estado":"pendiente","fecha":null,"efectivo_centavos":null,"banco_centavos":null,"esperado_efectivo":null,"esperado_banco":null,"movimientos":null,"evidencia":null}}'::jsonb,'Migración del libro v3 vacío; periodo aún no inaugurado.');
commit;
