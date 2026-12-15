import webpush from "npm:web-push@3.6.7";
import {createClient} from "npm:@supabase/supabase-js@2";
const origin="https://extra-cms-git-extra-cms-phone-test-arlindveshti-alts-projects.vercel.app";
const deadline=1797343319153, inviteDigest="c24f4e40ad73be122fba208632db755ef4a598c9eb6d4db22d87389fbf5ded60";
const project="https://lkidosmbyubcdodlnwbr.supabase.co";
const headers={"content-type":"application/json","cache-control":"no-store","access-control-allow-origin":origin,
 "access-control-allow-headers":"authorization,content-type","access-control-allow-methods":"POST,OPTIONS","vary":"origin"};
const res=(value:unknown,code=200)=>new Response(JSON.stringify(value),{status:code,headers});
const eq=(x:string,y:string)=>{let d=x.length^y.length;for(let n=0;n<y.length;n++)d|=(x.charCodeAt(n)||0)^y.charCodeAt(n);return d===0;};
const b64=(x:unknown,n:number)=>typeof x==="string"&&x.length===n&&/^[A-Za-z0-9_-]+$/.test(x);
const endpointOk=(x:unknown)=>{try{if(typeof x!=="string"||x.length>2048)return false;const u=new URL(x);
 return u.protocol==="https:"&&u.hostname==="fcm.googleapis.com"&&!u.port&&!u.hash&&!u.username&&!u.password;}catch{return false;}};
Deno.serve(async req=>{
 if(Date.now()>deadline||Deno.env.get("SUPABASE_URL")!==project)return res(null,404);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return res(null,405);
 const db=createClient(project,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"",{auth:{persistSession:false}});
 const runner=req.headers.get("x-cms-runner-secret");
 if(runner){
   if(!/^[a-f0-9-]{72}$/.test(runner))return res(null,403);
   const {data:k}=await db.rpc("cms_pilot_keys",{secret:runner});if(!k)return res(null,403);
   const {data:jobs,error}=await db.rpc("cms_claim_push_jobs");if(error)return res(null,503);
   for(const j of jobs||[]){
     const {data:row}=await db.from("cms_push_queue").select("id,expires_at,sent_device_ids").eq("id",j.job_id).eq("owner_id",j.owner_id).eq("picked_at",j.picked_at).eq("state","working").maybeSingle();
     if(!row)continue;
     const {data:devices,error:e}=await db.from("cms_push_devices").select("id,endpoint,p256dh,auth_key").eq("owner_id",j.owner_id);
     let state=e?"queued":"discarded";
     if(!e&&devices?.length){
       const d=devices[0];
       if(row.sent_device_ids.includes(d.id))state="sent";
       else if(endpointOk(d.endpoint)&&new Date(row.expires_at).getTime()>Date.now()){
         try{
           const r=await webpush.sendNotification({endpoint:d.endpoint,keys:{p256dh:d.p256dh,auth:d.auth_key}},
            JSON.stringify({kind:j.kind,id:String(j.job_id)}),{vapidDetails:{subject:"https://extra-cms.vercel.app",publicKey:k.publicKey,privateKey:k.privateKey},TTL:80,timeout:4500,urgency:"high",topic:"extra-cms-"+j.job_id});
           console.info("CMS isolated push",j.kind,r.statusCode);
           state="sent";
         }catch(err){const code=(err as {statusCode?:number}).statusCode;console.info("CMS isolated push failure",j.kind,code||0);
           state=code===404||code===410?"discarded":"queued";
         }
       }
       await db.from("cms_push_queue").update({state,...(state==="sent"?{sent_device_ids:[d.id]}:{})}).eq("id",j.job_id).eq("owner_id",j.owner_id).eq("state","working").eq("picked_at",j.picked_at);
     }else await db.from("cms_push_queue").update({state}).eq("id",j.job_id).eq("owner_id",j.owner_id).eq("state","working").eq("picked_at",j.picked_at);
   }
   return res({ok:true});
 }
 if(req.headers.get("origin")!==origin)return res(null,403);
 const invite=req.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]{32})$/)?.[1];
 if(!invite)return res(null,403);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(invite))),x=>x.toString(16).padStart(2,"0")).join("");
 if(!eq(digest,inviteDigest))return res(null,403);
 const raw=await req.text();if(raw.length>4096)return res(null,413);
 let body;try{body=JSON.parse(raw);}catch{return res(null,400);}
 if(body?.status===true){const {data,error}=await db.rpc("cms_pilot_status");return error?res(null,503):res(data);}
 const sub=body?.subscription, k=body?.signing;
 if(!endpointOk(sub?.endpoint)||!b64(sub?.keys?.p256dh,87)||!b64(sub?.keys?.auth,22)||!b64(k?.publicKey,87)||!b64(k?.privateKey,43))return res(null,422);
 const {data,error}=await db.rpc("cms_pilot_start",{endpoint:sub.endpoint,p256:sub.keys.p256dh,authkey:sub.keys.auth,keys:{publicKey:k.publicKey,privateKey:k.privateKey}});
 return error?res(null,503):res(data,data?.started?202:409);
});