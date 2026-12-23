-- =========================================================================
-- Strike V2 Core Schema Migration
-- Adds RBAC (super_admin/admin/user), 7-Day Free Trial & AI Credit Ledger,
-- Resend.com 2FA OTP & Sessions, Top Notice Board, Client App Inbox,
-- Real Visitor Tracking, Audit/Change Logs, Company Settings, and RLS.
-- =========================================================================

create extension if not exists pgcrypto;

-- 1. user_profiles (RBAC, profile metadata, and login tracking)
create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null,
  role text not null default 'user' check (role in ('user', 'admin', 'super_admin')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists user_profiles_email_lower_idx
  on public.user_profiles (lower(email));
create index if not exists user_profiles_role_idx
  on public.user_profiles (role, status);

-- 2. plan_configs (Admin-editable Free Trial & upcoming paid plan configs)
create table if not exists public.plan_configs (
  code text primary key,
  name text not null,
  billing_cycle text not null check (billing_cycle in ('trial', 'monthly', 'quarterly', 'yearly')),
  duration_days integer not null check (duration_days > 0),
  ai_credit_limit integer not null check (ai_credit_limit >= 0),
  whatsapp_alert_limit integer not null check (whatsapp_alert_limit >= 0),
  daily_ai_cap integer not null check (daily_ai_cap > 0),
  max_mailboxes integer not null default 2 check (max_mailboxes > 0),
  is_active boolean not null default true,
  is_coming_soon boolean not null default false,
  price_display text not null default 'Pricing Coming Soon',
  updated_at timestamptz not null default now()
);

-- Seed generous 7-Day Free Trial + upcoming paid tiers ("Pricing Coming Soon")
insert into public.plan_configs (
  code, name, billing_cycle, duration_days, ai_credit_limit,
  whatsapp_alert_limit, daily_ai_cap, max_mailboxes, is_active, is_coming_soon, price_display
) values
  ('free_trial_7d', '7-Day Free Trial', 'trial', 7, 150, 100, 35, 2, true, false, 'Free for 7 Days'),
  ('pro_monthly', 'Monthly Plan', 'monthly', 30, 600, 500, 80, 5, false, true, 'Pricing Coming Soon'),
  ('pro_quarterly', 'Quarterly Plan', 'quarterly', 90, 2000, 1600, 100, 5, false, true, 'Pricing Coming Soon'),
  ('pro_yearly', 'Yearly Plan', 'yearly', 365, 9000, 7500, 120, 10, false, true, 'Pricing Coming Soon')
on conflict (code) do nothing;

-- 3. user_subscriptions (Active trial/subscription & live usage counters)
create table if not exists public.user_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  plan_code text not null references public.plan_configs(code),
  status text not null default 'active' check (status in ('active', 'expired', 'cancelled')),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ai_credits_allocated integer not null default 150 check (ai_credits_allocated >= 0),
  ai_credits_used integer not null default 0 check (ai_credits_used >= 0),
  whatsapp_alerts_allocated integer not null default 100 check (whatsapp_alerts_allocated >= 0),
  whatsapp_alerts_used integer not null default 0 check (whatsapp_alerts_used >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_subscriptions_status_expires_idx
  on public.user_subscriptions (status, expires_at);

-- 4. ai_credit_ledger (Immutable AI credit deductions & admin grants)
create table if not exists public.ai_credit_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  message_id uuid references public.email_messages(id) on delete set null,
  delta integer not null,
  reason text not null,
  balance_after integer not null check (balance_after >= 0),
  created_at timestamptz not null default now()
);

create index if not exists ai_credit_ledger_user_created_idx
  on public.ai_credit_ledger (user_id, created_at desc);

-- 5. admin_otp_challenges (Hashed 6-digit Resend.com 2FA OTP challenges)
create table if not exists public.admin_otp_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  otp_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 5,
  consumed_at timestamptz,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists admin_otp_challenges_user_created_idx
  on public.admin_otp_challenges (user_id, created_at desc);

-- 6. admin_2fa_sessions (Verified elevated admin 2FA sessions)
create table if not exists public.admin_2fa_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  ip_address text,
  created_at timestamptz not null default now()
);

create index if not exists admin_2fa_sessions_user_expires_idx
  on public.admin_2fa_sessions (user_id, expires_at desc);

