begin;
create or replace function private.ogp_moderate_comment(
 p_id uuid,p_expected_status text,p_expected_reply text,p_status text,p_reply text,p_category text,p_reason text,p_reviewed boolean
) returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare saved uuid; actor uuid:=auth.uid();
begin
 if actor is null or not private.is_admin() then raise exception 'No autorizado' using errcode='42501';end if;
 if p_reviewed is distinct from true or p_status is null or p_status not in ('pending','approved','rejected') or p_category is null or p_category not in ('pregunta','discrepancia','hecho','interpretacion','privacidad','abuso','spam','suplantacion','verificacion_pendiente') or p_reason is null or char_length(btrim(p_reason)) not between 5 and 600 or char_length(coalesce(p_reply,''))>2000 then raise exception 'Revisión humana y motivo requeridos';end if;
 if p_status='rejected' and p_category not in ('privacidad','abuso','spam','suplantacion') then raise exception 'El desacuerdo, la pregunta o la incertidumbre no justifican rechazo';end if;
 if p_status='approved' and p_category in ('privacidad','abuso','spam','suplantacion','verificacion_pendiente') then raise exception 'Resuelve el riesgo antes de publicar';end if;
 update public.ogp_communication_comments c set status=p_status,reply=nullif(btrim(p_reply),'')
 where c.id=p_id and c.status=p_expected_status and c.reply is not distinct from p_expected_reply returning c.id into saved;
 if saved is null then raise exception 'Comentario modificado: vuelve a consultar';end if;
 insert into public.admin_audit_log(actor_user_id,action,target_type,target_id,details)
 values(actor,'ogp_comment_review','ogp_communication_comment',saved::text,jsonb_build_object('policy','revision-humana-v1','previous',p_expected_status,'status',p_status,'category',p_category,'reason',btrim(p_reason),'reviewed',true));
 return saved;
end $$;
revoke all on function private.ogp_moderate_comment(uuid,text,text,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function private.ogp_moderate_comment(uuid,text,text,text,text,text,text,boolean) to authenticated;
create or replace function public.ogp_moderate_comment(p_id uuid,p_expected_status text,p_expected_reply text,p_status text,p_reply text,p_category text,p_reason text,p_reviewed boolean)
returns uuid language sql security invoker set search_path=pg_catalog as $$
 select private.ogp_moderate_comment(p_id,p_expected_status,p_expected_reply,p_status,p_reply,p_category,p_reason,p_reviewed)
$$;
revoke all on function public.ogp_moderate_comment(uuid,text,text,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.ogp_moderate_comment(uuid,text,text,text,text,text,text,boolean) to authenticated;
commit;
