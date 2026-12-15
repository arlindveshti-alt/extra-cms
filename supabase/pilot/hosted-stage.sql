begin;
create schema extra_cms_private;
create table public.profiles(id uuid primary key references auth.users(id), is_active boolean not null);
create table public.agenda_events(id bigint primary key,owner_id uuid,created_by uuid,kind text,completed_at timestamptz);
create table public.followups(id bigint primary key,user_id uuid,due_date date,completed bool);
alter table public.profiles enable row level security;
alter table public.agenda_events enable row level security;
alter table public.followups enable row level security;
revoke all on public.profiles,public.agenda_events,public.followups from public, anon, authenticated;
grant select on public.profiles to service_role;
create function extra_cms_private.actor_role() returns text language sql stable security definer set search_path='' as $$
select 'agent'::text from public.profiles p where p.id=auth.uid() and p.is_active
$$;
revoke all on function extra_cms_private.actor_role() from public;
grant usage on schema extra_cms_private to authenticated;
grant execute on function extra_cms_private.actor_role() to authenticated;
insert into auth.users(id,aud,role,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 values('11111111-00ab-4123-8000-111111111111','authenticated','authenticated','{}','{}',now(),now()),
 ('22222222-00ab-4123-8000-222222222222','authenticated','authenticated','{}','{}',now(),now());
insert into public.profiles values('11111111-00ab-4123-8000-111111111111',true),('22222222-00ab-4123-8000-222222222222',true);
commit;
-- Draft: deploy only alongside the sending service, device UI and an end-to-end test.
begin;
alter table public.followups add column push_remind_at timestamptz, add column push_remind_local time;
create function extra_cms_private.cms_reminder_time() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.push_remind_local is null then new.push_remind_at=null;
 else
   new.push_remind_at=(new.due_date + new.push_remind_local) at time zone 'Europe/Tirane';
   if (new.push_remind_at at time zone 'Europe/Tirane') <> (new.due_date+new.push_remind_local) then
     raise exception 'Invalid local reminder time';
   end if;
 end if;
 return new;
end$$;
revoke all on function extra_cms_private.cms_reminder_time() from public;
create trigger cms_reminder_time before insert or update on public.followups
 for each row execute function extra_cms_private.cms_reminder_time();
create table public.cms_push_devices (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 endpoint text not null unique check(length(endpoint) between 25 and 2048),
 p256dh text not null check(p256dh ~ '^[A-Za-z0-9_-]{80,120}$'),
 auth_key text not null check(auth_key ~ '^[A-Za-z0-9_-]{20,32}$'),
 created_at timestamptz not null default now()
);
alter table public.cms_push_devices enable row level security;
revoke all on public.cms_push_devices from public, anon, authenticated;
grant select, insert, delete on public.cms_push_devices to authenticated;
create policy push_device_read on public.cms_push_devices for select to authenticated
  using(owner_id=(select auth.uid()) and (select extra_cms_private.actor_role()) in ('agent','admin'));
create policy push_device_add on public.cms_push_devices for insert to authenticated
  with check(owner_id=(select auth.uid()) and (select extra_cms_private.actor_role()) in ('agent','admin'));
create policy push_device_remove on public.cms_push_devices for delete to authenticated
  using(owner_id=(select auth.uid()));

create table public.cms_push_queue (
 id bigint generated always as identity primary key,
 owner_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('assignment','followup')),
 target_id bigint not null,
 send_at timestamptz not null,
 expires_at timestamptz not null,
 state text not null default 'queued' check(state in ('queued','working','sent','discarded')),
 tries smallint not null default 0,
 picked_at timestamptz,
 sent_device_ids uuid[] not null default array[]::uuid[],
 unique(kind,target_id)
);
alter table public.cms_push_queue enable row level security;
revoke all on public.cms_push_queue from public, anon, authenticated;
grant select,update on public.cms_push_queue to service_role;
grant select,delete on public.cms_push_devices to service_role;
create index cms_push_queue_due on public.cms_push_queue(state,send_at);
create index cms_push_devices_owner on public.cms_push_devices(owner_id);

