export const scope='https://www.googleapis.com/auth/calendar.app.created';
const enc=new TextEncoder(),dec=new TextDecoder();
const bin=a=>String.fromCharCode(...a);
export const b64=a=>btoa(bin(a)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const un64=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),x=>x.charCodeAt(0));
export const random=(n=32)=>b64(crypto.getRandomValues(new Uint8Array(n)));
export const hex=a=>Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');
export const digest=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)));
async function aes(key){
 if(!/^[a-f0-9]{64}$/.test(key))throw new Error('key config');
 return crypto.subtle.importKey('raw',Uint8Array.from(key.match(/../g),x=>parseInt(x,16)),'AES-GCM',false,['encrypt','decrypt']);
}
export async function seal(key,label,value){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(label)},await aes(key),enc.encode(value));
 return b64(iv)+'.'+b64(new Uint8Array(encrypted));
}
export async function open(key,label,box){
 const [iv,bytes]=box.split('.').map(un64);
 return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:enc.encode(label)},await aes(key),bytes));
}
export async function authorize(client,redirect,state,verifier){
 const u=new URL('https://accounts.google.com/o/oauth2/v2/auth');
 Object.entries({response_type:'code',client_id:client,redirect_uri:redirect,scope,state,code_challenge:b64(await digest(verifier)),code_challenge_method:'S256',access_type:'offline',prompt:'select_account consent'}).forEach(([k,v])=>u.searchParams.set(k,v));
 return u.href;
}
const labels=Object.freeze({task:'Detyrë',event:'Aktivitet në agjendë',call:'Telefonatë',followup:'Follow up',meeting:'Takim',viewing:'Vizitë prone'});
const dateonly=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d));
export async function eventBody(row,tag){
 if(!/^[a-f0-9]{32}$/.test(row.uid)||!Object.hasOwn(labels,row.kind)||!dateonly(row.day)||!/^[a-f0-9]{32}$/.test(tag))throw new Error('Invalid item');
 const event={summary:labels[row.kind],description:row.kind==='followup'?'https://extra-cms.vercel.app/#followups':'https://extra-cms.vercel.app/#agenda',visibility:'private',transparency:'transparent'};
 if(row.starts){
  const start=new Date(row.starts),end=new Date(row.ends??0);
  event.start={dateTime:start.toISOString()};event.end={dateTime:(+end>+start?end:new Date(+start+1800000)).toISOString()};
  event.reminders={useDefault:false,overrides:[{method:'popup',minutes:10}]};
 }else{
  event.start={date:row.day};event.end={date:new Date(Date.parse(row.day)+86400000).toISOString().slice(0,10)};
  event.reminders={useDefault:false};
 }
 return {...event,id:'e'+row.uid,extendedProperties:{private:{extraCms:tag,version:hex(await digest(JSON.stringify(event)))}}};
}
export function changes(desired,existing,tag){
 const active=new Map(existing.filter(x=>x.status!=='cancelled'&&x.extendedProperties?.private?.extraCms===tag&&/^e[a-f0-9]{32}$/.test(x.id)).map(x=>[x.id,x]));
 const wanted=new Set(desired.map(x=>x.id));
 const removals=[...active.values()].filter(x=>!wanted.has(x.id)).map(x=>({action:'remove',id:x.id,etag:x.etag}));
 const upserts=desired.flatMap(x=>{
  const prior=active.get(x.id);
  if(prior?.extendedProperties?.private?.version===x.extendedProperties.private.version)return [];
  return [{action:prior?'edit':'add',id:x.id,etag:prior?.etag,data:x}];
 });
 return [...removals,...upserts];
}
