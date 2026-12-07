import { createClient } from 'npm:@supabase/supabase-js@2';

const ALLOWED_ORIGIN = 'https://serymente.github.io';
const MAX_BODY_BYTES = 32_768;
const MAX_EVENTS = 10;
const MAX_STRING = 512;
const EVENT_NAMES = new Set([
  'page_view',
  'session_start',
  'engagement',
  'cta_click',
  'conversion',
]);

type IncomingEvent = {
  event_name: string;
  path: string;
  referrer?: string | null;
  campaign_source?: string | null;
  campaign_medium?: string | null;
  campaign_name?: string | null;
  campaign_content?: string | null;
  campaign_term?: string | null;
  visitor_id?: string | null;
  session_id?: string | null;
  user_id?: string | null;
  country?: string | null;
  region?: string | null;
  device_class?: string | null;
  browser_family?: string | null;
  os_family?: string | null;
  viewport_class?: string | null;
  language?: string | null;
  timezone?: string | null;
  consent_analytics: boolean;
  consent_marketing?: boolean;
  schema_version?: string;
  scroll_depth?: number;
  active_seconds?: number;
  cta?: string;
  conversion?: string;
  ga?: {
    client_id?: string;
    session_id?: string;
    engagement_time_msec?: number;
  } | null;
};

function corsHeaders(origin: string | null): HeadersInit {
  return {
    'Access-Control-Allow-Origin': origin === ALLOWED_ORIGIN ? ALLOWED_ORIGIN : 'null',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-OGP-Analytics-Version': '2',
  };
}

function json(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders(origin),
  });
}

const rateWindows = new Map<string, { startedAt: number; count: number }>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 60;
const rateSecret=crypto.subtle.generateKey({name:'HMAC',hash:'SHA-256'},false,['sign']);

