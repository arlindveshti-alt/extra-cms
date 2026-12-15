import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const src=readFileSync(new URL('../push-client.js',import.meta.url),'utf8');
const html=readFileSync(new URL(process.argv[2]||'../index.html',import.meta.url),'utf8');
assert.match(html,/<dialog id="cmsPushPrompt" aria-labelledby="cmsPushHeading" aria-describedby="cmsPushDescription">/);
assert.match(html,/<button type="submit" class="btn" autofocus>Jo tani<\/button>/);
const local=(stock=new Map())=>({stock,getItem:k=>stock.get(k),setItem:(k,v)=>stock.set(k,v),removeItem:k=>stock.delete(k)});
function make({storage=local(),offline=false,permission='default',choice='granted',ios=false,standalone=true,late=false,disabled=false}={}){
  const cls={add(){},remove(){},toggle(){}};
  const attrs=new Map();
  const notice={classList:cls,textContent:''};
  const trigger={classList:cls,disabled:false,setAttribute:(k,v)=>attrs.set(k,v),getAttribute:k=>attrs.get(k)};
  const modal={open:false,opens:0,showModal(){this.open=true;this.opens++;},close(){this.open=false;}};
  const accept={};let asks=0, count=0, sub=null, release, ready=new Promise(r=>release=r);
  const device={endpoint:'https://fcm.googleapis.com/push-fixture',async unsubscribe(){sub=null;},toJSON(){return {keys:{p256dh:'fixture',auth:'fixture'}};}};
  const reg={active:true,pushManager:{async getSubscription(){return sub;},async subscribe(){sub=device;count++;return device;}}};
  const document={getElementById:id=>({cmsPushToggle:trigger,cmsPushStatus:notice,cmsPushPrompt:modal,cmsPushAccept:accept})[id],
    querySelector:s=>s==='.top-actions'?{after(){}}:null};
  const Notification={permission,requestPermission(){asks++;this.permission=choice;return Promise.resolve(choice);}};
  const navigator={userAgent:ios?'iPhone':'Chrome',standalone,maxTouchPoints:1,
    serviceWorker:{ready,async getRegistration(){return late?null:reg;}}};
  const window=disabled?{}:{Notification,PushManager:true};
  const sb={from(){return {async insert(row){records.push(row);return {error:null};},delete(){const q={eq(){return q;},abortSignal(){return Promise.resolve({error:null});}};return q;}};}};
  const records=[];
  const context={window,document,Notification,navigator,matchMedia:()=>({matches:standalone}),
    localStorage:storage,fetch:async()=>({ok:!offline,json:async()=>({publicKey:'dGVzdA'})}),SUPABASE_URL:'https://fixture.invalid',currentUser:null,atob,AbortSignal,sb};
  runInNewContext(src,context);
  return {modal,notice,trigger,accept,records,release(){late=false;release(reg);},stats:()=>({asks,count}),
    async login(id){context.currentUser={id};await window.cmsRefreshPush();},
    async logout(){await window.cmsRemovePushDevice();context.currentUser=null;}};
}
const main=make();await main.login('A');assert.equal(main.modal.open,true);assert.equal(main.stats().asks,0);
main.accept.onclick();assert.equal(main.stats().asks,1,'permission request begins during activating click');
await new Promise(resolve=>setImmediate(resolve));assert.equal(main.modal.open,false);assert.equal(main.stats().count,1);assert.equal(main.records[0].owner_id,'A');
await main.login('A');assert.equal(main.modal.opens,1);
const storage=local();
const paused=make({storage});await paused.login('A');paused.modal.close();await paused.login('A');assert.equal(paused.modal.opens,1);assert.equal(paused.stats().asks,0);
const reopened=make({storage});await reopened.login('A');assert.equal(reopened.modal.opens,0);await reopened.login('B');assert.equal(reopened.modal.open,true);
for(const options of [{offline:true},{permission:'denied'},{ios:true,standalone:false},{disabled:true}]){
  const blocked=make(options);await blocked.login('A');assert.equal(blocked.modal.opens,0);assert.equal(blocked.stats().asks,0);
}
const late=make({late:true});await late.login('A');assert.equal(late.modal.opens,0);late.release();await new Promise(resolve=>setImmediate(resolve));
assert.equal(late.modal.open,true);await late.logout();assert.equal(late.modal.open,false);
const refused=make({choice:'denied'});await refused.login('A');refused.accept.onclick();await new Promise(resolve=>setImmediate(resolve));
assert.equal(refused.stats().count,0);assert.match(refused.notice.textContent,/nuk u lejuan/);
console.log('PASS: ready-only first-login offer, explicit system permission, dismiss and reload, another account, denial, unsupported, uninstalled iOS, late service worker, logout.');