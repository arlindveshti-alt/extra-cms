// Network-only: do not cache login, client contacts, or private agenda data.
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
const NOTICES={
  assignment:{body:'Ke një detyrë të re. Hape aplikacionin për detajet.',view:'agenda'},
  followup:{body:'Po afrohet ora e një ndjekjeje. Hape aplikacionin për detajet.',view:'followups'},
  test:{body:'Njoftimet janë aktive në këtë pajisje.',view:'agenda'}
};
self.addEventListener('push',e=>{
  let payload;
  try{payload=e.data?.json();}catch(err){return;}
  const kind=payload?.kind;
  if(!Object.hasOwn(NOTICES,kind))return;
  const event=NOTICES[kind];
  const id=String(payload?.id||'');
  const tag=/^[A-Za-z0-9_-]{1,64}$/.test(id)?kind+'-'+id:kind;
  e.waitUntil(self.registration.showNotification('EXTRA CMS',{body:event.body,tag,icon:'/icons/extra-192.png',badge:'/icons/extra-192.png',data:{view:event.view}}));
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
