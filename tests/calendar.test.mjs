import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ICAL from 'ical.js';
import {calendar,sha256} from '../supabase/functions/cms-calendar/ical.mjs';

const db=new PGlite();
const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002';
const hash=async n=>sha256(String(n).repeat(64));
await db.exec(`
create role authenticated;create role anon;create role service_role;
create schema auth;create schema extra_cms_private;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table profiles(id uuid primary key,is_active boolean);
create function extra_cms_private.actor_role() returns text language sql stable security definer as $$
 select case when current_setting('test.aal',true)='aal2' then 'agent' end from public.profiles where id=auth.uid() and is_active
$$;
create table agenda_events(id bigint primary key,owner_id uuid,kind text,title text,notes text,
 notification_kind text,event_date date,start_time time,end_time time,completed_at timestamptz);
create table contacts(id bigint primary key,owner_id uuid,name text,phone text);
create table followups(id bigint primary key,user_id uuid,contact_id bigint,due_date date,push_remind_at timestamptz,completed boolean,note text);
insert into auth.users values('${a}'),('${b}');
insert into profiles select id,true from auth.users;
insert into agenda_events values
 (1,'${a}','task','Private A title','a-secret','call',current_date+1,'10:00','11:00',null),
 (2,'${b}','event','Private B title','b-secret','task',current_date+1,null,null,null),
 (3,'${a}','task','Completed already','a-secret','task',current_date+1,null,null,now()),
 (4,'${a}','task','Long past','a-secret','task',current_date-90,null,null,null);
insert into contacts values(1,'${a}','Private A name','0691234567'),(2,'${b}','Private B name','0692222222');
insert into followups values
 (1,'${a}',1,current_date+1,(current_date+1+'14:15'::time) at time zone 'Europe/Tirane',false,'a-note'),
 (2,'${a}',2,current_date+1,null,false,'wrong-owner-note'),
 (3,'${b}',2,current_date+1,null,false,'b-note');
`);
await db.exec(fs.readFileSync(new URL('../supabase/migrations/20261215210000_cms_calendar_pilot.sql',import.meta.url),'utf8'));
const sql=async(q,params=[])=>db.query(q,params);
const login=async(uid,aal='aal2')=>{await sql('reset role');await sql('set role authenticated');await sql("select set_config('test.uid',$1,false),set_config('test.aal',$2,false)",[uid,aal]);};
const setting=async(action='status',p=null,h=null)=>(await sql('select cms_calendar_settings($1,$2,$3) as x',[action,p,h])).rows[0].x;
const feed=async h=>(await sql('select cms_calendar_feed($1) as x',[h])).rows[0].x;
await login(a);
assert.deepEqual(await setting(),{enabled:false});
await assert.rejects(feed(await hash(1)),/permission denied/);
await assert.rejects(sql('select * from extra_cms_private.cms_calendar_subscriptions'),/permission denied/);
await sql('set role anon');
await assert.rejects(setting(),/permission denied/);
await sql('reset role');
await sql('insert into extra_cms_private.cms_calendar_pilot values($1),($2)',[a,b]);
await login(a,'aal1');assert.deepEqual(await setting(),{enabled:false});
await login(a);
const ah=await hash(1),ag=await hash(2),bh=await hash(3),newA=await hash(4);
assert.deepEqual(await setting('enable','apple',ah),{enabled:true,providers:{apple:true}});
assert.deepEqual(await setting('enable','google',ag),{enabled:true,providers:{apple:true,google:true}});
await login(b);assert.deepEqual(await setting(),{enabled:true,providers:{}});
await setting('enable','apple',bh);
await sql('set role service_role');
const before=await feed(ah);
assert.deepEqual(before.map(x=>x.kind).sort(),['call','followup']);
assert.equal((await feed(ag)).length,2);
assert.deepEqual((await feed(bh)).map(x=>x.kind).sort(),['event','followup']);
assert.equal(await feed(await hash(9)),null);
const rendered=calendar(before);
assert.doesNotMatch(rendered,/Private|secret|0691234567|a-note|wrong-owner/);
assert.match(rendered,/SUMMARY:Telefonatë\r\n/);
assert.match(rendered,/SUMMARY:Follow up\r\n/);
assert.doesNotMatch(rendered,/ATTENDEE|VALARM/);
const components=new ICAL.Component(ICAL.parse(rendered)).getAllSubcomponents('vevent');
assert.equal(components.length,2);
const dateOnly=new ICAL.Component(ICAL.parse(calendar(await feed(bh)))).getAllSubcomponents('vevent');
assert(dateOnly.every(event=>event.getFirstPropertyValue('dtstart').isDate));
await sql('reset role');
await sql("update agenda_events set start_time='12:00',end_time='13:00' where id=1");
const shifted=(await feed(ah)).find(x=>x.kind==='call'),old=before.find(x=>x.kind==='call');
assert.equal(shifted.uid,old.uid);assert.equal((Date.parse(shifted.starts)-Date.parse(old.starts))/3600000,2);
await sql("update agenda_events set owner_id=$1 where id=1",[b]);
assert(!(await feed(ah)).some(x=>x.kind==='call'));assert((await feed(bh)).some(x=>x.kind==='call'));
await sql("update followups set completed=true where id=1");assert.deepEqual(await feed(ah),[]);
await sql("delete from agenda_events where id=1");assert(!(await feed(bh)).some(x=>x.kind==='call'));
await login(a);
await setting('enable','apple',newA);
await sql('set role service_role');assert.equal(await feed(ah),null);assert.deepEqual(await feed(ag),[]);
await login(a);await setting('disable','apple');
await sql('set role service_role');assert.equal(await feed(newA),null);
await sql('reset role');
await sql('update profiles set is_active=false where id=$1',[a]);assert.equal(await feed(ag),null);
assert.doesNotMatch(calendar([{uid:'invalid\r\nBEGIN:VEVENT',kind:'call',day:'2026-12-16'}]),/BEGIN:VEVENT/);
console.log('Calendar SQL + RFC 5545: opt-in, revocation, AAL, agent isolation, timed/all-day, reassignment, completion, no private details');
