begin;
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
    if exists(select 1 from jsonb_array_elements(new.book->'egresos') e where not (latest->'egresos' @> jsonb_build_array(e)) and exists(select 1 from jsonb_array_elements(new.book->'necesidades') nn where nn->>'id'=e->>'necesidad_id' and nn->>'estado'='cancelada')) then raise exception 'Gasto nuevo para necesidad cancelada'; end if;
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
