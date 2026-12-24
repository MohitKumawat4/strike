-- Additive rich visitor & AI crawler analytics schema for Strike.
-- Preserves all historical rows in `public.site_visitors` with zero data loss
-- and blends pre-cutover hits with new granular profiles, sessions, pageviews, and crawler hits.

create or replace function public.handle_analytics_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create table if not exists public.visitor_profiles (
  id uuid primary key default gen_random_uuid(),
  ip_hash text not null unique,
  visitor_cookie_hash text,
  ip_address text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  visit_count integer not null default 1 check (visit_count >= 1),
  total_pageviews integer not null default 1 check (total_pageviews >= 1),
  is_returning boolean not null default false,
  first_referrer_url text,
  first_referrer_domain text,
  first_source_category text not null default 'direct'
    check (first_source_category in ('direct', 'search', 'social', 'ai_referral', 'referral', 'paid')),
  first_source_name text not null default 'Direct / typed URL',
  first_entry_path text not null default '/',
  last_country text,
  last_country_code text,
  last_region text,
  last_city text,
  last_postal_code text,
  last_latitude double precision,
  last_longitude double precision,
  last_timezone text,
  last_device_type text not null default 'desktop'
    check (last_device_type in ('desktop', 'mobile', 'tablet', 'unknown')),
  last_os_name text,
  last_browser_name text,
  last_screen_resolution text,
  last_language text,
  last_user_agent text,
  device_telemetry jsonb not null default '{}'::jsonb,
  is_deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_visitor_profiles_cookie_hash
  on public.visitor_profiles (visitor_cookie_hash)
  where visitor_cookie_hash is not null and is_deleted = false;

create index if not exists idx_visitor_profiles_last_seen
  on public.visitor_profiles (last_seen_at desc)
  where is_deleted = false;

create table if not exists public.visitor_sessions (
  id uuid primary key default gen_random_uuid(),
  visitor_id uuid not null references public.visitor_profiles (id) on update cascade,
  ip_hash text not null,
  visitor_cookie_hash text,
  ip_address text,
  started_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  visit_date_ist date not null,
  is_returning_visit boolean not null default false,
  pageviews_count integer not null default 1 check (pageviews_count >= 1),
  entry_path text not null default '/',
  exit_path text not null default '/',
  visited_url text,
  route_query text,
  hostname text,
  referrer_url text,
  referrer_domain text,
  source_category text not null default 'direct'
    check (source_category in ('direct', 'search', 'social', 'ai_referral', 'referral', 'paid')),
  source_name text not null default 'Direct / typed URL',
  is_ai_referral boolean not null default false,
  ai_provider text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_term text,
  utm_content text,
  country text,
  country_code text,
  region text,
  city text,
  postal_code text,
  latitude double precision,
  longitude double precision,
  timezone text,
  device_type text not null default 'desktop'
    check (device_type in ('desktop', 'mobile', 'tablet', 'unknown')),
  os_name text,
  os_version text,
  browser_name text,
  browser_version text,
  screen_resolution text,
  viewport_size text,
  language text,
  user_agent text,
  device_telemetry jsonb not null default '{}'::jsonb,
  is_deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_visitor_sessions_date_desc
  on public.visitor_sessions (visit_date_ist desc, started_at desc)
  where is_deleted = false;

create index if not exists idx_visitor_sessions_visitor_activity
  on public.visitor_sessions (visitor_id, last_activity_at desc)
  where is_deleted = false;

create index if not exists idx_visitor_sessions_ai_date
  on public.visitor_sessions (visit_date_ist desc, ai_provider)
  where is_deleted = false and is_ai_referral = true;

create table if not exists public.visitor_pageviews (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.visitor_sessions (id) on update cascade,
  visitor_id uuid not null references public.visitor_profiles (id) on update cascade,
  path text not null check (length(trim(path)) > 0),
  hostname text,
  referrer_url text,
  referrer_domain text,
  source_category text not null default 'direct'
    check (source_category in ('direct', 'search', 'social', 'ai_referral', 'referral', 'paid')),
  source_name text not null default 'Direct / typed URL',
  is_ai_referral boolean not null default false,
  ai_provider text,
  visited_at timestamptz not null default now(),
  visit_date_ist date not null,
  is_deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_visitor_pageviews_session_visited
  on public.visitor_pageviews (session_id, visited_at desc)
  where is_deleted = false;

create index if not exists idx_visitor_pageviews_date_path
  on public.visitor_pageviews (visit_date_ist desc, path)
  where is_deleted = false;

create table if not exists public.ai_crawler_hits (
  id uuid primary key default gen_random_uuid(),
  bot_name text not null check (length(trim(bot_name)) > 0),
  bot_category text not null
    check (bot_category in ('ai_training', 'ai_search', 'ai_live_fetch', 'search_engine', 'social_bot')),
  is_live_user_fetch boolean not null default false,
  user_agent text,
  path text not null check (length(trim(path)) > 0),
  hostname text,
  ip_hash text,
  ip_address text,
  country text,
  country_code text,
  region text,
  city text,
  visited_at timestamptz not null default now(),
  visit_date_ist date not null,
  is_deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ai_crawler_hits_date_desc
  on public.ai_crawler_hits (visit_date_ist desc, visited_at desc)
  where is_deleted = false;

create index if not exists idx_ai_crawler_hits_bot_date
  on public.ai_crawler_hits (bot_name, visit_date_ist desc)
  where is_deleted = false;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_visitor_profiles_updated_at') then
    create trigger trg_visitor_profiles_updated_at
      before update on public.visitor_profiles
      for each row execute function public.handle_analytics_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_visitor_sessions_updated_at') then
    create trigger trg_visitor_sessions_updated_at
      before update on public.visitor_sessions
      for each row execute function public.handle_analytics_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_visitor_pageviews_updated_at') then
    create trigger trg_visitor_pageviews_updated_at
      before update on public.visitor_pageviews
      for each row execute function public.handle_analytics_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_ai_crawler_hits_updated_at') then
    create trigger trg_ai_crawler_hits_updated_at
      before update on public.ai_crawler_hits
      for each row execute function public.handle_analytics_updated_at();
  end if;
end $$;

-- Strict RLS: service_role only (no anon/authenticated direct access).
alter table public.visitor_profiles enable row level security;
alter table public.visitor_sessions enable row level security;
alter table public.visitor_pageviews enable row level security;
alter table public.ai_crawler_hits enable row level security;

revoke all on table public.visitor_profiles, public.visitor_sessions, public.visitor_pageviews, public.ai_crawler_hits from public, anon, authenticated;
grant all on table public.visitor_profiles, public.visitor_sessions, public.visitor_pageviews, public.ai_crawler_hits to service_role;

-- Atomic visitor ingestion RPC with cookie-first + IP-fallback deduplication.
create or replace function public.record_visitor_analytics_event(
  p_ip_hash text,
  p_cookie_hash text,
  p_ip_address text,
  p_visit_date_ist date,
  p_now timestamptz,
  p_session_window_ms bigint,
  p_path text,
  p_visited_url text,
  p_route_query text,
  p_hostname text,
  p_referrer_url text,
  p_referrer_domain text,
  p_source_category text,
  p_source_name text,
  p_is_ai_referral boolean,
  p_ai_provider text,
  p_utm_source text,
  p_utm_medium text,
  p_utm_campaign text,
  p_utm_term text,
  p_utm_content text,
  p_country text,
  p_country_code text,
  p_region text,
  p_city text,
  p_postal_code text,
  p_latitude double precision,
  p_longitude double precision,
  p_timezone text,
  p_device_type text,
  p_os_name text,
  p_os_version text,
  p_browser_name text,
  p_browser_version text,
  p_screen_resolution text,
  p_viewport_size text,
  p_language text,
  p_user_agent text,
  p_device_telemetry jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.visitor_profiles%rowtype;
  v_profile_found boolean := false;
  v_session public.visitor_sessions%rowtype;
  v_session_found boolean := false;
  v_session_id uuid;
  v_is_returning_visit boolean := false;
  v_window_interval interval := ((greatest(p_session_window_ms, 60000::bigint))::text || ' milliseconds')::interval;
  v_clean_cookie_hash text := nullif(pg_catalog.btrim(coalesce(p_cookie_hash, '')), '');
  v_telemetry jsonb := coalesce(p_device_telemetry, '{}'::jsonb);
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(coalesce(v_clean_cookie_hash, p_ip_hash))
  );

  if v_clean_cookie_hash is not null then
    select *
    into v_profile
    from public.visitor_profiles
    where visitor_cookie_hash = v_clean_cookie_hash
      and is_deleted = false
    limit 1;
    v_profile_found := found;
  end if;

  if not v_profile_found then
    select *
    into v_profile
    from public.visitor_profiles
    where ip_hash = p_ip_hash
      and is_deleted = false
      and (v_clean_cookie_hash is null or visitor_cookie_hash is null)
    limit 1;
    v_profile_found := found;
  end if;

  if not v_profile_found then
    insert into public.visitor_profiles (
      ip_hash, visitor_cookie_hash, ip_address, first_seen_at, last_seen_at,
      visit_count, total_pageviews, is_returning,
      first_referrer_url, first_referrer_domain, first_source_category, first_source_name, first_entry_path,
      last_country, last_country_code, last_region, last_city, last_postal_code,
      last_latitude, last_longitude, last_timezone,
      last_device_type, last_os_name, last_browser_name, last_screen_resolution, last_language, last_user_agent,
      device_telemetry
    )
    values (
      p_ip_hash, v_clean_cookie_hash, p_ip_address, p_now, p_now,
      1, 1, false,
      p_referrer_url, p_referrer_domain, p_source_category, p_source_name, p_path,
      p_country, p_country_code, p_region, p_city, p_postal_code,
      p_latitude, p_longitude, p_timezone,
      p_device_type, p_os_name, p_browser_name, p_screen_resolution, p_language, p_user_agent,
      v_telemetry
    )
    on conflict (ip_hash) do update
      set last_seen_at = excluded.last_seen_at,
          visitor_cookie_hash = coalesce(public.visitor_profiles.visitor_cookie_hash, excluded.visitor_cookie_hash),
          ip_address = coalesce(excluded.ip_address, public.visitor_profiles.ip_address),
          total_pageviews = public.visitor_profiles.total_pageviews + 1,
          device_telemetry = coalesce(public.visitor_profiles.device_telemetry, '{}'::jsonb) || v_telemetry
    returning * into v_profile;

    insert into public.visitor_sessions (
      visitor_id, ip_hash, visitor_cookie_hash, ip_address,
      started_at, last_activity_at, visit_date_ist, is_returning_visit, pageviews_count,
      entry_path, exit_path, visited_url, route_query, hostname,
      referrer_url, referrer_domain, source_category, source_name, is_ai_referral, ai_provider,
      utm_source, utm_medium, utm_campaign, utm_term, utm_content,
      country, country_code, region, city, postal_code, latitude, longitude, timezone,
      device_type, os_name, os_version, browser_name, browser_version,
      screen_resolution, viewport_size, language, user_agent, device_telemetry
    )
    values (
      v_profile.id, p_ip_hash, v_clean_cookie_hash, p_ip_address,
      p_now, p_now, p_visit_date_ist, false, 1,
      p_path, p_path, p_visited_url, p_route_query, p_hostname,
      p_referrer_url, p_referrer_domain, p_source_category, p_source_name, p_is_ai_referral, p_ai_provider,
      p_utm_source, p_utm_medium, p_utm_campaign, p_utm_term, p_utm_content,
      p_country, p_country_code, p_region, p_city, p_postal_code, p_latitude, p_longitude, p_timezone,
      p_device_type, p_os_name, p_os_version, p_browser_name, p_browser_version,
      p_screen_resolution, p_viewport_size, p_language, p_user_agent, v_telemetry
    )
    returning id into v_session_id;
  else
    select *
    into v_session
    from public.visitor_sessions
    where visitor_id = v_profile.id
      and is_deleted = false
    order by last_activity_at desc
    limit 1;
    v_session_found := found;

    if v_session_found
       and v_session.visit_date_ist = p_visit_date_ist
       and (p_now - v_session.last_activity_at) < v_window_interval
    then
      v_session_id := v_session.id;
      v_is_returning_visit := v_session.is_returning_visit;

      update public.visitor_sessions
      set last_activity_at = p_now,
          pageviews_count = pageviews_count + 1,
          exit_path = p_path,
          visited_url = coalesce(p_visited_url, visited_url),
          route_query = coalesce(p_route_query, route_query),
          visitor_cookie_hash = coalesce(visitor_cookie_hash, v_clean_cookie_hash),
          ip_address = coalesce(p_ip_address, ip_address),
          country = coalesce(p_country, country),
          country_code = coalesce(p_country_code, country_code),
          region = coalesce(p_region, region),
          city = coalesce(p_city, city),
          postal_code = coalesce(p_postal_code, postal_code),
          latitude = coalesce(p_latitude, latitude),
          longitude = coalesce(p_longitude, longitude),
          timezone = coalesce(p_timezone, timezone),
          screen_resolution = coalesce(p_screen_resolution, screen_resolution),
          viewport_size = coalesce(p_viewport_size, viewport_size),
          language = coalesce(p_language, language),
          user_agent = coalesce(p_user_agent, user_agent),
          device_telemetry = coalesce(device_telemetry, '{}'::jsonb) || v_telemetry
      where id = v_session.id;

      update public.visitor_profiles
      set last_seen_at = p_now,
          visitor_cookie_hash = coalesce(visitor_cookie_hash, v_clean_cookie_hash),
          ip_address = coalesce(p_ip_address, ip_address),
          total_pageviews = total_pageviews + 1,
          last_country = coalesce(p_country, last_country),
          last_country_code = coalesce(p_country_code, last_country_code),
          last_region = coalesce(p_region, last_region),
          last_city = coalesce(p_city, last_city),
          last_postal_code = coalesce(p_postal_code, last_postal_code),
          last_latitude = coalesce(p_latitude, last_latitude),
          last_longitude = coalesce(p_longitude, last_longitude),
          last_timezone = coalesce(p_timezone, last_timezone),
          last_device_type = coalesce(p_device_type, last_device_type),
          last_os_name = coalesce(p_os_name, last_os_name),
          last_browser_name = coalesce(p_browser_name, last_browser_name),
          last_screen_resolution = coalesce(p_screen_resolution, last_screen_resolution),
          last_language = coalesce(p_language, last_language),
          last_user_agent = coalesce(p_user_agent, last_user_agent),
          device_telemetry = coalesce(device_telemetry, '{}'::jsonb) || v_telemetry
      where id = v_profile.id;
    else
      v_is_returning_visit := true;

      insert into public.visitor_sessions (
        visitor_id, ip_hash, visitor_cookie_hash, ip_address,
        started_at, last_activity_at, visit_date_ist, is_returning_visit, pageviews_count,
        entry_path, exit_path, visited_url, route_query, hostname,
        referrer_url, referrer_domain, source_category, source_name, is_ai_referral, ai_provider,
        utm_source, utm_medium, utm_campaign, utm_term, utm_content,
        country, country_code, region, city, postal_code, latitude, longitude, timezone,
        device_type, os_name, os_version, browser_name, browser_version,
        screen_resolution, viewport_size, language, user_agent, device_telemetry
      )
      values (
        v_profile.id, p_ip_hash, v_clean_cookie_hash, p_ip_address,
        p_now, p_now, p_visit_date_ist, true, 1,
        p_path, p_path, p_visited_url, p_route_query, p_hostname,
        p_referrer_url, p_referrer_domain, p_source_category, p_source_name, p_is_ai_referral, p_ai_provider,
        p_utm_source, p_utm_medium, p_utm_campaign, p_utm_term, p_utm_content,
        p_country, p_country_code, p_region, p_city, p_postal_code, p_latitude, p_longitude, p_timezone,
        p_device_type, p_os_name, p_os_version, p_browser_name, p_browser_version,
        p_screen_resolution, p_viewport_size, p_language, p_user_agent, v_telemetry
      )
      returning id into v_session_id;

      update public.visitor_profiles
      set last_seen_at = p_now,
          visitor_cookie_hash = coalesce(visitor_cookie_hash, v_clean_cookie_hash),
          ip_address = coalesce(p_ip_address, ip_address),
          visit_count = visit_count + 1,
          total_pageviews = total_pageviews + 1,
          is_returning = true,
          last_country = coalesce(p_country, last_country),
          last_country_code = coalesce(p_country_code, last_country_code),
          last_region = coalesce(p_region, last_region),
          last_city = coalesce(p_city, last_city),
          last_postal_code = coalesce(p_postal_code, last_postal_code),
          last_latitude = coalesce(p_latitude, last_latitude),
          last_longitude = coalesce(p_longitude, last_longitude),
          last_timezone = coalesce(p_timezone, last_timezone),
          last_device_type = coalesce(p_device_type, last_device_type),
          last_os_name = coalesce(p_os_name, last_os_name),
          last_browser_name = coalesce(p_browser_name, last_browser_name),
          last_screen_resolution = coalesce(p_screen_resolution, last_screen_resolution),
          last_language = coalesce(p_language, last_language),
          last_user_agent = coalesce(p_user_agent, last_user_agent),
          device_telemetry = coalesce(device_telemetry, '{}'::jsonb) || v_telemetry
      where id = v_profile.id;
    end if;
  end if;

  insert into public.visitor_pageviews (
    session_id, visitor_id, path, hostname,
    referrer_url, referrer_domain, source_category, source_name, is_ai_referral, ai_provider,
    visited_at, visit_date_ist
  )
  values (
    v_session_id, v_profile.id, p_path, p_hostname,
    p_referrer_url, p_referrer_domain, p_source_category, p_source_name, p_is_ai_referral, p_ai_provider,
    p_now, p_visit_date_ist
  );

  return pg_catalog.jsonb_build_object(
    'visitor_id', v_profile.id,
    'session_id', v_session_id,
    'is_returning', v_is_returning_visit
  );
end;
$$;

-- Unified SQL analytics aggregation RPC blending legacy `public.site_visitors` with new rich tables.
create or replace function public.get_admin_analytics_summary(
  p_from date,
  p_to date,
  p_today_ist date
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with week_window as (
    select (p_today_ist - 6)::date as week_start
  ),
  -- Deduplicate legacy `site_visitors` into 1 session per (visitor_hash, IST day)
  legacy_first_day as (
    select
      visitor_hash,
      min((visited_at at time zone 'Asia/Kolkata')::date) as first_day
    from public.site_visitors
    group by visitor_hash
  ),
  legacy_sessions_all as (
    select
      sv.visitor_hash,
      (sv.visited_at at time zone 'Asia/Kolkata')::date as visit_date_ist,
      ((sv.visited_at at time zone 'Asia/Kolkata')::date > lfd.first_day) as is_returning_visit,
      (array_agg(sv.path order by sv.visited_at asc))[1] as entry_path,
      (array_agg(sv.device_type order by sv.visited_at desc))[1] as device_type,
      (array_agg(sv.referrer order by sv.visited_at asc) filter (where sv.referrer is not null and sv.referrer <> ''))[1] as referrer_url,
      count(*)::int as pageviews_count
    from public.site_visitors sv
    join legacy_first_day lfd on lfd.visitor_hash = sv.visitor_hash
    group by sv.visitor_hash, (sv.visited_at at time zone 'Asia/Kolkata')::date, lfd.first_day
  ),
  legacy_sessions_range as (
    select
      *,
      case
        when referrer_url is null or referrer_url = '' then 'direct'
        when referrer_url ~* '(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com)' then 'ai_referral'
        when referrer_url ~* '(google\.|bing\.com|duckduckgo\.com|yahoo\.com)' then 'search'
        when referrer_url ~* '(linkedin\.com|com\.linkedin\.android|instagram\.com|facebook\.com|t\.co|x\.com|twitter\.com|whatsapp\.com|youtube\.com)' then 'social'
        else 'referral'
      end as source_category,
      case
        when referrer_url is null or referrer_url = '' then 'Direct / typed URL'
        when referrer_url ~* '(chatgpt\.com|openai\.com)' then 'ChatGPT'
        when referrer_url ~* 'perplexity\.ai' then 'Perplexity'
        when referrer_url ~* 'claude\.ai' then 'Claude'
        when referrer_url ~* 'gemini\.google\.com' then 'Google Gemini'
        when referrer_url ~* 'google\.' then 'Google'
        when referrer_url ~* 'bing\.com' then 'Bing'
        when referrer_url ~* '(linkedin\.com|com\.linkedin\.android)' then 'LinkedIn'
        when referrer_url ~* 'instagram\.com' then 'Instagram'
        when referrer_url ~* 'facebook\.com' then 'Facebook'
        else regexp_replace(regexp_replace(lower(referrer_url), '^https?://(www\.)?', ''), '/.*$', '')
      end as source_name
    from legacy_sessions_all
    where visit_date_ist >= p_from and visit_date_ist <= p_to
  ),
  legacy_pageviews_range as (
    select
      (visited_at at time zone 'Asia/Kolkata')::date as visit_date_ist,
      path
    from public.site_visitors
    where (visited_at at time zone 'Asia/Kolkata')::date >= p_from
      and (visited_at at time zone 'Asia/Kolkata')::date <= p_to
  ),
  new_sessions as (
    select *
    from public.visitor_sessions
    where is_deleted = false
      and visit_date_ist >= p_from
      and visit_date_ist <= p_to
  ),
  new_pageviews as (
    select *
    from public.visitor_pageviews
    where is_deleted = false
      and visit_date_ist >= p_from
      and visit_date_ist <= p_to
  ),
  all_crawls as (
    select
      visit_date_ist,
      path,
      bot_name,
      bot_category,
      is_live_user_fetch,
      visited_at as last_seen_at
    from public.ai_crawler_hits
    where is_deleted = false
      and visit_date_ist >= p_from
      and visit_date_ist <= p_to
  ),
  ai_crawls_only as (
    select * from all_crawls
    where bot_category in ('ai_training', 'ai_search', 'ai_live_fetch')
  ),
  other_crawls_only as (
    select * from all_crawls
    where bot_category in ('search_engine', 'social_bot')
  ),
  today_kpi as (
    select
      coalesce((select count(distinct visitor_hash)::int from legacy_sessions_all where visit_date_ist = p_today_ist), 0)
      + coalesce((select count(distinct visitor_id)::int from public.visitor_sessions where is_deleted = false and visit_date_ist = p_today_ist), 0) as visitors_today,
      coalesce((select count(*)::int from legacy_sessions_all where visit_date_ist = p_today_ist), 0)
      + coalesce((select count(*)::int from public.visitor_sessions where is_deleted = false and visit_date_ist = p_today_ist), 0) as sessions_today
  ),
  week_kpi as (
    select
      coalesce((select count(distinct visitor_hash)::int from legacy_sessions_all, week_window where visit_date_ist >= week_window.week_start and visit_date_ist <= p_today_ist), 0)
      + coalesce((select count(distinct visitor_id)::int from public.visitor_sessions, week_window where is_deleted = false and visit_date_ist >= week_window.week_start and visit_date_ist <= p_today_ist), 0) as visitors_this_week,
      coalesce((select count(*)::int from legacy_sessions_all, week_window where visit_date_ist >= week_window.week_start and visit_date_ist <= p_today_ist), 0)
      + coalesce((select count(*)::int from public.visitor_sessions, week_window where is_deleted = false and visit_date_ist >= week_window.week_start and visit_date_ist <= p_today_ist), 0) as sessions_this_week
  ),
  date_spine as (
    select gs::date as d
    from pg_catalog.generate_series(p_from, p_to, interval '1 day') as gs
  ),
  daily_visits_union as (
    select
      visit_date_ist as d,
      count(*) filter (where is_returning_visit = false)::int as new_visitors,
      count(*) filter (where is_returning_visit = true)::int as returning_visitors,
      count(*)::int as total_visits
    from legacy_sessions_range
    group by visit_date_ist
    union all
    select
      visit_date_ist as d,
      count(*) filter (where is_returning_visit = false)::int as new_visitors,
      count(*) filter (where is_returning_visit = true)::int as returning_visitors,
      count(*)::int as total_visits
    from new_sessions
    group by visit_date_ist
  ),
  daily_visits_agg as (
    select
      d,
      sum(new_visitors)::int as new_visitors,
      sum(returning_visitors)::int as returning_visitors,
      sum(total_visits)::int as total_visits
    from daily_visits_union
    group by d
  ),
  daily_pv_union as (
    select visit_date_ist as d, count(*)::int as pv from legacy_pageviews_range group by visit_date_ist
    union all
    select visit_date_ist as d, count(*)::int as pv from new_pageviews group by visit_date_ist
  ),
  daily_pv_agg as (
    select d, sum(pv)::int as pageviews from daily_pv_union group by d
  ),
  daily_ai_agg as (
    select visit_date_ist as d, count(*)::int as ai_crawls from ai_crawls_only group by visit_date_ist
  ),
  daily_joined as (
    select
      to_char(ds.d, 'YYYY-MM-DD') as date,
      coalesce(dv.new_visitors, 0)::int as new_visitors,
      coalesce(dv.returning_visitors, 0)::int as returning_visitors,
      coalesce(dv.total_visits, 0)::int as total_visits,
      coalesce(dp.pageviews, 0)::int as pageviews,
      coalesce(da.ai_crawls, 0)::int as ai_crawls
    from date_spine ds
    left join daily_visits_agg dv on dv.d = ds.d
    left join daily_pv_agg dp on dp.d = ds.d
    left join daily_ai_agg da on da.d = ds.d
    order by ds.d asc
  ),
  session_totals as (
    select
      (coalesce((select count(*)::int from legacy_sessions_range), 0) + coalesce((select count(*)::int from new_sessions), 0))::int as total_visits,
      (coalesce((select count(*) filter (where is_returning_visit = false)::int from legacy_sessions_range), 0) + coalesce((select count(*) filter (where is_returning_visit = false)::int from new_sessions), 0))::int as new_visits,
      (coalesce((select count(*) filter (where is_returning_visit = true)::int from legacy_sessions_range), 0) + coalesce((select count(*) filter (where is_returning_visit = true)::int from new_sessions), 0))::int as returning_visits,
      (coalesce((select count(distinct visitor_hash)::int from legacy_sessions_range), 0) + coalesce((select count(distinct visitor_id)::int from new_sessions), 0))::int as unique_visitors_in_range,
      (coalesce((select count(*) filter (where source_category = 'ai_referral')::int from legacy_sessions_range), 0) + coalesce((select count(*) filter (where is_ai_referral = true)::int from new_sessions), 0))::int as came_from_ai
  ),
  pv_totals as (
    select (
      coalesce((select count(*)::int from legacy_pageviews_range), 0)
      + coalesce((select count(*)::int from new_pageviews), 0)
    )::int as total_pageviews
  ),
  crawl_totals as (
    select
      coalesce((select count(*)::int from ai_crawls_only), 0)::int as ai_crawls,
      coalesce((select count(*)::int from ai_crawls_only where is_live_user_fetch = true), 0)::int as ai_live_fetches,
      coalesce((select count(*)::int from ai_crawls_only where path = '/llms.txt'), 0)::int as llms_txt_reads,
      coalesce((select count(*)::int from other_crawls_only where bot_category = 'search_engine'), 0)::int as search_engine_crawls
  ),
  ranked_sources as (
    select label, sublabel, sum(cnt)::int as count
    from (
      select source_name as label, source_category as sublabel, count(*)::int as cnt
      from legacy_sessions_range
      group by source_name, source_category
      union all
      select source_name as label, source_category as sublabel, count(*)::int as cnt
      from new_sessions
      group by source_name, source_category
    ) t
    group by label, sublabel
    order by count desc, label asc
    limit 12
  ),
  ranked_ai_referrals as (
    select label, null::text as sublabel, sum(cnt)::int as count
    from (
      select source_name as label, count(*)::int as cnt
      from legacy_sessions_range
      where source_category = 'ai_referral'
      group by source_name
      union all
      select coalesce(ai_provider, source_name) as label, count(*)::int as cnt
      from new_sessions
      where is_ai_referral = true
      group by coalesce(ai_provider, source_name)
    ) t
    group by label
    order by count desc, label asc
    limit 12
  ),
  ranked_ai_landing_pages as (
    select label, null::text as sublabel, sum(cnt)::int as count
    from (
      select entry_path as label, count(*)::int as cnt
      from legacy_sessions_range
      where source_category = 'ai_referral'
      group by entry_path
      union all
      select entry_path as label, count(*)::int as cnt
      from new_sessions
      where is_ai_referral = true
      group by entry_path
    ) t
    group by label
    order by count desc, label asc
    limit 12
  ),
  ranked_ai_bots as (
    select
      bot_name,
      (array_agg(bot_category order by last_seen_at desc))[1] as bot_category,
      bool_or(is_live_user_fetch) as is_live_user_fetch,
      count(*)::int as count,
      max(last_seen_at) as last_seen_at
    from ai_crawls_only
    group by bot_name
    order by count desc, bot_name asc
    limit 15
  ),
  ranked_other_bots as (
    select
      bot_name,
      (array_agg(bot_category order by last_seen_at desc))[1] as bot_category,
      false as is_live_user_fetch,
      count(*)::int as count,
      max(last_seen_at) as last_seen_at
    from other_crawls_only
    group by bot_name
    order by count desc, bot_name asc
    limit 12
  ),
  ranked_ai_top_pages as (
    select path as label, null::text as sublabel, count(*)::int as count
    from ai_crawls_only
    group by path
    order by count desc, path asc
    limit 12
  ),
  ranked_pages as (
    select label, null::text as sublabel, sum(cnt)::int as count
    from (
      select path as label, count(*)::int as cnt from legacy_pageviews_range group by path
      union all
      select path as label, count(*)::int as cnt from new_pageviews group by path
    ) t
    group by label
    order by count desc, label asc
    limit 12
  ),
  ranked_hostnames as (
    select label, null::text as sublabel, sum(cnt)::int as count
    from (
      select 'strike.mohitkumawat.in'::text as label, count(*)::int as cnt from legacy_pageviews_range having count(*) > 0
      union all
      select coalesce(nullif(hostname, ''), 'strike.mohitkumawat.in') as label, count(*)::int as cnt
      from new_pageviews
      group by coalesce(nullif(hostname, ''), 'strike.mohitkumawat.in')
    ) t
    group by label
    order by count desc, label asc
    limit 12
  ),
  ranked_referrers as (
    select label, sublabel, sum(cnt)::int as count
    from (
      select
        regexp_replace(regexp_replace(lower(referrer_url), '^https?://(www\.)?', ''), '/.*$', '') as label,
        source_category as sublabel,
        count(*)::int as cnt
      from legacy_sessions_range
      where referrer_url is not null and referrer_url <> ''
      group by 1, 2
      union all
      select referrer_domain as label, source_category as sublabel, count(*)::int as cnt
      from new_sessions
      where referrer_domain is not null and referrer_domain <> ''
      group by referrer_domain, source_category
    ) t
    where label is not null and label <> ''
    group by label, sublabel
    order by count desc, label asc
    limit 12
  ),
  ranked_utm_campaigns as (
    select
      concat_ws(' / ', nullif(utm_source, ''), nullif(utm_medium, ''), nullif(utm_campaign, '')) as label,
      null::text as sublabel,
      count(*)::int as count
    from new_sessions
    where utm_source is not null or utm_medium is not null or utm_campaign is not null
    group by 1
    order by count desc, label asc
    limit 12
  ),
  ranked_countries as (
    select
      coalesce(nullif(country, ''), 'Unknown') as label,
      country_code as sublabel,
      count(*)::int as count
    from new_sessions
    group by coalesce(nullif(country, ''), 'Unknown'), country_code
    order by count desc, label asc
    limit 12
  ),
  ranked_locations as (
    select
      concat_ws(', ', nullif(city, ''), nullif(region, ''), nullif(country, '')) as label,
      country_code as sublabel,
      count(*)::int as count
    from new_sessions
    where city is not null or region is not null or country is not null
    group by 1, country_code
    order by count desc, label asc
    limit 12
  ),
  ranked_devices as (
    select label, null::text as sublabel, sum(cnt)::int as count
    from (
      select
        case lower(coalesce(device_type, 'unknown'))
          when 'desktop' then 'Desktop'
          when 'mobile' then 'Mobile'
          when 'tablet' then 'Tablet'
          else 'Unknown'
        end as label,
        count(*)::int as cnt
      from legacy_sessions_range
      group by 1
      union all
      select
        case lower(coalesce(device_type, 'unknown'))
          when 'desktop' then 'Desktop'
          when 'mobile' then 'Mobile'
          when 'tablet' then 'Tablet'
          else 'Unknown'
        end as label,
        count(*)::int as cnt
      from new_sessions
      group by 1
    ) t
    group by label
    order by count desc, label asc
    limit 10
  ),
  ranked_browsers as (
    select
      coalesce(nullif(browser_name, ''), 'Unknown') as label,
      null::text as sublabel,
      count(*)::int as count
    from new_sessions
    group by 1
    order by count desc, label asc
    limit 10
  ),
  ranked_os as (
    select
      coalesce(nullif(os_name, ''), 'Unknown') as label,
      null::text as sublabel,
      count(*)::int as count
    from new_sessions
    group by 1
    order by count desc, label asc
    limit 10
  )
  select pg_catalog.jsonb_build_object(
    'kpis', pg_catalog.jsonb_build_object(
      'visitors_today', coalesce((select visitors_today from today_kpi), 0),
      'sessions_today', coalesce((select sessions_today from today_kpi), 0),
      'visitors_this_week', coalesce((select visitors_this_week from week_kpi), 0),
      'sessions_this_week', coalesce((select sessions_this_week from week_kpi), 0),
      'came_from_ai', coalesce((select came_from_ai from session_totals), 0),
      'ai_crawls', coalesce((select ai_crawls from crawl_totals), 0),
      'ai_live_fetches', coalesce((select ai_live_fetches from crawl_totals), 0),
      'llms_txt_reads', coalesce((select llms_txt_reads from crawl_totals), 0),
      'search_engine_crawls', coalesce((select search_engine_crawls from crawl_totals), 0),
      'total_pageviews', coalesce((select total_pageviews from pv_totals), 0),
      'unique_visitors_in_range', coalesce((select unique_visitors_in_range from session_totals), 0)
    ),
    'new_vs_returning', pg_catalog.jsonb_build_object(
      'total_visits', coalesce((select total_visits from session_totals), 0),
      'new_visits', coalesce((select new_visits from session_totals), 0),
      'returning_visits', coalesce((select returning_visits from session_totals), 0)
    ),
    'peak_daily_visits', coalesce((select max(total_visits) from daily_joined), 0),
    'daily_series', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'date', d.date,
          'new_visitors', d.new_visitors,
          'returning_visitors', d.returning_visitors,
          'total_visits', d.total_visits,
          'pageviews', d.pageviews,
          'ai_crawls', d.ai_crawls
        )
        order by d.date asc
      )
      from daily_joined d
    ), '[]'::jsonb),
    'traffic_sources', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', r.label, 'sublabel', r.sublabel, 'count', r.count) order by r.count desc, r.label asc)
      from ranked_sources r
    ), '[]'::jsonb),
    'ai_referrals', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', r.label, 'sublabel', r.sublabel, 'count', r.count) order by r.count desc, r.label asc)
      from ranked_ai_referrals r
    ), '[]'::jsonb),
    'ai_landing_pages', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', r.label, 'sublabel', r.sublabel, 'count', r.count) order by r.count desc, r.label asc)
      from ranked_ai_landing_pages r
    ), '[]'::jsonb),
    'ai_bots', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'bot_name', b.bot_name,
          'bot_category', b.bot_category,
          'is_live_user_fetch', b.is_live_user_fetch,
          'count', b.count,
          'last_seen_at', b.last_seen_at
        )
        order by b.count desc, b.bot_name asc
      )
      from ranked_ai_bots b
    ), '[]'::jsonb),
    'other_bots', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'bot_name', b.bot_name,
          'bot_category', b.bot_category,
          'is_live_user_fetch', b.is_live_user_fetch,
          'count', b.count,
          'last_seen_at', b.last_seen_at
        )
        order by b.count desc, b.bot_name asc
      )
      from ranked_other_bots b
    ), '[]'::jsonb),
    'ai_top_pages', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', r.label, 'sublabel', r.sublabel, 'count', r.count) order by r.count desc, r.label asc)
      from ranked_ai_top_pages r
    ), '[]'::jsonb),
    'pages', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', r.label, 'sublabel', r.sublabel, 'count', r.count) order by r.count desc, r.label asc)
      from ranked_pages r
    ), '[]'::jsonb),
    'hostnames', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', r.label, 'sublabel', r.sublabel, 'count', r.count) order by r.count desc, r.label asc)
      from ranked_hostnames r
    ), '[]'::jsonb),
    'referrers', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', r.label, 'sublabel', r.sublabel, 'count', r.count) order by r.count desc, r.label asc)
      from ranked_referrers r
    ), '[]'::jsonb),
    'utm_campaigns', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', r.label, 'sublabel', r.sublabel, 'count', r.count) order by r.count desc, r.label asc)
      from ranked_utm_campaigns r
    ), '[]'::jsonb),
    'countries', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', r.label, 'sublabel', r.sublabel, 'count', r.count) order by r.count desc, r.label asc)
      from ranked_countries r
    ), '[]'::jsonb),
    'locations', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', r.label, 'sublabel', r.sublabel, 'count', r.count) order by r.count desc, r.label asc)
      from ranked_locations r
    ), '[]'::jsonb),
    'devices', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', r.label, 'sublabel', r.sublabel, 'count', r.count) order by r.count desc, r.label asc)
      from ranked_devices r
    ), '[]'::jsonb),
    'browsers', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', r.label, 'sublabel', r.sublabel, 'count', r.count) order by r.count desc, r.label asc)
      from ranked_browsers r
    ), '[]'::jsonb),
    'operating_systems', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', r.label, 'sublabel', r.sublabel, 'count', r.count) order by r.count desc, r.label asc)
      from ranked_os r
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.record_visitor_analytics_event(
  text, text, text, date, timestamptz, bigint,
  text, text, text, text, text, text, text, text, boolean, text,
  text, text, text, text, text,
  text, text, text, text, text, double precision, double precision, text,
  text, text, text, text, text, text, text, text, text, jsonb
) from public, anon, authenticated;
grant execute on function public.record_visitor_analytics_event(
  text, text, text, date, timestamptz, bigint,
  text, text, text, text, text, text, text, text, boolean, text,
  text, text, text, text, text,
  text, text, text, text, text, double precision, double precision, text,
  text, text, text, text, text, text, text, text, text, jsonb
) to service_role;

revoke all on function public.get_admin_analytics_summary(date, date, date) from public, anon, authenticated;
grant execute on function public.get_admin_analytics_summary(date, date, date) to service_role;
