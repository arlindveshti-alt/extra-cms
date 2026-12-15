import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const db=new PGlite();
const id=n=>'00000000-0000-4000-8000-00000000000'+n;
await db.exec(`
create role anon; create role authenticated;
create schema auth;create schema extra_cms_private;
create table auth.users(id uuid primary key);
insert into auth.users select ('00000000-0000-4000-8000-00000000000'||i)::uuid from generate_series(1,5) i;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
grant usage on schema auth,extra_cms_private to authenticated;
create table public.profiles(id uuid primary key references auth.users(id),email text,full_name text,role text constraint profiles_role_check check(role in ('agent','admin')),is_active boolean);
create table public.contacts(id bigint primary key,owner_id uuid,full_name text);
create table public.followups(id bigint primary key,user_id uuid,contact_id bigint,note text);
create table public.notes_log(id bigint primary key,user_id uuid,contact_id bigint,note_text text);
create table public.agenda_events(id bigint primary key,owner_id uuid,created_by uuid default auth.uid(),kind text,title text);
insert into public.profiles select id,i||'@example.invalid','Synthetic '||i,case when i=1 then 'admin' else 'agent' end,i<4 from auth.users cross join lateral (select right(id::text,1)::int as i) x;
create function extra_cms_private.actor_role() returns text language sql stable security definer set search_path='' as $$ select role from public.profiles where id=(select auth.uid()) and is_active $$;
create function extra_cms_private.contact_visible(target_id bigint) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.contacts where id=target_id and ((select extra_cms_private.actor_role())='admin' or ((select extra_cms_private.actor_role())='agent' and owner_id=(select auth.uid())))) $$;
create function extra_cms_private.agenda_recipient_ok(target uuid, entry_kind text) returns boolean language sql stable security definer set search_path='' as $$
select coalesce(((select extra_cms_private.actor_role()) in ('agent','admin') and target=(select auth.uid())) or ((select extra_cms_private.actor_role())='admin' and entry_kind='task' and exists(select 1 from public.profiles p where p.id=target and p.role='agent' and p.is_active)),false) $$;
alter table profiles enable row level security;alter table contacts enable row level security;
alter table followups enable row level security;alter table notes_log enable row level security;
alter table agenda_events enable row level security;
grant select,insert,update,delete on profiles,contacts,followups,notes_log,agenda_events to authenticated;
create policy profiles_read on profiles for select to authenticated using(id=auth.uid() or extra_cms_private.actor_role()='admin');
create policy profiles_update on profiles for update to authenticated using(extra_cms_private.actor_role()='admin') with check(extra_cms_private.actor_role()='admin');
create policy profiles_delete on profiles for delete to authenticated using(extra_cms_private.actor_role()='admin');
create policy contacts_access on contacts for all to authenticated using (extra_cms_private.actor_role()='admin' or (extra_cms_private.actor_role()='agent' and owner_id=auth.uid())) with check(extra_cms_private.actor_role()='admin' or (extra_cms_private.actor_role()='agent' and owner_id=auth.uid()));
create policy followups_access on followups for all to authenticated using(extra_cms_private.contact_visible(contact_id)) with check(extra_cms_private.contact_visible(contact_id) and (extra_cms_private.actor_role()='admin' or user_id=auth.uid()));
create policy notes_read on notes_log for select to authenticated using(extra_cms_private.contact_visible(contact_id));
create policy notes_add on notes_log for insert to authenticated with check(extra_cms_private.contact_visible(contact_id) and user_id=auth.uid());
create policy notes_remove on notes_log for delete to authenticated using(extra_cms_private.actor_role()='admin');
create policy agenda_read on agenda_events for select to authenticated using(extra_cms_private.actor_role()='admin' or (extra_cms_private.actor_role()='agent' and owner_id=auth.uid()));
create policy agenda_create on agenda_events for insert to authenticated with check(created_by=auth.uid() and extra_cms_private.agenda_recipient_ok(owner_id,kind));
create policy agenda_edit on agenda_events for update to authenticated using(created_by=auth.uid() and extra_cms_private.actor_role() in ('agent','admin')) with check(created_by=auth.uid() and extra_cms_private.agenda_recipient_ok(owner_id,kind));
create policy agenda_remove on agenda_events for delete to authenticated using(created_by=auth.uid() and extra_cms_private.actor_role() in ('agent','admin'));
insert into contacts values(1,'00000000-0000-4000-8000-000000000001','Private admin'),(2,'00000000-0000-4000-8000-000000000002','Team A'),(3,'00000000-0000-4000-8000-000000000003','Team B');
insert into followups select id,owner_id,id,'fixture' from contacts;
insert into notes_log select id,owner_id,id,'fixture' from contacts;
insert into agenda_events select id,owner_id,owner_id,'task','fixture' from contacts;
insert into agenda_events values(6,'00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002','event','Private agent appointment');
`);
await db.exec(fs.readFileSync(new URL('../supabase/migrations/20261215142000_team_manager_profiles.sql',import.meta.url),'utf8'));
const rows=async(q,p=[]) => (await db.query(q,p)).rows;
const ids=async(table)=>(await rows('select id from '+table+' order by id')).map(x=>x.id);
const login=async n=>{await rows('reset role');await rows('set role authenticated');await rows("select set_config('test.uid',$1,false)",[id(n)]);};

