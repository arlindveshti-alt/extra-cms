import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";
const get=(k:string)=>Deno.env.get(k)||"";
const safeOrigins=new Set(["https://extra-cms.vercel.app"]);
const knownHosts=new Set(["fcm.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com","notify.windows.com"]);
const MAX_TTL=120;
function validEndpoint(raw:string){
  try{const u=new URL(raw);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&!u.hash&&
    (knownHosts.has(u.hostname)||u.hostname.endsWith(".push.apple.com")||u.hostname.endsWith(".notify.windows.com"));}
  catch{return false;}
}
function stableEqual(a:string,b:string){
  const x=new TextEncoder().encode(a),y=new TextEncoder().encode(b);
  if(x.length!==y.length||y.length<32)return false;
  let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;
}
function json(body:unknown,status=200,cors:HeadersInit={}){
  return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store",...cors}});
}
Deno.serve(async req=>{
  const origin=req.headers.get("origin")||"";
  const cors=safeOrigins.has(origin)?{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"GET,OPTIONS","Vary":"Origin"}:{};
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  const offeredRunner=req.headers.get("x-cms-runner-secret")||"";
  if(req.method==="GET"&&!safeOrigins.has(origin))return json({enabled:false},403,cors);
  if(req.method!=="GET"&&(req.method!=="POST"||!(/^[0-9a-f]{64}$/.test(offeredRunner))))
    return json({error:"Unauthorized"},401);
  if(!get("SUPABASE_SERVICE_ROLE_KEY")||!get("SUPABASE_URL"))return json({error:"Not configured"},503,cors);
  const sb=createClient(get("SUPABASE_URL"),get("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
  let {data:keys,error:keyError}=await sb.rpc("cms_push_service_keys");
  if(keyError||!keys?.runner)return json({error:"Not configured"},503,cors);
  if(req.method==="POST"&&!stableEqual(offeredRunner,keys.runner))return json({error:"Unauthorized"},401);
  if(req.method==="GET"&&!keys.publicKey){
    const generated=webpush.generateVAPIDKeys();
    const stored=await sb.rpc("cms_push_service_keys",{p_public:generated.publicKey,p_private:generated.privateKey});
    keys=stored.data;
    if(stored.error||!keys?.publicKey)return json({error:"Not configured"},503,cors);
  }
  const {publicKey,privateKey}=keys;
  if(!publicKey||!privateKey)return json({error:"Not configured"},503,cors);
  if(req.method==="GET")return json({publicKey},200,cors);
  const mailto="mailto:info@extra-realty.com";
  webpush.setVapidDetails(mailto,publicKey,privateKey);
  const {data:jobs,error}=await sb.rpc("cms_claim_push_jobs");
  if(error)return json({error:"Queue unavailable"},503);
  for(const job of jobs||[]){
    const {data:owner}=await sb.from("profiles").select("is_active").eq("id",job.owner_id).maybeSingle();
    const currentJob=()=>sb.from("cms_push_queue").select("state,expires_at,sent_device_ids")
      .eq("id",job.job_id).eq("owner_id",job.owner_id).eq("picked_at",job.picked_at).eq("state","working").maybeSingle();
    let {data:current}=await currentJob();
    if(!current)continue;
    let state="sent";
    if(!owner?.is_active||new Date(current.expires_at).getTime()<=Date.now())state="discarded";
    else {
      const {data:devices,error:listError}=await sb.from("cms_push_devices").select("id,endpoint,p256dh,auth_key").eq("owner_id",job.owner_id);
      if(listError)state="queued";
      else if(!devices?.length)state="discarded";
      else {
        let failed=false;
        for(const candidate of devices){
          ({data:current}=await currentJob());
          if(!current)break;
          const remaining=Math.floor((new Date(current.expires_at).getTime()-Date.now())/1000);
          if(remaining<1)break;
          const delivered:string[]=current.sent_device_ids;
          if(delivered.includes(candidate.id))continue;
          const {data:device,error:deviceError}=await sb.from("cms_push_devices").select("id,endpoint,p256dh,auth_key")
            .eq("id",candidate.id).eq("owner_id",job.owner_id).maybeSingle();
          if(deviceError){failed=true;continue;}
          if(!device)continue;
          if(!validEndpoint(device.endpoint)){await sb.from("cms_push_devices").delete().eq("id",device.id);continue;}
          const {data:detail,error:detailError}=await sb.rpc("cms_push_notice",{p_job:job.job_id,p_picked:job.picked_at});
          if(detailError){failed=true;break;}
          if(!detail)break;
          try{
            await webpush.sendNotification({endpoint:device.endpoint,keys:{p256dh:device.p256dh,auth:device.auth_key}},
              JSON.stringify({kind:job.kind,id:String(job.job_id),detail}),{TTL:Math.min(MAX_TTL,remaining),timeout:3500,urgency:"normal",topic:"extra-"+String(job.job_id)});
            const {error:saveError}=await sb.from("cms_push_queue").update({sent_device_ids:[...delivered,device.id]})
              .eq("id",job.job_id).eq("owner_id",job.owner_id).eq("picked_at",job.picked_at).eq("state","working");
            if(saveError){failed=true;break;}
          }catch(err){
            const status=(err as {statusCode?:number}).statusCode;
            if(status===404||status===410)await sb.from("cms_push_devices").delete().eq("id",device.id);
            else failed=true;
          }
        }
        if(!current)continue;
        state=failed?"queued":current.sent_device_ids.length?"sent":"discarded";
        if(!failed&&state==="discarded"){
          // A success on the last device may have updated the row after the last read.
          const latest=await currentJob();
          if(latest.data?.sent_device_ids.length)state="sent";
        }
      }
    }
    await sb.from("cms_push_queue").update({state}).eq("id",job.job_id).eq("picked_at",job.picked_at).eq("state","working");
  }
  return json({ok:true});
});