-- 7. site_notices (Top thin-strip bulletin board managed by Admin/Super Admin)
create table if not exists public.site_notices (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null,
  level text not null default 'info' check (level in ('info', 'warning', 'maintenance')),
  cta_label text,
  cta_url text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists site_notices_active_window_idx
  on public.site_notices (is_active, starts_at desc);

-- 8. user_notifications (Client App Inbox: maintenance, plan reminders, offers)
create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null default 'system' check (type in ('maintenance', 'plan', 'offer', 'system')),
  title text not null,
  body text not null,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists user_notifications_user_read_idx
  on public.user_notifications (user_id, is_read, created_at desc);

-- 9. site_visitors (Real server-recorded visitor analytics with timestamps)
create table if not exists public.site_visitors (
  id uuid primary key default gen_random_uuid(),
  visitor_hash text not null,
  path text not null,
  referrer text,
  device_type text not null default 'unknown' check (device_type in ('mobile', 'tablet', 'desktop', 'unknown')),
  visited_at timestamptz not null default now()
);

create index if not exists site_visitors_visited_idx
  on public.site_visitors (visited_at desc);
create index if not exists site_visitors_hash_visited_idx
  on public.site_visitors (visitor_hash, visited_at desc);

-- 10. audit_logs (Immutable security & moderation audit trail)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text,
  actor_role text not null default 'system' check (actor_role in ('user', 'admin', 'super_admin', 'system')),
  action text not null,
  target_type text not null,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  ip_address text,
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_created_idx
  on public.audit_logs (created_at desc);
create index if not exists audit_logs_actor_idx
  on public.audit_logs (actor_id, created_at desc);

-- 11. change_logs (Product release & version history)
create table if not exists public.change_logs (
  id uuid primary key default gen_random_uuid(),
  version text not null,
  title text not null,
  public_notes text not null,
  internal_notes text,
  published_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);

create index if not exists change_logs_published_idx
  on public.change_logs (published_at desc);

-- 12. company_settings (Singleton company profile & global maintenance switch)
create table if not exists public.company_settings (
  id text primary key default 'default' check (id = 'default'),
  company_name text not null default 'Strike',
  support_email text not null default 'mohitkumawatwork@gmail.com',
  privacy_url text not null default '/privacy',
  terms_url text not null default '/terms',
  maintenance_mode boolean not null default false,
  maintenance_message text,
  admin_2fa_enabled boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.company_settings (id, company_name, support_email)
values ('default', 'Strike', 'mohitkumawatwork@gmail.com')
on conflict (id) do nothing;

-- =========================================================================
-- Auto-Provision Profile + 7-Day Free Trial Trigger on New User Signup
-- =========================================================================
create or replace function public.strike_provision_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan public.plan_configs%rowtype;
  v_role text;
begin
  v_role := case
    when lower(coalesce(new.email, '')) = 'mohitkumawatwork@gmail.com' then 'super_admin'
    else 'user'
  end;

  insert into public.user_profiles (user_id, full_name, email, role, status)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    coalesce(new.email, ''),
    v_role,
    'active'
  )
  on conflict (user_id) do nothing;

  select * into v_plan from public.plan_configs where code = 'free_trial_7d';

  if found then
    insert into public.user_subscriptions (
      user_id, plan_code, status, starts_at, expires_at,
      ai_credits_allocated, ai_credits_used,
      whatsapp_alerts_allocated, whatsapp_alerts_used
    ) values (
      new.id,
      v_plan.code,
      'active',
      now(),
      now() + make_interval(days => v_plan.duration_days),
      v_plan.ai_credit_limit,
      0,
      v_plan.whatsapp_alert_limit,
      0
    )
    on conflict (user_id) do nothing;
  end if;

  insert into public.user_notifications (user_id, type, title, body)
  values (
    new.id,
    'plan',
    'Welcome to your 7-Day Free Trial',
    'Your account is active with 150 Smart Summary credits and 100 WhatsApp alerts for the next 7 days. Connect your Gmail account to get started.'
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_strike_v2 on auth.users;
create trigger on_auth_user_created_strike_v2
  after insert on auth.users
  for each row execute function public.strike_provision_new_user();

-- Backfill profiles & trials for any pre-existing auth.users rows
insert into public.user_profiles (user_id, full_name, email, role, status)
select
  u.id,
  coalesce(u.raw_user_meta_data->>'full_name', split_part(coalesce(u.email, ''), '@', 1)),
  coalesce(u.email, ''),
  case when lower(coalesce(u.email, '')) = 'mohitkumawatwork@gmail.com' then 'super_admin' else 'user' end,
  'active'
from auth.users u
on conflict (user_id) do update
set role = case
  when lower(public.user_profiles.email) = 'mohitkumawatwork@gmail.com' then 'super_admin'
  else public.user_profiles.role
end;

insert into public.user_subscriptions (
  user_id, plan_code, status, starts_at, expires_at,
  ai_credits_allocated, ai_credits_used,
  whatsapp_alerts_allocated, whatsapp_alerts_used
)
select
  u.id,
  p.code,
  'active',
  now(),
  now() + make_interval(days => p.duration_days),
  p.ai_credit_limit,
  0,
  p.whatsapp_alert_limit,
  0
from auth.users u
cross join public.plan_configs p
where p.code = 'free_trial_7d'
on conflict (user_id) do nothing;

-- =========================================================================
-- Row-Level Security (Strict Isolation for Users; Admin Ops via Service Role)
-- =========================================================================
alter table public.user_profiles enable row level security;
alter table public.plan_configs enable row level security;
alter table public.user_subscriptions enable row level security;
alter table public.ai_credit_ledger enable row level security;
alter table public.admin_otp_challenges enable row level security;
alter table public.admin_2fa_sessions enable row level security;
alter table public.site_notices enable row level security;
alter table public.user_notifications enable row level security;
alter table public.site_visitors enable row level security;
alter table public.audit_logs enable row level security;
alter table public.change_logs enable row level security;
alter table public.company_settings enable row level security;

-- user_profiles: users can read their own profile only (role changes are server-only)
drop policy if exists "Users read own profile" on public.user_profiles;
create policy "Users read own profile"
  on public.user_profiles for select to authenticated
  using (user_id = auth.uid());

-- plan_configs: readable by authenticated & anon for /pricing page
drop policy if exists "Public can read plan configs" on public.plan_configs;
create policy "Public can read plan configs"
  on public.plan_configs for select to anon, authenticated
  using (true);

-- user_subscriptions: users read their own subscription only
drop policy if exists "Users read own subscription" on public.user_subscriptions;
create policy "Users read own subscription"
  on public.user_subscriptions for select to authenticated
  using (user_id = auth.uid());

-- ai_credit_ledger: users read their own ledger only
drop policy if exists "Users read own credit ledger" on public.ai_credit_ledger;
create policy "Users read own credit ledger"
  on public.ai_credit_ledger for select to authenticated
  using (user_id = auth.uid());

-- site_notices: everyone can read currently active notices for the top strip
drop policy if exists "Public can read active notices" on public.site_notices;
create policy "Public can read active notices"
  on public.site_notices for select to anon, authenticated
  using (is_active = true and starts_at <= now() and (ends_at is null or ends_at >= now()));

-- user_notifications: users read and mark read their own App Inbox items
drop policy if exists "Users read own notifications" on public.user_notifications;
create policy "Users read own notifications"
  on public.user_notifications for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Users mark own notifications read" on public.user_notifications;
create policy "Users mark own notifications read"
  on public.user_notifications for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- company_settings: public read for brand/support/maintenance check
drop policy if exists "Public can read company settings" on public.company_settings;
create policy "Public can read company settings"
  on public.company_settings for select to anon, authenticated
  using (true);

-- change_logs: public read for release notes
drop policy if exists "Public can read change logs" on public.change_logs;
create policy "Public can read change logs"
  on public.change_logs for select to anon, authenticated
  using (true);

-- Note: admin_otp_challenges, admin_2fa_sessions, site_visitors, and audit_logs
-- intentionally have NO anon/authenticated policies (service-role only via server routes).

-- Persist real AI input/output tokens in ai_results inside strike_finish_job for live expense tracking
create or replace function public.strike_finish_job(p_job uuid, p_owner uuid, p_result jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare j public.processing_jobs; m public.email_messages; a jsonb; s jsonb; d jsonb;
begin
 select * into strict j from public.processing_jobs where id=p_job for update;
 if j.status<>'running' or j.lease_owner is distinct from p_owner or j.lease_expires_at<now() then raise exception 'JOB_LEASE_LOST'; end if;
 select * into strict m from public.email_messages where id=j.message_id;
 a:=p_result->'ai'; s:=p_result->'summary'; d:=p_result->'delivery';
 if a is not null and a<>'null'::jsonb then
 insert into public.ai_results(message_id,category,importance,confidence,reason,model,prompt_version,input_tokens,output_tokens)
 values(
   m.id,
   a->>'category',
   (a->>'importance')::numeric,
   (a->>'confidence')::numeric,
   a->>'reason',
   a->>'model',
   a->>'prompt_version',
   coalesce(nullif(a->>'inputTokens','')::integer, nullif(a->>'input_tokens','')::integer, 0),
   coalesce(nullif(a->>'outputTokens','')::integer, nullif(a->>'output_tokens','')::integer, 0)
 )
 on conflict(message_id) do nothing;
 end if;
 if s is not null and s<>'null'::jsonb then
 insert into public.summaries(message_id,summary_text,extracted_items,model,prompt_version)
 values(m.id,s->>'summary_text',coalesce(s->'extracted_items','[]'),s->>'model',s->>'prompt_version') on conflict(message_id) do nothing;
 end if;
 if d is not null and d<>'null'::jsonb then
 insert into public.delivery_outbox(message_id,user_id,destination,payload) values(m.id,m.user_id,d->>'destination',d->'payload') on conflict(message_id) do nothing;
 end if;
 if p_result->>'messageStatus' is not null then
 update public.email_messages set processing_status=p_result->>'messageStatus' where id=m.id and processing_status<>'DELIVERED';
 end if;
 update public.processing_jobs set status='completed',result=p_result,completed_at=now(),lease_owner=null,lease_expires_at=null,error_code=null,error_message=null where id=j.id;
 if p_result->>'nextStage' is not null then
 insert into public.processing_jobs(message_id,stage) values(m.id,p_result->>'nextStage') on conflict(message_id,stage) do nothing;
 end if;
end $$;
