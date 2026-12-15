begin;

-- Agent details stay on the authenticated profile; the manager roster uses a limited RPC.
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin','manager','agent'));
alter table public.profiles add column team_phone text,
  add column avatar_data text,
  add constraint cms_team_phone_format check (team_phone is null or (char_length(team_phone)<=36 and team_phone ~ '^[+0-9(). -]+$' and length(regexp_replace(team_phone,'[^0-9]','','g')) between 5 and 18)),
  add constraint cms_team_avatar_format check (avatar_data is null or (octet_length(avatar_data)<=78100 and avatar_data ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+={0,2}$'));

create function extra_cms_private.manager_owns_scope(target uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce((select extra_cms_private.actor_role())='manager',false)
    and exists(select 1 from public.profiles p where p.id=target and p.role='agent');
$$;
create function extra_cms_private.manager_contact_scope(target_id bigint)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.contacts c
    where c.id=target_id and extra_cms_private.manager_owns_scope(c.owner_id));
$$;
revoke all on function extra_cms_private.manager_owns_scope(uuid),extra_cms_private.manager_contact_scope(bigint) from public,anon;
grant execute on function extra_cms_private.manager_owns_scope(uuid),extra_cms_private.manager_contact_scope(bigint) to authenticated;

-- These policies deliberately apply only to SELECT. Do not broaden contact_visible:
-- the existing follow-up mutation policy also relies on that function.
create policy contacts_manager_read on public.contacts for select to authenticated
  using (extra_cms_private.manager_owns_scope(owner_id));
create policy followups_manager_read on public.followups for select to authenticated
  using (extra_cms_private.manager_contact_scope(contact_id));
create policy notes_manager_read on public.notes_log for select to authenticated
  using (extra_cms_private.manager_contact_scope(contact_id));
create policy agenda_manager_task_read on public.agenda_events for select to authenticated
  using (kind='task' and extra_cms_private.manager_owns_scope(owner_id));

create or replace function extra_cms_private.agenda_recipient_ok(target uuid, entry_kind text)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(((select extra_cms_private.actor_role()) in ('agent','admin') and target=(select auth.uid()))
    or ((select extra_cms_private.actor_role()) in ('admin','manager') and entry_kind='task' and
      exists(select 1 from public.profiles p where p.id=target and p.role='agent' and p.is_active)),false);
$$;

create function public.cms_manager_agent_roster()
returns table(id uuid,full_name text,role text,is_active boolean)
language sql stable security definer set search_path='' as $$
  select p.id,p.full_name::text,p.role::text,p.is_active from public.profiles p
  where (select extra_cms_private.actor_role())='manager' and p.role='agent'
  order by p.full_name,p.id;
$$;
revoke all on function public.cms_manager_agent_roster() from public,anon;
grant execute on function public.cms_manager_agent_roster() to authenticated;

create function public.cms_admin_finish_member(p_member uuid,p_email text,p_phone text,p_photo text,p_role text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if (select extra_cms_private.actor_role()) is distinct from 'admin'
     or p_member is not distinct from (select auth.uid()) then raise insufficient_privilege; end if;
  if p_role is null or p_role not in ('agent','manager','admin') then
    raise exception 'Unknown team role' using errcode='22023';
  end if;
  update public.profiles set role=p_role,team_phone=nullif(btrim(p_phone),''),
    avatar_data=nullif(p_photo,'')
  where id=p_member and lower(email)=lower(btrim(p_email)) and not is_active and role='agent';
  if not found then raise exception 'A new inactive agent profile was not found' using errcode='22023'; end if;
end;
$$;
revoke all on function public.cms_admin_finish_member(uuid,text,text,text,text) from public,anon;
grant execute on function public.cms_admin_finish_member(uuid,text,text,text,text) to authenticated;

commit;
