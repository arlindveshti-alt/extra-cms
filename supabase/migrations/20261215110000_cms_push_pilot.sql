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
