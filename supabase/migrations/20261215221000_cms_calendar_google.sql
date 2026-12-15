begin;

-- Only the worker can read these records; the browser gets status, never credentials.
create table public.cms_google_oauth_state(
 owner_id uuid primary key references auth.users(id) on delete cascade,
 session_ref text not null,
 state_hash text not null unique check(state_hash ~ '^[0-9a-f]{64}$'),
 verifier_box text not null,
 expires_at timestamptz not null,
 claimed boolean not null default false
);
create table public.cms_google_calendar_links(
 owner_id uuid primary key references auth.users(id) on delete cascade,
 calendar_id text not null check(length(calendar_id) between 1 and 512),
 refresh_box text not null,
 tag text not null check(tag ~ '^[0-9a-f]{32}$'),
 next_check timestamptz not null default now(),
 lease uuid,
 last_checked timestamptz,
 health text not null default 'ready' check(health in ('ready','waiting','reauthorize'))
);
alter table public.cms_google_oauth_state enable row level security;
alter table public.cms_google_calendar_links enable row level security;
revoke all on public.cms_google_oauth_state,public.cms_google_calendar_links from public,anon,authenticated;
grant select,insert,update,delete on public.cms_google_oauth_state,public.cms_google_calendar_links to service_role;

create function public.cms_google_calendar_actor() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('owner',auth.uid(),'session',auth.jwt()->>'session_id',
   'health',coalesce((select health from public.cms_google_calendar_links where owner_id=auth.uid()),'off'))
 where (select extra_cms_private.actor_role()) in ('agent','admin','manager')
  and exists(select 1 from extra_cms_private.cms_calendar_pilot where owner_id=auth.uid())
  and exists(select 1 from auth.sessions x where x.user_id=auth.uid() and x.id::text=auth.jwt()->>'session_id'
   and (x.not_after is null or x.not_after>now()));
$$;

create function public.cms_google_oauth_begin(p_owner uuid,p_session text,p_state text,p_box text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.cms_google_calendar_links where owner_id=p_owner) then return false; end if;
 insert into public.cms_google_oauth_state(owner_id,session_ref,state_hash,verifier_box,expires_at)
 values(p_owner,p_session,p_state,p_box,now()+interval '8 minutes')
 on conflict(owner_id) do update set session_ref=excluded.session_ref,state_hash=excluded.state_hash,verifier_box=excluded.verifier_box,
  expires_at=excluded.expires_at,claimed=false
 where not cms_google_oauth_state.claimed or cms_google_oauth_state.expires_at<now();
 return found;
end $$;

create function public.cms_google_oauth_claim(p_state text) returns jsonb
language sql volatile security definer set search_path='' as $$
 with touched as (
 update public.cms_google_oauth_state o set claimed=true
 where o.state_hash=p_state and o.expires_at>now() and not o.claimed
   and exists(select 1 from auth.sessions s where s.user_id=o.owner_id and s.id::text=o.session_ref and (s.not_after is null or s.not_after>now()))
   and exists(select 1 from public.profiles p join extra_cms_private.cms_calendar_pilot k on k.owner_id=p.id where p.id=o.owner_id and p.is_active)
   and not exists(select 1 from public.cms_google_calendar_links g where g.owner_id=o.owner_id)
 returning owner_id,verifier_box)
 select to_jsonb(touched) from touched;
$$;

create function public.cms_google_oauth_finish(p_state text,p_calendar text,p_box text,p_tag text) returns boolean
language plpgsql security definer set search_path='' as $$
declare actor uuid;
begin
 delete from public.cms_google_oauth_state o where o.state_hash=p_state and o.claimed and o.expires_at>now()
   and exists(select 1 from auth.sessions s where s.user_id=o.owner_id and s.id::text=o.session_ref and (s.not_after is null or s.not_after>now()))
   and exists(select 1 from public.profiles p join extra_cms_private.cms_calendar_pilot k on k.owner_id=p.id where p.id=o.owner_id and p.is_active)
 returning owner_id into actor;
 if actor is null then return false; end if;
 insert into public.cms_google_calendar_links(owner_id,calendar_id,refresh_box,tag)
 values(actor,p_calendar,p_box,p_tag) on conflict(owner_id) do nothing;
 return found;
end $$;

create function public.cms_google_calendar_jobs() returns setof public.cms_google_calendar_links
language sql volatile security definer set search_path='' as $$
 with eligible as (
  select g.owner_id from public.cms_google_calendar_links g
  join extra_cms_private.cms_calendar_pilot k using(owner_id) join public.profiles p on p.id=g.owner_id
  where p.is_active and g.health<>'reauthorize' and g.next_check<=now()
  order by g.next_check limit 3 for update of g skip locked
 )
 update public.cms_google_calendar_links g set lease=gen_random_uuid(),next_check=now()+interval '4 minutes'
 from eligible e where g.owner_id=e.owner_id returning g.*;
$$;

create function public.cms_google_calendar_items(p_owner uuid,p_lease uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 with authorized as (
  select g.owner_id,g.tag from public.cms_google_calendar_links g
  join extra_cms_private.cms_calendar_pilot k using(owner_id) join public.profiles p on p.id=g.owner_id
  where g.owner_id=p_owner and g.lease=p_lease and g.next_check>now() and p.is_active
 ), items as (
  select md5(s.tag||':a:'||a.id::text) as uid,
   case when a.notification_kind in ('call','viewing','meeting') then a.notification_kind
        when a.kind='event' then 'event' else 'task' end as kind,a.event_date as day,
   (a.event_date+a.start_time) at time zone 'Europe/Tirane' as starts,
   case when a.end_time>a.start_time then (a.event_date+a.end_time) at time zone 'Europe/Tirane' end as ends
  from authorized s join public.agenda_events a on a.owner_id=s.owner_id
  where a.completed_at is null and a.event_date between (now() at time zone 'Europe/Tirane')::date-7 and (now() at time zone 'Europe/Tirane')::date+365
  union all select md5(s.tag||':f:'||f.id::text),'followup',f.due_date,f.push_remind_at,null
  from authorized s join public.followups f on f.user_id=s.owner_id
  join public.contacts c on c.id=f.contact_id and c.owner_id=s.owner_id
  where f.completed is false and f.due_date between (now() at time zone 'Europe/Tirane')::date-7 and (now() at time zone 'Europe/Tirane')::date+365
 )
 select case when exists(select 1 from authorized) then
  (select coalesce(jsonb_agg(to_jsonb(i)),'[]'::jsonb) from (select * from items limit 1001) i)
 end;
$$;

revoke all on function public.cms_google_calendar_actor() from public,anon,authenticated;
grant execute on function public.cms_google_calendar_actor() to authenticated;
revoke all on function public.cms_google_oauth_begin(uuid,text,text,text),public.cms_google_oauth_claim(text),
 public.cms_google_oauth_finish(text,text,text,text),public.cms_google_calendar_jobs(),public.cms_google_calendar_items(uuid,uuid)
 from public,anon,authenticated;
grant execute on function public.cms_google_oauth_begin(uuid,text,text,text),public.cms_google_oauth_claim(text),
 public.cms_google_oauth_finish(text,text,text,text),public.cms_google_calendar_jobs(),public.cms_google_calendar_items(uuid,uuid)
 to service_role;
commit;
