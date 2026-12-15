// Network-only: do not cache login, client contacts, or private agenda data.
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
const NOTICES={
  assignment:{body:'Ke një detyrë të re. Hape aplikacionin për detajet.',view:'agenda'},
  followup:{body:'Po afrohet ora e një ndjekjeje. Hape aplikacionin për detajet.',view:'followups'},
  test:{body:'Njoftimet janë aktive në këtë pajisje.',view:'agenda'}
};
const SAFE_ASSIGNMENTS={task:'Detyrë e re',call:'Telefonatë',meeting:'Takim',viewing:'Vizitë prone'};
function notificationCopy(kind,detail){
  const fallback=NOTICES[kind];
  const day=typeof detail?.day==='string'&&/^(0[1-9]|[12][0-9]|3[01])\.(0[1-9]|1[0-2])$/.test(detail.day)?detail.day:null;
  const time=typeof detail?.time==='string'&&/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(detail.time)?detail.time:null;
  if(!day||!time)return {title:'EXTRA CMS',body:fallback.body};
  if(kind==='assignment'&&Object.hasOwn(SAFE_ASSIGNMENTS,detail.category)){
    return {title:'EXTRA CMS · '+SAFE_ASSIGNMENTS[detail.category],body:'Më '+day+', ora '+time+'. Hape Agjendën për detajet.'};
  }
  if(kind==='followup'&&detail.category==='followup'){
    return {title:'EXTRA CMS · Kujtesë për ndjekje',body:'Më '+day+', ora '+time+'. Hape Ndjekjet për detajet.'};
  }
  return {title:'EXTRA CMS',body:fallback.body};
}
self.addEventListener('push',e=>{
  let payload;
  try{payload=e.data?.json();}catch(err){return;}
  const kind=payload?.kind;
  if(!Object.hasOwn(NOTICES,kind))return;
  const event=NOTICES[kind];
  const id=String(payload?.id||'');
  const tag=/^[A-Za-z0-9_-]{1,64}$/.test(id)?kind+'-'+id:kind;
  const copy=notificationCopy(kind,payload?.detail);
  e.waitUntil(self.registration.showNotification(copy.title,{body:copy.body,tag,icon:'/icons/extra-192.png',badge:'/icons/extra-192.png',data:{view:event.view}}));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const view=e.notification.data?.view==='followups'?'followups':'agenda';
  e.waitUntil((async()=>{
    const url=self.location.origin+'/#'+view;
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const client=clients.find(c=>new URL(c.url).origin===self.location.origin);
    if(client){client.postMessage({action:'open-view',view});return client.focus();}
    return self.clients.openWindow(url);
  })());
});
