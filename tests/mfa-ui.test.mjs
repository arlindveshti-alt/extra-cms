import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const index=read('index.html');
const html=index.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
const dom=new JSDOM(html,{url:'https://extra-cms.vercel.app/',runScripts:'outside-only'});
const w=dom.window, $=id=>w.document.getElementById(id);
let submitted=null;
let aal='aal1', codeAttempts=0,booted=0, verified=true, mfaAvailable=false;
Object.assign(w,{
  sb:{rpc:async()=>({data:mfaAvailable}),functions:{invoke:async(name,request)=>{submitted={name,...request};return {data:{ok:true}};}},auth:{
    mfa:{
      getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:aal,nextLevel:verified?'aal2':'aal1'}}),
      listFactors:async()=>({data:{totp:verified?[{id:'fixture-factor',status:'verified'}]:[]}}),
      challengeAndVerify:async({code})=>{++codeAttempts;if(code!=='424242')return {error:new Error('wrong')};aal='aal2';return {data:{}};},
      enroll:async()=>({data:{id:'pending',totp:{secret:'AAAABBBBCCCCDDDD',qr_code:'data:image/svg+xml,test'}}}),
      unenroll:async()=>({data:{}}),
    },
    signOut:async()=>({}),refreshSession:async()=>({}),
  }},
  currentUser:{id:'owner'},currentProfile:{role:'admin'},cmsRecovery:false,
  showLogin:()=>{},cmsPanel:id=>{w.panel=id;},cmsMessage:s=>{w.statusText=s;},
  cmsFormBusy:()=>{},bootstrapSession:async()=>{++booted;},
  isAdmin:()=>true,getUsers:()=>[{id:'agent',name:'Fixture',email:'fixture@example.invalid',role:'agent',active:false}],TextEncoder,
});
w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
w.HTMLDialogElement.prototype.close=function(){this.open=false;};
w.eval(read('mfa-client.js'));
assert.equal(await w.cmsMfaIntercept('login'),true);
assert.equal(w.panel,'cmsMfaForm');assert.equal(booted,0);
$('cmsMfaCode').value='000111';
await $('cmsMfaForm').onsubmit({preventDefault(){}});
assert.equal(booted,0);assert.equal($('cmsMfaCode').value,'');assert.match(w.statusText,/nuk u pranua/);
$('cmsMfaCode').value='424242';
await $('cmsMfaForm').onsubmit({preventDefault(){}});
assert.equal(booted,1);assert.equal(codeAttempts,2);
assert.equal(await w.cmsMfaIntercept('login'),false);
verified=false;aal='aal1';assert.equal(await w.cmsMfaIntercept('login'),false);
w.cmsMfaRefresh();await new Promise(r=>setImmediate(r));assert.equal($('cmsMfaMobile').classList.contains('hidden'),true);
mfaAvailable=true;w.cmsMfaRefresh();await new Promise(r=>setImmediate(r));assert.equal($('cmsMfaMobile').classList.contains('hidden'),false);
await $('cmsMfaMobile').onclick();await $('cmsMfaStart').onclick();
assert.match($('cmsMfaSecret').textContent,/AAAABBBBCCCCDDDD/);
await $('cmsMfaSetupClose').onclick();
assert.equal($('cmsMfaSecret').textContent,'');assert.equal($('cmsMfaQr').hasAttribute('src'),false);
verified=true;
w.cmsOpenAgentPassword('agent');
assert.equal($('cmsAgentPassword').open,true);
const form=$('cmsAgentPassword').querySelector('form');
$('cmsAgentPasswordNew').value='Synthetic Aa9! Only';
$('cmsAgentPasswordConfirm').value='wrong';
$('cmsAgentPasswordCode').value='424242';
await form.onsubmit({preventDefault(){}});
assert.equal(submitted,null);
$('cmsAgentPasswordConfirm').value=$('cmsAgentPasswordNew').value;
await form.onsubmit({preventDefault(){}});
assert.equal(submitted.name,'cms-agent-password');
assert.equal(submitted.body.target_user_id,'agent');
assert.equal($('cmsAgentPasswordNew').value,'');
assert.match($('cmsAgentPasswordMessage').textContent,/u rivendos/);
dom.window.close();
console.log('PASS: unauthenticated challenge, wrong-code denial, session resume, optional disabled flag and enrollment secret cleanup.');
