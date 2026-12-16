const origin = "https://extra-cms.vercel.app";
const headers = {"Content-Type":"application/json","Cache-Control":"no-store",
  "Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST,OPTIONS",
  "Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Vary":"Origin"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function createPasswordHandler(verifier,admin,now=()=>Math.floor(Date.now()/1000)) {
 return async function handle(req) {
  if(req.headers.get("origin")!==origin)return json({code:"forbidden"},403);
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST")return json({code:"method"},405);
  const token=req.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9._-]+)$/)?.[1];
  if(!token||token.length>16384)return json({code:"auth"},401);
  let audit=null, updated=false;
  try {
   const verified=await verifier.auth.getClaims(token);
   const c=verified.data?.claims;
   if(verified.error||!c||!uuid.test(c.sub)||!uuid.test(c.session_id)||c.aal!=="aal2"||
     !Array.isArray(c.amr)||!c.amr.some(m=>m?.method==="totp"&&Number.isInteger(m.timestamp)&&
       now()-m.timestamp<=300&&m.timestamp<=now()+5))return json({code:"auth"},403);
   const body=await req.text();
   if(body.length>2048)return json({code:"input"},400);
   let input;try{input=JSON.parse(body);}catch{return json({code:"input"},400);}
   const target=input?.target_user_id,password=input?.password;
   if(typeof target!=="string"||!uuid.test(target)||target.toLowerCase()===c.sub.toLowerCase()||
      typeof password!=="string"||password.length<10||new TextEncoder().encode(password).length>72||
      password!==password.trim()||/[\u0000-\u001f\u007f]/.test(password))
     return json({code:"input"},400);
   const claim=await admin.rpc("cms_claim_agent_password",{p_actor:c.sub,p_session:c.session_id,p_target:target});
   if(claim.error)return json({code:"forbidden"},403);
   if(claim.data==null)return json({code:"recent"},429);
   audit=claim.data;
   const result=await admin.auth.admin.updateUserById(target,{password});
   if(!result.error)updated=true;
   const finish=await admin.rpc("cms_finish_agent_password",{p_id:audit,p_updated:updated});
   if(!updated)return json({code:"password_rejected"},422);
   if(finish.error||finish.data!==true)return json({code:"changed_unverified"},503);
   return json({ok:true});
  } catch {
   if(audit!==null)try{await admin.rpc("cms_finish_agent_password",{p_id:audit,p_updated:updated});}catch{}
   return json({code:updated?"changed_unverified":"status_unknown"},503);
  }
 };
}
