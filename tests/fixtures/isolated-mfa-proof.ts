import {createClient} from "npm:@supabase/supabase-js@2";
const project="https://lkidosmbyubcdodlnwbr.supabase.co";
const env=(key:string)=>Deno.env.get(key)||"";
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const answer=(v:unknown,status=200)=>Response.json(v,{status,headers:{"Cache-Control":"no-store"}});
const ok=(assertion:unknown)=>{if(!assertion)throw Error("assertion failed");};
const password=()=>("Qz7!"+crypto.randomUUID()+crypto.randomUUID()).slice(0,64);
const equal=(a:string,b:string)=>{
  if(a.length!==b.length||b.length!==64)return false;
  let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);
  return d===0;
};
async function totp(secret:string){
  let v=0,bits=0;const material=[];
  for(const c of secret.toUpperCase().replace(/=+$/,'')){
    const i="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c);ok(i>=0);
    v=(v<<5)|i;bits+=5;
    if(bits>=8){bits-=8;material.push((v>>>bits)&255);}
  }
  const key=await crypto.subtle.importKey("raw",Uint8Array.from(material),{name:"HMAC",hash:"SHA-1"},false,["sign"]);
  const b=new ArrayBuffer(8);new DataView(b).setBigUint64(0,BigInt(Math.floor(Date.now()/30000)));
  const mac=new Uint8Array(await crypto.subtle.sign("HMAC",key,b));
  const o=mac[mac.length-1]&15;
  const n=(new DataView(mac.buffer).getUint32(o)&0x7fffffff)%1000000;
  return String(n).padStart(6,"0");
}
Deno.serve(async req=>{
 if(env("SUPABASE_URL")!==project)return answer({error:"not an isolated project"},403);
 const offered=req.headers.get("x-cms-runner-secret")||"";
 if(req.method!=="POST"||!/^[0-9a-f]{64}$/.test(offered))return answer({error:"unauthorized"},401);
 const service=createClient(project,env("SUPABASE_SERVICE_ROLE_KEY"),options);
 const {data:internal,error}=await service.rpc("cms_push_service_keys");
 if(error||!equal(offered,internal?.runner||""))return answer({error:"unauthorized"},401);
 const next=()=>createClient(project,env("SUPABASE_ANON_KEY"),options);
 let step="create_synthetic_accounts",auditId:number|null=null;
 const ids:string[]=[];
 let checks:Record<string,boolean>={};
 let failed=false;
 try{
   const fixture=async(role:string)=>{
     const email="extra-mfa-"+crypto.randomUUID()+"@example.invalid",pass=password();
     const a=await service.auth.admin.createUser({email,password:pass,email_confirm:true});
     const id=a.data?.user?.id;ok(!a.error&&id);
     ids.push(id!);
     const p=await service.from("profiles").upsert({id,email,role,is_active:true},{onConflict:"id"});
     ok(!p.error);
     const login=next();
     const result=await login.auth.signInWithPassword({email,password:pass});
     ok(!result.error);
     return {id:id!,email,pass,login};
   };
   const administrator=await fixture("admin");const agent=await fixture("agent");
   const seed=await service.from("cms_mfa_probe_fixture").insert({owner_id:agent.id});ok(!seed.error);
   const see=async (client:ReturnType<typeof next>)=>{
     const r=await client.from("cms_mfa_probe_fixture").select("owner_id").eq("owner_id",agent.id);
     return !r.error&&r.data?.length===1;
   };
   step="unenrolled_agent_normal";ok(await see(agent.login));checks.unenrolled_agent_normal=true;
   const setup=async (client:ReturnType<typeof next>,wrongFirst=false)=>{
     const en=await client.auth.mfa.enroll({factorType:"totp"});
     ok(!en.error&&en.data?.id&&en.data?.totp?.secret);
     let valid=await totp(en.data!.totp.secret);
     if(wrongFirst){
       const wrong=(valid[0]==="0"?"1":"0")+valid.slice(1);
       const r=await client.auth.mfa.challengeAndVerify({factorId:en.data!.id,code:wrong});
       ok(r.error);checks.invalid_code_rejected=true;
       valid=await totp(en.data!.totp.secret);
     }
     const done=await client.auth.mfa.challengeAndVerify({factorId:en.data!.id,code:valid});
     ok(!done.error);return en.data!.id;
   };
   step="totp_enrollment";await setup(administrator.login);const agentFactor=await setup(agent.login,true);
   ok(await see(agent.login));checks.verified_agent_access=true;
   step="aal1_challenge_denies_crm";const aal1=next();
   ok(!(await aal1.auth.signInWithPassword({email:agent.email,password:agent.pass})).error);
   const level=await aal1.auth.mfa.getAuthenticatorAssuranceLevel();
   ok(level.data?.currentLevel==="aal1"&&level.data?.nextLevel==="aal2"&&!(await see(aal1)));
   checks.aal1_challenge_denies_crm=true;
   step="fresh_admin_identity";const claims=(await administrator.login.auth.getClaims()).data?.claims;
   ok(claims?.aal==="aal2" && claims?.session_id &&
      Array.isArray(claims.amr)&&claims.amr.some((m:{method:string,timestamp:number})=>m.method==="totp"&&Math.floor(Date.now()/1000)-m.timestamp<300));
   const claim=await service.rpc("cms_claim_mfa_recovery",{p_actor:administrator.id,p_session:claims!.session_id,
      p_target:agent.id,p_reason:"Isolated synthetic agent lost-factor test"});
   ok(!claim.error&&claim.data);auditId=claim.data;
   const duplicate=await service.rpc("cms_claim_mfa_recovery",{p_actor:administrator.id,p_session:claims!.session_id,
      p_target:agent.id,p_reason:"Synthetic duplicate verification"});
   ok(!duplicate.error&&duplicate.data===null);checks.concurrent_recovery_guard=true;
   step="provider_revocation";const reset=password();
   ok(!(await service.auth.admin.updateUserById(agent.id,{password:reset})).error);
   const gone=await service.rpc("cms_mfa_recovery_sessions_gone",{p_audit:auditId,p_target:agent.id});
   ok(!gone.error&&gone.data===true&&!(await see(agent.login))&&!(await see(aal1)));
   checks.provider_revocation=true;
   step="factor_reset";ok(!(await service.auth.admin.mfa.deleteFactor({userId:agent.id,id:agentFactor})).error);
   const recovered=next();ok(!(await recovered.auth.signInWithPassword({email:agent.email,password:reset})).error);
   const current=await recovered.auth.mfa.getAuthenticatorAssuranceLevel();
   ok(current.data?.nextLevel==="aal1"&&await see(recovered));checks.recovered_account_can_sign_in=true;
 }catch{failed=true;}
 finally{
   const removed=ids.length?await service.from("profiles").delete().in("id",ids):null;
   for(const id of ids){const r=await service.auth.admin.deleteUser(id);if(r.error)failed=true;}
   if(removed?.error)failed=true;
   if(auditId)await service.from("cms_mfa_recovery_audit").update({status:checks.provider_revocation?"failed_after_lock":"failed_before_lock",completed_at:new Date().toISOString()}).eq("id",auditId);
 }
 return answer({isolated:true,ok:!failed,stage:failed?step:"complete",verified:checks,emailSent:false},failed?500:200);
});
