begin;
create table public.cms_personal_notes(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
 title text not null default '' check(char_length(title)<=100),
 body text not null check(char_length(body)<=4000 and char_length(btrim(body))>0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.cms_personal_notes enable row level security;
revoke all on public.cms_personal_notes from public,anon,authenticated;
grant select,insert,update,delete on public.cms_personal_notes to authenticated;
create index cms_personal_notes_owner_updated on public.cms_personal_notes(owner_id,updated_at desc);
create function extra_cms_private.stamp_personal_note() returns trigger language plpgsql set search_path='' as $$
begin
 if new.owner_id is distinct from old.owner_id or new.id is distinct from old.id then
   raise insufficient_privilege;
 end if;
 new.created_at=old.created_at;
 new.updated_at=now();
 return new;
end$$;
revoke all on function extra_cms_private.stamp_personal_note() from public,anon,authenticated;
create trigger cms_personal_note_updated before update on public.cms_personal_notes
 for each row execute function extra_cms_private.stamp_personal_note();
create policy cms_personal_note_own on public.cms_personal_notes for all to authenticated
 using(owner_id=(select auth.uid()) and (select extra_cms_private.actor_role()) in ('agent','manager','admin'))
 with check(owner_id=(select auth.uid()) and (select extra_cms_private.actor_role()) in ('agent','manager','admin'));
commit;
