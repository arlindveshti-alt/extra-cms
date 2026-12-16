begin;
-- Keep retired profiles attached to Auth; deactivate instead of deleting.
revoke delete on public.profiles from authenticated;
create table extra_cms_private.cms_agent_password_audit(
 id bigint generated always as identity primary key,
 actor_id uuid not null,
 target_id uuid not null,
 requested_at timestamptz not null default now(),
 finished_at timestamptz,
 status text not null default 'started' check(status in ('started','success','failed','session_pending'))
);
alter table extra_cms_private.cms_agent_password_audit enable row level security;
revoke all on extra_cms_private.cms_agent_password_audit from public,anon,authenticated;
create index on extra_cms_private.cms_agent_password_audit(target_id,requested_at desc);
create function public.cms_claim_agent_password(p_actor uuid,p_session text,p_target uuid)
returns bigint language plpgsql security definer set search_path='' as $$
declare audit bigint;
begin
 if not public.cms_live_recovery_admin(p_actor,p_session) or p_actor=p_target
    or not exists(select 1 from public.profiles p join auth.users u on u.id=p.id
      where p.id=p_target and p.role='agent' and lower(p.email)=lower(u.email)
        and u.deleted_at is null and u.email_confirmed_at is not null)
 then raise insufficient_privilege; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('extra-cms-mfa-recovery:'||p_target::text,0));
 if exists(select 1 from extra_cms_private.cms_agent_password_audit
   where target_id=p_target and requested_at>now()-interval '1 minute')
   or exists(select 1 from public.cms_mfa_recovery_audit where target_id=p_target
     and status='started' and requested_at>now()-interval '5 minutes')
 then return null; end if;
 insert into extra_cms_private.cms_agent_password_audit(actor_id,target_id)
 values(p_actor,p_target) returning id into audit;
 return audit;
end$$;
create function public.cms_finish_agent_password(p_id bigint,p_updated boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare affected text;
begin
 update extra_cms_private.cms_agent_password_audit a
 set finished_at=now(),status=case when p_updated is not true then 'failed'
    when exists(select 1 from auth.sessions s where s.user_id=a.target_id
      and s.created_at<=a.requested_at and (s.not_after is null or s.not_after>now()))
    then 'session_pending' else 'success' end
 where id=p_id and status='started' returning a.status into affected;
 return coalesce(affected='success',false);
end$$;
revoke all on function public.cms_claim_agent_password(uuid,text,uuid),public.cms_finish_agent_password(bigint,boolean) from public,anon,authenticated;
grant execute on function public.cms_claim_agent_password(uuid,text,uuid),public.cms_finish_agent_password(bigint,boolean) to service_role;
commit;
