import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const db=new PGlite();
await db.exec(`
create role anon;create role authenticated;create schema auth;create schema extra_cms_private;
create function auth.uid() returns uuid stable language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table auth.users(id uuid primary key, role text,active boolean);
create function extra_cms_private.actor_role() returns text stable security definer language sql set search_path='' as $$
select role from auth.users where id=auth.uid() and active $$;
grant usage on schema auth,extra_cms_private to authenticated;
insert into auth.users values
('11111111-1111-4111-8111-111111111111','agent',true),
('22222222-2222-4222-8222-222222222222','manager',true),
('33333333-3333-4333-8333-333333333333','admin',true),
('44444444-4444-4444-8444-444444444444','agent',false);
`);
const schema=fs.readFileSync(new URL('../supabase/migrations/20261215153500_private_personal_notes.sql',import.meta.url),'utf8');
await db.exec(schema);
const id=i=>String(i).repeat(8)+'-'+String(i).repeat(4)+'-4'+String(i).repeat(3)+'-8'+String(i).repeat(3)+'-'+String(i).repeat(12);
const query=async (q,p=[]) => (await db.query(q,p)).rows;
const login=async i=>{await query('reset role');await query('set role authenticated');await query("select set_config('test.uid',$1,false)",[id(i)]);};
await login(1);
const note=(await query("insert into cms_personal_notes(body) values('private A') returning id,owner_id"))[0];
assert.equal(note.owner_id,id(1));
await assert.rejects(query("insert into cms_personal_notes(owner_id,body) values($1,'injected')",[id(2)]),{code:'42501'});
await login(2);assert.equal((await query('select * from cms_personal_notes')).length,0);
assert.equal((await query("update cms_personal_notes set body='changed' where id=$1 returning id",[note.id])).length,0);
assert.equal((await query('delete from cms_personal_notes where id=$1 returning id',[note.id])).length,0);
await query("insert into cms_personal_notes(body) values('private manager')");
await login(3);assert.equal((await query('select * from cms_personal_notes')).length,0);
await login(4);await assert.rejects(query("insert into cms_personal_notes(body) values('inactive')"),{code:'42501'});
await login(1);
assert.equal((await query('select body from cms_personal_notes'))[0].body,'private A');
assert.equal((await query("update cms_personal_notes set body='updated' where id=$1 returning body",[note.id]))[0].body,'updated');
assert.equal((await query("delete from cms_personal_notes where id=$1 returning id",[note.id])).length,1);
await db.close();
console.log('PASS: own save/edit/delete; agents, managers and administrators cannot access other personal notes.');
