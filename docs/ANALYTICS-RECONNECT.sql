-- Bounded restoration of already-approved telemetry fields and QR aggregate.
-- Apply as a single reviewed transaction; existing events are preserved.
begin;
alter table public.analytics_events add column if not exists event_detail jsonb not null default '{}'::jsonb;
alter table public.analytics_events drop constraint if exists analytics_detail_object;
alter table public.analytics_events add constraint analytics_detail_object check (
  jsonb_typeof(event_detail)='object' and
  event_detail - array['scroll_depth','active_seconds','cta','conversion']::text[]='{}'::jsonb
  and octet_length(event_detail::text)<=256
);
create or replace function public.admin_analytics_instrument_summary(from_ts timestamptz default now()-interval '30 days',to_ts timestamptz default now())
returns table(page_views bigint,unique_visitors bigint,sessions bigint,engagements bigint,cta_clicks bigint,conversions bigint,last_page_view timestamptz)
language sql stable security invoker set search_path=''
as $$
 select count(*) filter(where event_name='page_view'),
 count(distinct visitor_id) filter(where event_name='page_view'),
 count(distinct session_id) filter(where event_name='page_view'),
 count(*) filter(where event_name='engagement'),
 count(*) filter(where event_name='cta_click'),
 count(*) filter(where event_name='conversion' and event_detail->>'conversion'='comentario_recibido'),
 max(occurred_at) filter(where event_name='page_view')
 from public.analytics_events
 where path in ('/otrogranprograma/comunicacion','/otrogranprograma/comunicacion/','/otrogranprograma/comunicacion/index.html')
 and consent_analytics is true and occurred_at>=from_ts and occurred_at<to_ts;
$$;
revoke all on function public.admin_analytics_instrument_summary(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.admin_analytics_instrument_summary(timestamptz,timestamptz) to authenticated;
commit;
