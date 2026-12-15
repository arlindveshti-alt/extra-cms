import { calendar, sha256 } from './ical.mjs';

const headers={
 'Cache-Control':'private, no-store, max-age=0',
 'X-Content-Type-Options':'nosniff',
 'X-Robots-Tag':'noindex, nofollow, noarchive',
 'Referrer-Policy':'no-referrer',
};
const absent=()=>new Response(null,{status:404,headers});
Deno.serve(async req=>{
 try{
  if(req.method!=='GET'&&req.method!=='HEAD') return new Response(null,{status:405,headers:{...headers,Allow:'GET, HEAD'}});
  const url=new URL(req.url),key=url.searchParams.get('key');
  if(!url.pathname.endsWith('/cms-calendar/feed.ics')||!key||!/^[a-f0-9]{64}$/.test(key))return absent();
  const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const base=Deno.env.get('SUPABASE_URL');
  if(!service||!base)return new Response(null,{status:503,headers});
  const res=await fetch(base+'/rest/v1/rpc/cms_calendar_feed',{
   method:'POST',headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'},
   body:JSON.stringify({p_hash:await sha256(key)}),signal:AbortSignal.timeout(7000)
  });
  if(!res.ok)return new Response(null,{status:503,headers});
  const data=await res.json();
  if(!Array.isArray(data))return absent();
  return new Response(req.method==='HEAD'?null:calendar(data),{
   headers:{...headers,'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'inline; filename="extra-cms.ics"'}
  });
 }catch{return new Response(null,{status:503,headers});}
});