create function extra_cms_private.cms_push_agenda() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then
   delete from public.cms_push_queue where kind='assignment' and target_id=old.id;
   return old;
 end if;
 if new.kind='task' and new.owner_id is distinct from new.created_by and new.completed_at is null and
    (tg_op='INSERT' or new.owner_id is distinct from old.owner_id or new.kind is distinct from old.kind) then
   insert into public.cms_push_queue(owner_id,kind,target_id,send_at,expires_at)
     values(new.owner_id,'assignment',new.id,now(),now()+interval '10 minutes')
     on conflict(kind,target_id) do update set owner_id=excluded.owner_id,send_at=excluded.send_at,
       expires_at=excluded.expires_at,state='queued',tries=0,picked_at=null,sent_device_ids=array[]::uuid[];
 elsif new.kind<>'task' or new.completed_at is not null or new.owner_id is not distinct from new.created_by then
   delete from public.cms_push_queue where kind='assignment' and target_id=new.id and state <> 'sent';
 end if;
 return new;
end$$;
create function extra_cms_private.cms_push_followup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then
   delete from public.cms_push_queue where kind='followup' and target_id=old.id;
   return old;
 end if;
 if new.completed or new.user_id is null or new.push_remind_at is null then
   delete from public.cms_push_queue where kind='followup' and target_id=new.id;
 elsif new.push_remind_at>now() and (tg_op='INSERT' or new.user_id is distinct from old.user_id or
       new.push_remind_at is distinct from old.push_remind_at or new.completed is distinct from old.completed) then
   insert into public.cms_push_queue(owner_id,kind,target_id,send_at,expires_at)
     values(new.user_id,'followup',new.id,new.push_remind_at,new.push_remind_at+interval '15 minutes')
     on conflict(kind,target_id) do update set owner_id=excluded.owner_id,send_at=excluded.send_at,
       expires_at=excluded.expires_at,state='queued',tries=0,picked_at=null,sent_device_ids=array[]::uuid[];
 elsif tg_op='UPDATE' and new.push_remind_at<=now() and new.push_remind_at is distinct from old.push_remind_at then
   delete from public.cms_push_queue where kind='followup' and target_id=new.id and state<>'sent';
 end if;
 return new;
end$$;
revoke all on function extra_cms_private.cms_push_agenda(), extra_cms_private.cms_push_followup() from public;
create trigger cms_push_agenda after insert or update or delete on public.agenda_events
 for each row execute function extra_cms_private.cms_push_agenda();
create trigger cms_push_followup after insert or update or delete on public.followups
 for each row execute function extra_cms_private.cms_push_followup();

create function public.cms_claim_push_jobs() returns table(job_id bigint,kind text,owner_id uuid,picked_at timestamptz)
language plpgsql security definer set search_path='' as $$
begin
 update public.cms_push_queue q set state='discarded'
  where (q.state='queued' or (q.state='working' and q.picked_at<now()-interval '2 minutes'))
    and (q.expires_at<=now() or q.tries>=3);
 return query with ready as (
  select q.id from public.cms_push_queue q
  join public.profiles p on p.id=q.owner_id and p.is_active
  where (q.state='queued' or (q.state='working' and q.picked_at<now()-interval '2 minutes'))
    and q.send_at<=now() and q.expires_at>now() and q.tries<3
  order by q.send_at limit 25 for update of q skip locked
 ), updated as (
  update public.cms_push_queue q set state='working',tries=q.tries+1,picked_at=now()
  from ready where q.id=ready.id returning q.id,q.kind,q.owner_id,q.picked_at
 )
 select updated.id,updated.kind,updated.owner_id,updated.picked_at from updated;
end$$;
revoke all on function public.cms_claim_push_jobs() from public,anon,authenticated;
grant execute on function public.cms_claim_push_jobs() to service_role;
commit;

