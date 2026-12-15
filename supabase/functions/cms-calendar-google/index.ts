import {authorize,changes,digest,eventBody,hex,open,random,scope,seal} from './google.mjs';
const env=(k)=>Deno.env.get(k)||'';
const base=env('SUPABASE_URL'),anon=env('SUPABASE_ANON_KEY'),service=env('SUPABASE_SERVICE_ROLE_KEY');
const origin=env('CMS_CALENDAR_APP_ORIGIN'),client=env('CMS_GOOGLE_CLIENT_ID'),secret=env('CMS_GOOGLE_CLIENT_SECRET');
const box=env('CMS_GOOGLE_ENCRYPTION_KEY'),runner=env('CMS_GOOGLE_RUNNER');
const path='/functions/v1/cms-calendar-google',redirect=base+path+'/google-callback';
const defaults={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const allowed=()=>/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin)&&/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(base);
const ready=()=>allowed()&&!!client&&!!secret&&!!service&&/^[a-f0-9]{64}$/.test(box);
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, content-type','Access-Control-Allow-Methods':'POST, OPTIONS',Vary:'Origin'};
const reply=(data,status=200)=>Response.json(data,{status,headers:{...defaults,...cors}});
function back(state){
 // Static front-end origin, with no authorization codes or tokens in the redirect.
 return new Response(null,{status:303,headers:{...defaults,Location:origin+'/#calendar-'+state}});
}
async function rest(route,bearer,apikey,body,method='POST',queryHeaders={}){
 const r=await fetch(base+'/rest/v1/'+route,{method,headers:{apikey,Authorization:'Bearer '+bearer,'Content-Type':'application/json',...queryHeaders},
   ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(6500)});
 if(!r.ok)throw new Error('Database unavailable');
 return r.status===204?null:await r.json();
}
const rpc=(name,body={},bearer=service,apikey=service)=>rest('rpc/'+name,bearer,apikey,body);
async function googleToken(params){
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({...params,client_id:client,client_secret:secret}),signal:AbortSignal.timeout(8500)});
 const data=await r.json();
 if(!r.ok||!data.access_token)throw new Error(data.error==='invalid_grant'?'reauthorize':'provider unavailable');
 return data;
}
async function api(resource,token,method='GET',payload,etag){
 return await fetch('https://www.googleapis.com/calendar/v3/'+resource,{method,
  headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...(etag?{'If-Match':etag}:{})},
  ...(payload===undefined?{}:{body:JSON.stringify(payload)}),signal:AbortSignal.timeout(8500)});
}
async function callback(u){
 const state=u.searchParams.get('state')??'',code=u.searchParams.get('code')??'';
 if(!/^[A-Za-z0-9_-]{43}$/.test(state)||!code||code.length>4096)return back('cancelled');
 const hash=hex(await digest(state));
 const pending=await rpc('cms_google_oauth_claim',{p_state:hash});
 if(!pending)return back('expired');
 let calendarId='',token='';
 try{
  const verifier=await open(box,'google-state:'+hash,pending.verifier_box);
  const data=await googleToken({code,code_verifier:verifier,grant_type:'authorization_code',redirect_uri:redirect});
  token=data.access_token;
  const granted=String(data.scope??'').split(/\s+/);
  if(!data.refresh_token||granted.length!==1||granted[0]!==scope)throw new Error('unexpected scope');
  const key=await seal(box,'google-refresh:'+pending.owner_id,data.refresh_token);
  const cal=await api('calendars',token,'POST',{summary:'Extra CMS',timeZone:'Europe/Tirane',description:'Kopje vetëm për lexim nga Extra CMS. Ndryshimet bëhen në Extra CMS.'});
  if(!cal.ok)throw new Error('calendar unavailable');
  calendarId=(await cal.json()).id;
  if(typeof calendarId!=='string'||!calendarId||calendarId.length>512)throw new Error('invalid calendar');
  const ok=await rpc('cms_google_oauth_finish',{p_state:hash,p_calendar:calendarId,p_box:key,p_tag:hex(crypto.getRandomValues(new Uint8Array(16)))});
  if(ok!==true)throw new Error('expired or duplicate');
  return back('connected');
 }catch{
  // A failed setup may have just created an empty calendar. Don't delete a
  // potentially adopted calendar on an ambiguous database timeout.
  return back('failed');
 }
}
function match(a,b){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
function query(table,filters){return table+'?'+new URLSearchParams(filters).toString();}
async function sync(job){
 const filter={owner_id:'eq.'+job.owner_id,lease:'eq.'+job.lease};
 let health='ready',delay=90_000;
 try{
  const desired=await rpc('cms_google_calendar_items',{p_owner:job.owner_id,p_lease:job.lease});
  if(desired===null)return;
  if(!Array.isArray(desired)||desired.length>1000)throw new Error('too many items');
  const refresh=await open(box,'google-refresh:'+job.owner_id,job.refresh_box);
  const tokens=await googleToken({grant_type:'refresh_token',refresh_token:refresh});
  const token=tokens.access_token, route='calendars/'+encodeURIComponent(job.calendar_id)+'/events';
  const managed=[],seen=new Set();let next='';
  for(let i=0;i<6;i++){
   const qs=new URLSearchParams({privateExtendedProperty:'extraCms='+job.tag,maxResults:'250',showDeleted:'false'});
   if(next)qs.set('pageToken',next);
   const result=await api(route+'?'+qs,token);
   if(result.status===404||result.status===410)throw new Error('reauthorize');
   if(!result.ok)throw new Error('provider unavailable');
   const d=await result.json();managed.push(...(d.items??[]));next=d.nextPageToken??'';
   if(!next)break;
   if(seen.has(next))throw new Error('pagination error');
   seen.add(next);
  }
  if(next)throw new Error('incomplete snapshot');
  const needs=changes(await Promise.all(desired.map(row=>eventBody(row,job.tag))),managed,job.tag);
  if(needs.length>12)delay=35_000;
  if(needs.length){
   const stillAllowed=await rpc('cms_google_calendar_items',{p_owner:job.owner_id,p_lease:job.lease});
   if(stillAllowed===null)return;
  }
  const start=Date.now();
  for(const op of needs.slice(0,12)){
   if(Date.now()-start>18_000){delay=35_000;break;}
   const item=route+'/'+encodeURIComponent(op.id)+'?sendUpdates=none';
   const edit={...op.data};
   delete edit.id;
   const result=op.action==='add'?await api(route+'?sendUpdates=none',token,'POST',op.data):
    op.action==='edit'?await api(item,token,'PATCH',edit,op.etag):await api(item,token,'DELETE',undefined,op.etag);
   if(result.ok||(op.action==='remove'&&[404,410].includes(result.status)))continue;
   if([409,412].includes(result.status)){health='waiting';delay=60_000;break;}
   throw new Error('provider declined change');
  }
 }catch(e){health=e?.message==='reauthorize'?'reauthorize':'waiting';delay=300_000;}
 await rest(query('cms_google_calendar_links',filter),service,service,{health,lease:null,next_check:new Date(Date.now()+delay).toISOString(),last_checked:new Date().toISOString()},'PATCH',{Prefer:'return=minimal'});
}

Deno.serve(async req=>{
 const url=new URL(req.url),p=url.pathname.split('/').pop();
 if(!allowed())return new Response(null,{status:503,headers:defaults});
 if(p==='google-callback'&&req.method==='GET')return ready()?await callback(url).catch(()=>back('failed')):back('failed');
 if(p==='worker'&&req.method==='POST'){
  if(!ready()||!runner||runner.length<32||!match(req.headers.get('x-cms-calendar-runner')??'',runner))return new Response(null,{status:401,headers:defaults});
  try{
   const jobs=await rpc('cms_google_calendar_jobs');
   await Promise.all(jobs.map(sync));
   return Response.json({checked:jobs.length},{headers:defaults});
  }catch{return new Response(null,{status:503,headers:defaults});}
 }
 if(req.headers.get('origin')!==origin)return new Response(null,{status:403,headers:defaults});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...defaults,...cors}});
 if(req.method!=='POST'||!['status','start','disconnect'].includes(p??''))return reply({error:'not found'},404);
 const token=req.headers.get('authorization')??'';
 if(!/^Bearer [A-Za-z0-9_.-]+$/.test(token)||token.length>6000)return reply({error:'unauthorized'},401);
 try{
  const actor=await rpc('cms_google_calendar_actor',{},token.slice(7),anon);
  if(!actor?.owner||!actor.session)return reply({error:'unauthorized'},401);
  if(p==='status')return reply({available:ready(),health:actor.health});
  if(p==='disconnect'){
   await rest(query('cms_google_calendar_links',{owner_id:'eq.'+actor.owner}),service,service,undefined,'DELETE',{Prefer:'return=minimal'});
   await rest(query('cms_google_oauth_state',{owner_id:'eq.'+actor.owner}),service,service,undefined,'DELETE',{Prefer:'return=minimal'});
   return reply({health:'off'});
  }
  if(!ready())return reply({error:'not configured'},503);
  const state=random(),hash=hex(await digest(state)),verifier=random(64);
  const ok=await rpc('cms_google_oauth_begin',{p_owner:actor.owner,p_session:actor.session,p_state:hash,p_box:await seal(box,'google-state:'+hash,verifier)});
  if(ok!==true)return reply({error:'already connected or pending'},409);
  return reply({url:await authorize(client,redirect,state,verifier)});
 }catch{return reply({error:'unavailable'},503);}
});