async function requestRateKey(req: Request): Promise<string | null> {
  const raw =
    req.headers.get('cf-connecting-ip') ??
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip');

  if (!raw) return null;

  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.sign('HMAC',await rateSecret,bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function checkRateLimit(key: string | null): boolean {
  if (!key) return true;

  const now = Date.now();
  // In-memory, bounded, ephemeral anti-abuse state; never a stored visitor identifier.
  if(rateWindows.size>=5000){
    for(const [k,v] of rateWindows)if(now-v.startedAt>=RATE_WINDOW_MS)rateWindows.delete(k);
    if(rateWindows.size>=5000&&!rateWindows.has(key))return false;
  }
  const current = rateWindows.get(key);

  if (!current || now - current.startedAt >= RATE_WINDOW_MS) {
    rateWindows.set(key, { startedAt: now, count: 1 });
    return true;
  }

  if (current.count >= RATE_MAX_REQUESTS) return false;
  current.count += 1;
  return true;
}

function cleanString(value: unknown, max = MAX_STRING): string | null {
  if (typeof value !== 'string') return null;
  const s = value.trim();
  return s ? s.slice(0, max) : null;
}

function cleanUuid(value: unknown): string | null {
  const s = cleanString(value, 64);
  if (!s) return null;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s)
    ? s
    : null;
}

function normaliseEvent(raw: IncomingEvent) {
  if (!raw || typeof raw !== 'object') throw new Error('invalid event');
  const event_name = cleanString(raw.event_name, 64);
  const path = cleanString(raw.path, 512);

  if (!event_name || !EVENT_NAMES.has(event_name)) throw new Error('invalid event_name');
  if (!path || !['/otrogranprograma/','/otrogranprograma/index.html','/otrogranprograma/comunicacion','/otrogranprograma/comunicacion/','/otrogranprograma/comunicacion/index.html'].includes(path)) throw new Error('invalid path');
  const normalizedPath=path.includes('/comunicacion')?'/otrogranprograma/comunicacion/':'/otrogranprograma/';
  const visitor=cleanUuid(raw.visitor_id),session=cleanUuid(raw.session_id);
  if(!visitor||!session)throw new Error('invalid identifiers');
  const detail:Record<string,string|number>={};
  if(event_name==='engagement'){
    if(typeof raw.scroll_depth==='number'&&[25,50,75,100].includes(raw.scroll_depth))detail.scroll_depth=raw.scroll_depth;
    if(typeof raw.active_seconds==='number'&&Number.isInteger(raw.active_seconds)&&raw.active_seconds>=5&&raw.active_seconds<=60)detail.active_seconds=raw.active_seconds;
  }
  if(event_name==='cta_click'&&typeof raw.cta==='string'&&['cuentas_claras','cuentas_claras_embebida','volver_ogp','comunicacion'].includes(raw.cta))detail.cta=raw.cta;
  if(event_name==='conversion'&&raw.conversion==='comentario_recibido')detail.conversion=raw.conversion;
  const campaign=(value:unknown)=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(value)?value:null;
  let origin:string|null=null;
  try{const u=new URL(String(raw.referrer||''));if(['http:','https:'].includes(u.protocol))origin=u.origin}catch(_){}
  if (raw.consent_analytics !== true) throw new Error('analytics consent required');

  return {
    event_name,
    path:normalizedPath,
    referrer:origin,
    campaign_source:campaign(raw.campaign_source),
    campaign_medium:campaign(raw.campaign_medium),
    campaign_name:campaign(raw.campaign_name),
    campaign_content:campaign(raw.campaign_content),
    campaign_term:campaign(raw.campaign_term),
    visitor_id:visitor,
    session_id:session,
    user_id:null,
    country:null,
    region:null,
    device_class: cleanString(raw.device_class, 32),
    browser_family: cleanString(raw.browser_family, 64),
    os_family: cleanString(raw.os_family, 64),
    viewport_class: cleanString(raw.viewport_class, 32),
    language: cleanString(raw.language, 32),
    timezone: cleanString(raw.timezone, 64),
    consent_analytics: true,
    consent_marketing: false,
    schema_version: '2',
    event_detail:detail,
  };
}

const supabaseUrl = Deno.env.get('SUPABASE_URL');
const secretKeysRaw = Deno.env.get('SUPABASE_SECRET_KEYS');

if (!supabaseUrl || !secretKeysRaw) {
  throw new Error('Supabase server configuration is incomplete');
}

const secretKeys = JSON.parse(secretKeysRaw);
const secretKey = secretKeys.default;

if (!secretKey) {
  throw new Error('Supabase default secret key is missing');
}

const supabaseAdmin = createClient(supabaseUrl, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }

  if (origin !== ALLOWED_ORIGIN) {
    return json({ error: 'origin_not_allowed' }, 403, origin);
  }

  const rateKey = await requestRateKey(req);
  if (!checkRateLimit(rateKey)) {
    return json({ error: 'rate_limited' }, 429, origin);
  }

  if (req.method !== 'POST') {
    return json({ error: 'method_not_allowed' }, 405, origin);
  }

  const contentLength = Number(req.headers.get('content-length') ?? '0');
  if (contentLength > MAX_BODY_BYTES) {
    return json({ error: 'payload_too_large' }, 413, origin);
  }

  try {
    const rawBody = await req.text();
    if(new TextEncoder().encode(rawBody).length>MAX_BODY_BYTES)return json({error:'payload_too_large'},413,origin);
    const body=JSON.parse(rawBody);

    const events: IncomingEvent[] =
      Array.isArray(body) ? body : Array.isArray(body?.events) ? body.events : [body];

    if (events.length < 1 || events.length > MAX_EVENTS) {
      return json({ error: 'invalid_event_count' }, 400, origin);
    }

    const normalized = events.map(normaliseEvent);

    const { error } = await supabaseAdmin
      .from('analytics_events')
      .insert(normalized);

    if (error) {
      console.error('analytics insert failed', error.code||'storage_error');
      return json({ error: 'storage_failed' }, 500, origin);
    }

    // The existing first-party consent is not authorization for third-party transfer.
    return json({accepted:normalized.length,ga:{forwarded:false,reason:'first_party_only'}},202,origin);
  } catch (error) {
    console.error('analytics request rejected');
    return json({ error: 'invalid_request' }, 400, origin);
  }
});
