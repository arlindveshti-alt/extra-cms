begin;
create table extra_cms_private.cms_mfa_rollout (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false
);
alter table extra_cms_private.cms_mfa_rollout enable row level security;
insert into extra_cms_private.cms_mfa_rollout(singleton) values(true);
revoke all on extra_cms_private.cms_mfa_rollout from public,anon,authenticated;
create function public.cms_mfa_rollout_ready() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select enabled from extra_cms_private.cms_mfa_rollout where singleton),false)
$$;
revoke all on function public.cms_mfa_rollout_ready() from public,anon;
grant execute on function public.cms_mfa_rollout_ready() to authenticated,service_role;
-- Require a live Supabase session for private CRM data and AAL2 when enrolled.
create or replace function extra_cms_private.actor_role() returns text
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p
    where p.id=(select auth.uid()) and p.is_active
      and (not public.cms_mfa_rollout_ready() or (
        exists(select 1 from auth.sessions s
          where s.user_id=p.id and s.id::text=(select auth.jwt()->>'session_id')
            and (s.not_after is null or s.not_after>now()))
        and ((select auth.jwt()->>'aal')='aal2' or not exists(
          select 1 from auth.mfa_factors mf where mf.user_id=p.id and mf.status='verified'))
      ));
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
  select public.cms_mfa_rollout_ready() and exists(select 1 from public.profiles p join auth.sessions s on s.user_id=p.id
    where p.id=caller and p.role='admin' and p.is_active and s.id::text=sess
      and (s.not_after is null or s.not_after>now()))
$$;
revoke all on function public.cms_live_recovery_admin(uuid,text) from public,anon,authenticated;
grant execute on function public.cms_live_recovery_admin(uuid,text) to service_role;
create function public.cms_claim_mfa_recovery(p_actor uuid,p_session text,p_target uuid,p_reason text) returns bigint
language plpgsql security definer set search_path='' as $$
declare requested bigint;
begin
 if not public.cms_live_recovery_admin(p_actor,p_session) or p_actor=p_target or not exists(
  select 1 from public.profiles p join auth.users u on u.id=p.id
  where p.id=p_target and p.is_active and p.role='agent' and u.email_confirmed_at is not null
    and lower(u.email)=lower(p.email)
 ) then raise insufficient_privilege; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('extra-cms-mfa-recovery:'||p_target::text,0));
 if exists (select 1 from public.cms_mfa_recovery_audit where target_id=p_target and requested_at>now()-interval '10 minutes') then
   return null;
 end if;
 insert into public.cms_mfa_recovery_audit(actor_id,target_id,reason)
  values(p_actor,p_target,p_reason) returning id into requested;
 return requested;
end$$;
revoke all on function public.cms_claim_mfa_recovery(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.cms_claim_mfa_recovery(uuid,text,uuid,text) to service_role;
create function public.cms_mfa_recovery_sessions_gone(p_audit bigint,p_target uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.cms_mfa_recovery_audit where id=p_audit and target_id=p_target and status='started')
 and not exists(select 1 from auth.sessions where user_id=p_target and (not_after is null or not_after>now()))
$$;
revoke all on function public.cms_mfa_recovery_sessions_gone(bigint,uuid) from public,anon,authenticated;
grant execute on function public.cms_mfa_recovery_sessions_gone(bigint,uuid) to service_role;
commit;
