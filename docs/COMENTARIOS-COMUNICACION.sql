-- OGP communication comments: anonymous submissions, moderated publication.
-- Apply only to the canonical OGP Supabase project. No OAuth or mailing list.
begin;
create table public.ogp_communication_comments (
  id uuid primary key default gen_random_uuid(),
  display_name text check (display_name is null or (char_length(display_name) between 1 and 60 and display_name=btrim(display_name))),
  submission_id uuid not null default gen_random_uuid() unique,
  reply text check (reply is null or (char_length(reply) between 1 and 2000 and reply=btrim(reply))),
  body text not null check (char_length(body) between 1 and 2000 and body=btrim(body)),
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);
alter table public.ogp_communication_comments enable row level security;
revoke all on table public.ogp_communication_comments from public, anon, authenticated;
grant select(id,display_name,body,created_at,status,reply) on public.ogp_communication_comments to anon,authenticated;
grant insert(display_name,body,submission_id) on public.ogp_communication_comments to anon,authenticated;
grant update(status,reply) on public.ogp_communication_comments to authenticated;
grant select,insert,update,delete on public.ogp_communication_comments to service_role;
create policy ogp_comments_read_approved on public.ogp_communication_comments for select to anon, authenticated using(status='approved');
create policy ogp_comments_submit_pending on public.ogp_communication_comments for insert to anon,authenticated with check(status='pending');
create policy ogp_comments_admin_read on public.ogp_communication_comments for select to authenticated using ((select private.is_admin()));
create policy ogp_comments_admin_moderate on public.ogp_communication_comments for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create index ogp_comments_created_idx on public.ogp_communication_comments(created_at desc);
create index ogp_comments_status_created_idx on public.ogp_communication_comments(status,created_at desc);
create schema if not exists private;
create function private.ogp_comment_guard() returns trigger
language plpgsql security definer set search_path = pg_catalog
as $guard$
begin
  perform pg_advisory_xact_lock(2026120601);
  -- Serialized idempotency: an identical retry has no second effect.
  if exists(select 1 from public.ogp_communication_comments where submission_id=new.submission_id) then
    if exists(select 1 from public.ogp_communication_comments where submission_id=new.submission_id and body=new.body and display_name is not distinct from new.display_name) then
      return null;
    end if;
    raise exception 'Submission conflict' using errcode='23505';
  end if;
  if (select count(*) from public.ogp_communication_comments where created_at >= now()-interval '1 minute') >= 20
     or (select count(*) from public.ogp_communication_comments where created_at >= now()-interval '1 hour') >= 120 then
    raise exception 'Comment rate limit reached' using errcode='P0001';
  end if;
  if exists(select 1 from public.ogp_communication_comments where created_at >= now()-interval '15 minutes' and regexp_replace(lower(body),'[[:space:]]+',' ','g')=regexp_replace(lower(new.body),'[[:space:]]+',' ','g') and lower(coalesce(display_name,''))=lower(coalesce(new.display_name,''))) then
    raise exception 'Duplicate comment' using errcode='23505';
  end if;
  return new;
end;
$guard$;
revoke all on function private.ogp_comment_guard() from public, anon, authenticated;
create trigger ogp_comment_guard before insert on public.ogp_communication_comments for each row execute function private.ogp_comment_guard();
notify pgrst, 'reload schema';
commit;
