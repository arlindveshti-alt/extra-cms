begin;
-- Require a live Supabase session for private CRM data and AAL2 when enrolled.
create or replace function extra_cms_private.actor_role() returns text
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p
    where p.id=(select auth.uid()) and p.is_active
      and exists(select 1 from auth.sessions s
        where s.user_id=p.id and s.id::text=(select auth.jwt()->>'session_id')
          and (s.not_after is null or s.not_after>now()))
      and ((select auth.jwt()->>'aal')='aal2' or not exists(
        select 1 from auth.mfa_factors mf where mf.user_id=p.id and mf.status='verified'));
$$;
-- Keep previously granted EXECUTE on actor_role; no raw session or factor data is exposed.
create table public.cms_mfa_recovery_audit(
 id bigint generated always as identity primary key,
 actor_id uuid not null,
 target_id uuid not null,
 requested_at timestamptz not null default now(),
 completed_at timestamptz,
 status text not null default 'started' check(status in ('started','sent','failed_after_lock','failed_before_lock')),
 reason text not null check(char_length(reason) between 10 and 240)
);
alter table public.cms_mfa_recovery_audit enable row level security;
revoke all on public.cms_mfa_recovery_audit from public,anon,authenticated;
grant select,insert,update on public.cms_mfa_recovery_audit to service_role;
grant usage on sequence public.cms_mfa_recovery_audit_id_seq to service_role;
create index cms_mfa_recovery_target_requested on public.cms_mfa_recovery_audit(target_id,requested_at desc);
-- Let the server confirm that the caller's JWT still refers to a live session.
create function public.cms_live_recovery_admin(caller uuid, sess text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles p join auth.sessions s on s.user_id=p.id
    where p.id=caller and p.role='admin' and p.is_active and s.id::text=sess
      and (s.not_after is null or s.not_after>now()))
$$;
revoke all on function public.cms_live_recovery_admin(uuid,text) from public,anon,authenticated;
grant execute on function public.cms_live_recovery_admin(uuid,text) to service_role;
commit;
