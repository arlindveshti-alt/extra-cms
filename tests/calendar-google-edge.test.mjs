import assert from 'node:assert/strict';
import {scope,open} from '../supabase/functions/cms-calendar-google/google.mjs';
const origin='https://demo.vercel.app',base='https://fixture.supabase.co',fn=base+'/functions/v1/cms-calendar-google',user='fixture.crm.token';
const owner='00000000-0000-4000-8000-000000000001',tag='d'.repeat(32);
const wrap='a'.repeat(64),runner='b'.repeat(64);
const cfg={SUPABASE_URL:base,SUPABASE_ANON_KEY:'fixture-anon',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',
 CMS_CALENDAR_APP_ORIGIN:origin,CMS_GOOGLE_CLIENT_ID:'fixture-client',CMS_GOOGLE_CLIENT_SECRET:'fixture-google-secret',
 CMS_GOOGLE_ENCRYPTION_KEY:wrap,CMS_GOOGLE_RUNNER:runner};
let server,pending,link;
const calls=[],json=(data,status=200)=>Response.json(data,{status});
globalThis.Deno={env:{get:k=>cfg[k]},serve:fn=>{server=fn;}};
globalThis.fetch=async (raw,opts={})=>{
 const u=new URL(raw),path=u.pathname,auth=opts.headers?.Authorization,method=opts.method;
 const data=opts.body instanceof URLSearchParams?Object.fromEntries(opts.body):opts.body?JSON.parse(opts.body):null;
 calls.push({path,method,data,auth,query:u.search});
 if(u.origin===base){
  if(path.endsWith('/cms_google_calendar_actor')){
   assert.equal(auth,'Bearer '+user);return json({owner,session:'fixture-session',health:link?'ready':'off'});
  }
  assert.equal(auth,'Bearer fixture-service');
  if(path.endsWith('/cms_google_oauth_begin')){pending=data;return json(true);}
  if(path.endsWith('/cms_google_oauth_claim')){
   const claim=pending&&pending.p_state===data.p_state?{owner_id:owner,verifier_box:pending.p_box}:null;
   pending=null;return json(claim);
  }
  if(path.endsWith('/cms_google_oauth_finish')){link=data;return json(true);}
  if(path.endsWith('/cms_google_calendar_jobs'))return json(link?[{owner_id:owner,tag,refresh_box:link.p_box,lease:'fixture-lease',calendar_id:link.p_calendar}]:[]);
  if(path.endsWith('/cms_google_calendar_items')){
   assert.equal(data.p_owner,owner);assert.equal(data.p_lease,'fixture-lease');
   return json([{uid:'f'.repeat(32),kind:'meeting',day:'2026-12-16',starts:'2026-12-16T09:00:00Z',ends:null}]);
  }
  if(path.endsWith('/cms_google_calendar_links')&&(method==='PATCH'||method==='DELETE'))return new Response(null,{status:204});
  if(path.endsWith('/cms_google_oauth_state')&&method==='DELETE')return new Response(null,{status:204});
 }
 if(u.origin==='https://oauth2.googleapis.com'){
  assert.equal(data.client_id,'fixture-client');
  if(data.grant_type==='refresh_token')assert.equal(data.refresh_token,'fixture-refresh');
  else assert(data.code_verifier.length>=43);
  return json({access_token:'fixture-google-access',refresh_token:'fixture-refresh',scope});
 }
 if(u.origin==='https://www.googleapis.com'){
  assert.equal(auth,'Bearer fixture-google-access');
  if(path==='/calendar/v3/calendars')return json({id:'extra-only@group.calendar.google.com'});
  if(method==='GET'){assert.equal(u.searchParams.get('privateExtendedProperty'),'extraCms='+tag);return json({items:[]});}
  if(method==='POST'){
   assert.equal(u.searchParams.get('sendUpdates'),'none');
   assert.equal(data.summary,'Takim');assert.equal(data.visibility,'private');
   assert.equal(data.reminders.overrides[0].minutes,10);
   return json({id:data.id});
  }
 }
 throw new Error('unexpected fixture route '+path);
};
await import('../supabase/functions/cms-calendar-google/index.ts');
const call=(path,headers={},method='POST')=>server(new Request(fn+'/'+path,{method,headers}));
assert.equal((await call('start',{origin:'https://unrelated.invalid'})).status,403);
assert.equal((await call('start',{origin})).status,401);
assert.equal((await call('worker')).status,401);
assert.equal(calls.length,0);
const front={origin,authorization:'Bearer '+user};
assert.deepEqual(await (await call('status',front)).json(),{available:true,health:'off'});
const staged=await (await call('start',front)).json();
const consent=new URL(staged.url),state=consent.searchParams.get('state');
assert.equal(consent.searchParams.get('scope'),scope);
const done=await call('google-callback?state='+state+'&code=fixture',{},'GET');
assert.equal(done.headers.get('location'),origin+'/#calendar-connected');
assert.equal(await open(wrap,'google-refresh:'+owner,link.p_box),'fixture-refresh');
assert(!JSON.stringify(link).includes('fixture-refresh'));
const replay=await call('google-callback?state='+state+'&code=fixture',{},'GET');
assert.equal(replay.headers.get('location'),origin+'/#calendar-expired');
assert.equal((await call('worker',{'x-cms-calendar-runner':runner})).status,200);
assert.equal(calls.filter(x=>x.method==='POST'&&x.path.includes('@group.calendar.google.com')&&x.path.endsWith('/events')).length,0); // provider IDs are URL-escaped
assert(calls.some(x=>x.method==='POST'&&x.path.includes('extra-only%40group.calendar.google.com')&&x.path.endsWith('/events')));
assert((await call('disconnect',front)).ok);
console.log('Google Edge contract: origin and auth, consent callback, replay denial, isolated export, and disconnect (mock Google)');
