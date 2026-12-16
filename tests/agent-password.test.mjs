import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPasswordHandler} from '../supabase/functions/cms-agent-password/handler.mjs';
const actor='01234567-4321-4321-4321-0123456789ab',session='11234567-4321-4321-4321-0123456789ab',target='21234567-4321-4321-4321-0123456789ab';
const pw='Synthetic-Aa9!Only';
function setup({aal='aal2',stamp=1000,allowed=true,finish=true,rate=false}={}){
 const calls=[];
 const verifier={auth:{getClaims:async()=>({data:{claims:{sub:actor,session_id:session,aal,amr:[{method:'totp',timestamp:stamp}]}}})}};
 const admin={rpc:async(n,b)=>{
  calls.push([n,b]);return n==='cms_claim_agent_password'?{data:rate?null:1,error:!allowed}:{data:finish};
 },auth:{admin:{updateUserById:async(id,args)=>{calls.push(['update',id,args]);return {error:null};}}}};
 const handler=createPasswordHandler(verifier,admin,()=>1000);
 return {calls,run:(id=target,password=pw,origin='https://extra-cms.vercel.app')=>handler(new Request('https://example.invalid',{method:'POST',headers:{origin,authorization:'Bearer synthetic'},body:JSON.stringify({target_user_id:id,password})}))};
}
test('fresh admin reset updates only the agent password and verifies prior sessions',async()=>{
 const f=setup();const result=await f.run();assert.equal(result.status,200);assert.deepEqual(await result.json(),{ok:true});
 assert.deepEqual(f.calls[1],['update',target,{password:pw}]);
 assert.deepEqual(f.calls[2],['cms_finish_agent_password',{p_id:1,p_updated:true}]);
 assert.equal(JSON.stringify([f.calls[0],f.calls[2]]).includes(pw),false);
});
test('blocks wrong origin, stale MFA, self reset, weak password, denied role and rate limit',async()=>{
 for(const [opts,args,status] of [
 [{},[target,pw,'https://example.invalid'],403],[{aal:'aal1'},[],403],[{stamp:600},[],403],
 [{},[actor],400],[{},[target,'too short'],400],[{allowed:false},[],403],[{rate:true},[],429]
 ]){const f=setup(opts); assert.equal((await f.run(...args)).status,status);assert.equal(f.calls.some(([n])=>n==='update'),false);}
});
test('does not claim complete if prior session revocation was not confirmed',async()=>{
 const f=setup({finish:false});const result=await f.run();assert.equal(result.status,503);assert.deepEqual(await result.json(),{code:'changed_unverified'});
});
