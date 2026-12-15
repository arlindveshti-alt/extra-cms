import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {authorize,changes,eventBody,open,seal,scope} from '../supabase/functions/cms-calendar-google/google.mjs';

const key='a'.repeat(64),a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002',
 sa='10000000-0000-4000-8000-000000000001',sb='10000000-0000-4000-8000-000000000002',state='f'.repeat(64),tag='d'.repeat(32);
const ciphertext=await seal(key,'owner:'+a,'fixture refresh');
assert(!ciphertext.includes('fixture refresh'));
assert.equal(await open(key,'owner:'+a,ciphertext),'fixture refresh');
await assert.rejects(open(key,'owner:'+b,ciphertext));
const auth=new URL(await authorize('mock-client','https://demo.supabase.co/functions/v1/cms-calendar-google/google-callback','state','verifier'));
assert.equal(auth.origin,'https://accounts.google.com');
assert.equal(auth.searchParams.get('scope'),scope);
assert.equal(auth.searchParams.get('code_challenge_method'),'S256');
assert.equal(auth.searchParams.get('access_type'),'offline');
assert(!auth.href.includes('verifier'));

const db=new PGlite();
await db.exec(`
create role authenticated; create role anon;create role service_role;
create schema auth; create schema extra_cms_private;
create table auth.users(id uuid primary key);
create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('session_id',current_setting('test.session',true))$$;
create table profiles(id uuid primary key,is_active boolean);
create function extra_cms_private.actor_role() returns text language sql stable security definer as $$
 select case when current_setting('test.aal',true)='aal2' then 'agent' end from public.profiles where id=auth.uid() and is_active $$;
create table agenda_events(id bigint primary key,owner_id uuid,kind text,title text,notes text,notification_kind text,event_date date,start_time time,end_time time,completed_at timestamptz);
create table contacts(id bigint primary key,owner_id uuid,name text,phone text);
create table followups(id bigint primary key,user_id uuid,contact_id bigint,due_date date,push_remind_at timestamptz,completed boolean,note text);
insert into auth.users values('${a}'),('${b}');
insert into auth.sessions values('${sa}','${a}',null),('${sb}','${b}',null);
insert into profiles select id,true from auth.users;
insert into agenda_events values
 (1,'${a}','task','DO NOT EXPORT','private notes','call',current_date+1,'10:00','11:00',null),
 (2,'${b}','event','OTHER AGENT','private notes','task',current_date+1,'09:00',null,null);
insert into contacts values(1,'${a}','PRIVATE NAME','0691234567');
insert into followups values(1,'${a}',1,current_date+1,(current_date+1+'14:15'::time) at time zone 'Europe/Tirane',false,'private followup');
`);
for(const name of ['20261215210000_cms_calendar_pilot.sql','20261215221000_cms_calendar_google.sql']){
 await db.exec(fs.readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'));
}
const rows=async(q,p=[]) => (await db.query(q,p)).rows;
const one=async(q,p=[]) => (await rows(q,p))[0].x;
const role=async r=>{await rows('reset role');if(r)await rows('set role '+r);};
const login=async(uid,sess,aal)=>{await role('authenticated');await rows("select set_config('test.uid',$1,false),set_config('test.session',$2,false),set_config('test.aal',$3,false)",[uid,sess,aal]);};
await rows('insert into extra_cms_private.cms_calendar_pilot values($1),($2)',[a,b]);
await login(a,sa,'aal1');assert.equal(await one('select cms_google_calendar_actor() as x'),null);
await login(a,sa,'aal2');assert.deepEqual(await one('select cms_google_calendar_actor() as x'),{owner:a,session:sa,health:'off'});
await login(a,sb,'aal2');assert.equal(await one('select cms_google_calendar_actor() as x'),null);
await assert.rejects(rows('select * from public.cms_google_oauth_state'),/permission denied/);
await assert.rejects(rows('select cms_google_calendar_jobs()'),/permission denied/);
await role('service_role');
assert(await one('select cms_google_oauth_begin($1,$2,$3,$4) as x',[a,sa,state,ciphertext]));
assert.equal(await one('select cms_google_oauth_claim($1) as x',['0'.repeat(64)]),null);
assert.deepEqual(await one('select cms_google_oauth_claim($1) as x',[state]),{owner_id:a,verifier_box:ciphertext});
assert.equal(await one('select cms_google_oauth_claim($1) as x',[state]),null);
assert(!await one('select cms_google_oauth_begin($1,$2,$3,$4) as x',[a,sa,state,ciphertext]));
assert(await one('select cms_google_oauth_finish($1,$2,$3,$4) as x',[state,'fixture-calendar',ciphertext,tag]));
assert(!await one('select cms_google_oauth_finish($1,$2,$3,$4) as x',[state,'fixture-calendar',ciphertext,tag]));
const [{lease}]=await rows('select * from cms_google_calendar_jobs()');
assert.equal((await rows('select * from cms_google_calendar_jobs()')).length,0);
const items=(who=a,l=lease)=>one('select cms_google_calendar_items($1,$2) as x',[who,l]);
assert.equal(await items(b),null);assert.equal(await items(a,sa),null);
const initial=await items();
assert.equal(initial.length,2);
assert.doesNotMatch(JSON.stringify(initial),/private|DO NOT|OTHER AGENT|0691234567/i);
const exports=await Promise.all(initial.map(x=>eventBody(x,tag)));
assert(exports.every(x=>x.visibility==='private'&&!('attendees' in x)&&x.reminders.overrides[0].minutes===10));
assert.deepEqual(changes(exports,exports,tag),[]);
const prior=exports.find(x=>x.summary==='Telefonatë');
await role();
await rows("update agenda_events set start_time='11:30',end_time='12:30' where id=1");
const moved=await Promise.all((await items()).map(x=>eventBody(x,tag)));
const edits=changes(moved,exports,tag);
assert.equal(edits.length,1);assert.equal(edits[0].action,'edit');assert.equal(edits[0].id,prior.id);
await rows('update agenda_events set owner_id=$1 where id=1',[b]);
const after=await Promise.all((await items()).map(x=>eventBody(x,tag)));
const external={...prior,id:'e'+'0'.repeat(32),extendedProperties:{private:{extraCms:'unrelated'}}};
assert.deepEqual(changes(after,[...exports,external],tag).map(x=>[x.action,x.id]),[['remove',prior.id]]);
await rows('update profiles set is_active=false where id=$1',[a]);
assert.equal(await items(),null);
await role('service_role');
assert(await one('select cms_google_oauth_begin($1,$2,$3,$4) as x',[b,sb,state,ciphertext]));
await role();
await rows('delete from auth.sessions where id=$1',[sb]);
await role('service_role');
assert.equal(await one('select cms_google_oauth_claim($1) as x',[state]),null);
await db.close();
console.log('Google Calendar OAuth: narrow scope, encryption & session, one-time state, ownership, stable edits and duplicate protection');
