begin;
create table extra_cms_private.cms_calendar_pilot(
 owner_id uuid primary key references auth.users(id) on delete cascade
);
create table extra_cms_private.cms_calendar_subscriptions(
 owner_id uuid not null references auth.users(id) on delete cascade,
 provider text not null check(provider in ('google','apple')),
 token_hash text not null unique check(token_hash ~ '^[a-f0-9]{64}$'),
 salt uuid not null default gen_random_uuid(),
 created_at timestamptz not null default now(),
 primary key(owner_id,provider)
);
alter table extra_cms_private.cms_calendar_pilot enable row level security;
alter table extra_cms_private.cms_calendar_subscriptions enable row level security;
revoke all on extra_cms_private.cms_calendar_pilot,extra_cms_private.cms_calendar_subscriptions from public,anon,authenticated;

create function public.cms_calendar_settings(p_action text default 'status',p_provider text default null,p_hash text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if extra_cms_private.actor_role() not in ('agent','manager','admin')
   or extra_cms_private.actor_role() is null
   or not exists(select 1 from extra_cms_private.cms_calendar_pilot x where x.owner_id=me)
 then return jsonb_build_object('enabled',false); end if;
 if p_action='enable' and p_provider in ('google','apple') and p_hash ~ '^[a-f0-9]{64}$' then
  insert into extra_cms_private.cms_calendar_subscriptions(owner_id,provider,token_hash)
  values(me,p_provider,p_hash)
  on conflict(owner_id,provider) do update set token_hash=excluded.token_hash,created_at=now();
 elsif p_action='disable' and p_provider in ('google','apple') then
  delete from extra_cms_private.cms_calendar_subscriptions where owner_id=me and provider=p_provider;
 elsif p_action is distinct from 'status' then
  raise exception 'Invalid calendar action';
 end if;
 return jsonb_build_object('enabled',true,'providers',
  coalesce((select jsonb_object_agg(s.provider,true) from extra_cms_private.cms_calendar_subscriptions s where s.owner_id=me),'{}'::jsonb));
end $$;

-- A keyed external read has no privileges over the original CRM records.
-- The only egress fields are generated IDs, generic category and calendar times.
create function public.cms_calendar_feed(p_hash text)
returns jsonb language sql stable security definer set search_path='' as $$
 with subscriber as (
  select s.owner_id,s.salt from extra_cms_private.cms_calendar_subscriptions s
   join extra_cms_private.cms_calendar_pilot k on k.owner_id=s.owner_id
   join public.profiles p on p.id=s.owner_id and p.is_active
   where s.token_hash=p_hash and p_hash ~ '^[a-f0-9]{64}$'
 ), events as (
  select md5(s.salt::text || ':a:' || a.id::text) as uid,
   case when a.notification_kind in ('call','viewing','meeting') then a.notification_kind
    when a.kind='event' then 'event' else 'task' end as kind,
   a.event_date as day,
   (a.event_date+a.start_time) at time zone 'Europe/Tirane' as starts,
   case when a.end_time>a.start_time then (a.event_date+a.end_time) at time zone 'Europe/Tirane' end as ends
  from subscriber s join public.agenda_events a on a.owner_id=s.owner_id
  where a.completed_at is null and a.event_date between
   (now() at time zone 'Europe/Tirane')::date-7 and (now() at time zone 'Europe/Tirane')::date+366
  union all
  select md5(s.salt::text || ':f:' || f.id::text),'followup',f.due_date,f.push_remind_at,null
  from subscriber s join public.followups f on f.user_id=s.owner_id
   join public.contacts c on c.id=f.contact_id and c.owner_id=s.owner_id
  where f.completed is false and f.due_date between
   (now() at time zone 'Europe/Tirane')::date-7 and (now() at time zone 'Europe/Tirane')::date+366
 )
 select case when exists(select 1 from subscriber) then
  coalesce((select jsonb_agg(to_jsonb(x) order by x.day,x.uid) from
    (select * from events order by day,uid limit 1000) x),'[]'::jsonb) end;
$$;
revoke all on function public.cms_calendar_settings(text,text,text),public.cms_calendar_feed(text) from public,anon,authenticated;
grant execute on function public.cms_calendar_settings(text,text,text) to authenticated;
grant execute on function public.cms_calendar_feed(text) to service_role;
commit;