begin;
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create table extra_cms_private.pilot_run(id integer primary key check(id=1), started_at timestamptz not null default now());
select vault.create_secret(gen_random_uuid()::text||gen_random_uuid()::text,'extra_cms_pilot_runner');
create function public.cms_pilot_keys(secret text) returns jsonb language sql security definer set search_path='' as $$
select k.decrypted_secret::jsonb
from vault.decrypted_secrets k
where k.name='extra_cms_pilot_keys' and exists (
select 1 from vault.decrypted_secrets r where r.name='extra_cms_pilot_runner' and r.decrypted_secret=secret)
and exists(select 1 from extra_cms_private.pilot_run p where p.started_at > now()-interval '8 minutes')
$$;
create function public.cms_pilot_start(endpoint text, p256 text, authkey text, keys jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 agent_id uuid:='11111111-00ab-4123-8000-111111111111';
 operator_id uuid:='22222222-00ab-4123-8000-222222222222';
 reminder_time timestamp;
 assignment_time timestamptz;
begin
 perform pg_advisory_xact_lock(359118);
 if exists(select 1 from extra_cms_private.pilot_run where id=1) then return jsonb_build_object('started',false); end if;
 insert into extra_cms_private.pilot_run(id) values(1);
 perform vault.create_secret(keys::text,'extra_cms_pilot_keys');
 insert into public.cms_push_devices(owner_id,endpoint,p256dh,auth_key) values(agent_id,endpoint,p256,authkey);
 insert into public.agenda_events values(1,agent_id,operator_id,'task',null);
 assignment_time=now()+interval '18 seconds';
 update public.cms_push_queue set send_at=assignment_time where kind='assignment' and target_id=1;
 reminder_time=date_trunc('minute',now() at time zone 'Europe/Tirane')+interval '2 minutes';
 insert into public.followups(id,user_id,due_date,completed,push_remind_local) values
   (2,agent_id,reminder_time::date,false,reminder_time::time),(3,agent_id,reminder_time::date,false,reminder_time::time);
 update public.followups set completed=true where id=3;
 if exists(select 1 from public.cms_push_queue where kind='followup' and target_id=3) then raise exception 'Cancelled event present'; end if;
 return jsonb_build_object('started',true,'reminder',to_char(reminder_time,'HH24:MI'));
end$$;
create function public.cms_pilot_status() returns jsonb language sql security definer set search_path='' as $$
select jsonb_build_object('rows',coalesce((select jsonb_agg(jsonb_build_object('kind',q.kind,'state',q.state)) from public.cms_push_queue q),'[]'::jsonb),
 'active',exists(select 1 from extra_cms_private.pilot_run));
$$;
revoke all on function public.cms_pilot_keys(text), public.cms_pilot_start(text,text,text,jsonb), public.cms_pilot_status() from public,anon,authenticated;
grant execute on function public.cms_pilot_keys(text), public.cms_pilot_start(text,text,text,jsonb), public.cms_pilot_status() to service_role;
create function extra_cms_private.pilot_tick() returns void language plpgsql security definer set search_path='' as $$
declare start_time timestamptz;
begin
 select started_at into start_time from extra_cms_private.pilot_run where id=1;
 if now()>to_timestamp(1797343319) or (start_time is not null and start_time < now()-interval '8 minutes') then
   perform cron.unschedule('extra-cms-isolated-pilot');
   delete from public.cms_push_devices;
   delete from vault.secrets where name in ('extra_cms_pilot_runner','extra_cms_pilot_keys');
   return;
 end if;
 if start_time is null then return; end if;
 perform net.http_post(
   url:='https://lkidosmbyubcdodlnwbr.supabase.co/functions/v1/cms-isolated-pilot',
   headers:=jsonb_build_object('Content-Type','application/json','x-cms-runner-secret',(select decrypted_secret from vault.decrypted_secrets where name='extra_cms_pilot_runner')),
   body:='{}'::jsonb,timeout_milliseconds:=12000);
end$$;
revoke all on function extra_cms_private.pilot_tick() from public,anon,authenticated;
select cron.schedule('extra-cms-isolated-pilot','10 seconds','select extra_cms_private.pilot_tick()');
commit;