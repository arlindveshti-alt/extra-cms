import {createClient} from "npm:@supabase/supabase-js@2";
import {freshTotp,validAgentTarget} from "./rules.ts";
const production="https://extra-cms.vercel.app";
const read=(k:string)=>Deno.env.get(k)||"";
const opts={auth:{autoRefreshToken:false,persistSession:false}};
const headers={"Content-Type":"application/json","Cache-Control":"no-store","Access-Control-Allow-Origin":production,"Access-Control-Allow-Methods":"POST,OPTIONS","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Vary":"Origin"};
const out=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
Deno.serve(async (req)=>{
 if(req.headers.get("origin")!==production)return out({error:"Forbidden"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return out({error:"Not allowed"},405);
 const token=(req.headers.get("authorization")||"").match(/^Bearer ([A-Za-z0-9._-]+)$/)?.[1];
 if(!token)return out({error:"Unauthorized"},401);
 const url=read("SUPABASE_URL"), anon=read("SUPABASE_ANON_KEY"), service=read("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!service)return out({error:"Not configured"},503);
 const verifier=createClient(url,anon,opts), supabase=createClient(url,service,opts);
 const {data:verified,error:verificationError}=await verifier.auth.getClaims(token);
 const jwt=verified?.claims;
 if(verificationError||!jwt?.sub||!jwt.session_id||!freshTotp(jwt,Math.floor(Date.now()/1000)))return out({error:"Fresh administrator authenticator code required"},403);
 const {data:callerOk,error:callerError}=await supabase.rpc("cms_live_recovery_admin",{caller:jwt.sub,sess:jwt.session_id});
 if(callerError||callerOk!==true)return out({error:"Administrator access required"},403);
 let body;
 try{const raw=await req.text();if(raw.length>4096)throw Error();body=JSON.parse(raw);}
 catch{return out({error:"Invalid request"},400);}
 const target=String(body?.target_user_id||""), reason=String(body?.reason||"").trim();
 if(!uuid.test(target)||body?.identity_verified!==true||reason.length<10||reason.length>240)return out({error:"Verify the agent and provide a reason"},400);
 const {data:p,error:profileError}=await supabase.from("profiles").select("email,role,is_active").eq("id",target).maybeSingle();
 if(profileError||!p||!validAgentTarget(jwt.sub,target,p.is_active,p.role))return out({error:"Not an eligible agent"},403);
 const {data:au,error:auError}=await supabase.auth.admin.getUserById(target);
 if(auError||!au?.user?.email_confirmed_at||au.user.email?.toLowerCase()!==p.email.toLowerCase())return out({error:"The recovery address is unverified"},409);
 const minAgo=new Date(Date.now()-300000).toISOString();
 const {count,error:rateError}=await supabase.from("cms_mfa_recovery_audit").select("id",{count:"exact",head:true}).eq("target_id",target).gte("requested_at",minAgo);
 if(rateError||count===null)return out({error:"Audit unavailable"},503);
 if(count>0)return out({error:"A recent recovery already exists"},429);
 const {data:a,error:auditError}=await supabase.from("cms_mfa_recovery_audit").insert({actor_id:jwt.sub,target_id:target,reason}).select("id").single();
 if(auditError||!a)return out({error:"Audit unavailable"},503);
 let locked=false;
 try{
  const factors=await supabase.auth.admin.mfa.listFactors({userId:target});
  if(factors.error)throw factors.error;
  // A random replacement is never returned. GoTrue admin password change revokes every auth session.
  const bytes=crypto.getRandomValues(new Uint8Array(38));
  const temporary="Aa9!"+Array.from(bytes,x=>x.toString(16).padStart(2,"0")).join("").slice(0,60);
  const updated=await supabase.auth.admin.updateUserById(target,{password:temporary});
  if(updated.error)throw updated.error;
  locked=true;
  for(const factor of factors.data?.factors||[]){
   const removed=await supabase.auth.admin.mfa.deleteFactor({userId:target,id:factor.id});
   if(removed.error)throw removed.error;
  }
  const delivery=await verifier.auth.resetPasswordForEmail(au.user.email,{redirectTo:production});
  if(delivery.error)throw delivery.error;
  await supabase.from("cms_mfa_recovery_audit").update({status:"sent",completed_at:new Date().toISOString()}).eq("id",a.id);
  return out({ok:true});
 }catch{
  await supabase.from("cms_mfa_recovery_audit").update({status:locked?"failed_after_lock":"failed_before_lock",completed_at:new Date().toISOString()}).eq("id",a.id);
  return out({error:locked?"Account secured; recovery delivery or factor removal failed. Review the audit and retry.":"Recovery failed before password or sessions changed."},503);
 }
});