await db.exec(`
alter table contacts alter column id add generated by default as identity (start with 100);
alter table contacts add phone text,add client_type text,add status text,add priority text;
alter table followups alter column id add generated by default as identity (start with 100);
alter table followups add due_date date,add status text,add completed boolean;
alter table followups add constraint fixture_atomicity check(note is distinct from 'force rollback');
update profiles set role='manager',is_active=true where id='${id(4)}';
update profiles set is_active=false where id='${id(5)}';
`);
await db.exec(fs.readFileSync(new URL('../supabase/migrations/20261215154500_quick_followup.sql',import.meta.url),'utf8'));
async function quick(contact,name,phone,note='Test'){
 const [r]=await rows("select cms_create_quick_followup($1,$2,$3,'2027-01-02',$4) as result",[contact,name,phone,note]);
 return r.result;
}
await login(2);
const created=await quick(null,'Erjona Çela','069 123 4567');
assert.equal(created.contact.owner_id,id(2));
assert.equal(created.followup.contact_id,created.contact.id);
assert.equal((await quick(null,'Erjona Cela',null)).contact.id,created.contact.id);
assert.equal((await quick(null,'Another format','0691234567')).contact.id,created.contact.id);
assert.equal((await quick(2,'ignored',null)).contact.id,2);
await assert.rejects(quick(3,'Team B',null),/contact_unavailable/);
await assert.rejects(quick(null,'Must not exist',null,'force rollback'),/fixture_atomicity/);
assert.equal((await rows("select id from contacts where full_name='Must not exist'")).length,0);
await login(3);
assert.notEqual((await quick(null,'Erjona Çela','0691234567')).contact.id,created.contact.id);
await login(1);
assert.equal((await quick(2,'Team A',null)).followup.user_id,id(2));
await login(4);
await assert.rejects(quick(2,'Team A',null),/not_authorized/);
await login(5);
await assert.rejects(quick(null,'Inactive',null),/not_authorized/);
await rows('reset role');await rows('set role anon');
await assert.rejects(quick(null,'Anonymous',null),/permission denied/);
if(process.argv.includes('--push')){
 await rows('reset role');
 await db.exec(`
 create role service_role bypassrls;
 create schema vault; create schema extensions;
 create table vault.secrets(id uuid primary key default gen_random_uuid(),name text unique,secret text);
 create view vault.decrypted_secrets as select id,name,secret as decrypted_secret from vault.secrets;
 create function vault.create_secret(text,text,text) returns uuid language sql as $$insert into vault.secrets(secret,name) values($1,$2) returning id$$;
 create function extensions.gen_random_bytes(integer) returns bytea language sql as $$select decode(repeat('ab',$1),'hex')$$;
 alter table agenda_events add event_date date, add start_time time,add completed_at timestamptz;
 `);
 for(const file of ['20261215110000_cms_push_pilot.sql','20261215140000_push_safe_details.sql','20261215162500_cms_push_production_config.sql']){
  await db.exec(fs.readFileSync(new URL('../supabase/migrations/'+file,import.meta.url),'utf8'));
 }
 const schedule=async(contact,name,date,time)=>(await rows('select cms_create_quick_followup_with_reminder($1,$2,null,$3,$4,$5) data',[contact,name,date,'Private note',time]))[0].data;
 await login(2);
 await assert.rejects(rows("select cms_push_service_keys()"),/permission denied/);
 await assert.rejects(rows("select * from cms_push_queue"),/permission denied/);
 await assert.rejects(schedule(null,'No past record','2020-01-01','10:00'),/reminder_must_be_in_future/);
 await assert.rejects(schedule(3,'No access','2099-07-01','10:00'),/contact_unavailable/);
 const entry=await schedule(2,'Existing','2099-07-01','10:00');
 assert.equal(entry.followup.push_remind_local,'10:00:00');
 assert.equal(entry.followup.user_id,id(2));
 await rows('reset role');
 const q=(await rows('select owner_id,kind,send_at from cms_push_queue where target_id=$1',[entry.followup.id]))[0];
 assert.equal(q.owner_id,id(2));
 assert.equal(q.kind,'followup');
 assert.equal(q.send_at.toISOString(),'2099-07-01T08:00:00.000Z');
 await login(2);
 await rows('update followups set completed=true where id=$1',[entry.followup.id]);
 await rows('reset role');
 assert.equal((await rows("select id from cms_push_queue where kind='followup'")).length,0);
 await rows('set role service_role');
 const [keys]=await rows('select cms_push_service_keys($1,$2) keys',['A'.repeat(87),'B'.repeat(43)]);
 const [keysAgain]=await rows('select cms_push_service_keys($1,$2) keys',['C'.repeat(87),'D'.repeat(43)]);
 assert.equal(keys.keys.runner.length,64);
 assert.deepEqual(keys.keys,keysAgain.keys,'no key rotation on duplicate initialization');
 console.log('PASS: Quick Follow up reminder, no cross-agent scheduling, cancel, timezone, private receipt and key scope.');
}
await db.close();
console.log('PASS: atomic client and follow-up, owner isolation, matching by name or phone, existing link, permissions, rollback.');
