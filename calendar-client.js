(() => {
 const $=id=>document.getElementById(id),dialog=$('cmsCalendar'),message=$('cmsCalendarState');
 const buttons=[$('cmsCalendarDesktop'),$('cmsCalendarMobile')];
 if(!dialog||buttons.some(b=>!b))return;
 let account=null,providers={},pending=false,epoch=0,href=null,shown=null;
 const platform={apple:'Apple',google:'Google'};
 const owned=()=>account&&account===currentUser?.id&&!document.getElementById('appScreen').classList.contains('hidden');
 function clear(){
  href=null;shown=null;$('cmsCalendarLink').value='';
  $('cmsCalendarLinkBlock').classList.add('hidden');$('cmsCalendarAppleOpen').classList.add('hidden');
 }
 function render(){
  for(const [p,suffix] of Object.entries(platform)){
   $(`cmsCalendar${suffix}`).textContent=providers[p]?(shown===p?'Linku u përgatit':'Zëvendëso linkun'):'Përgatit linkun';
   $(`cmsCalendar${suffix}`).disabled=pending||shown===p;
   const stop=$(`cmsCalendar${suffix}Stop`);stop.disabled=pending;stop.classList.toggle('hidden',!providers[p]);
  }
 }
 async function refresh(){
  const uid=currentUser?.id,serial=++epoch;
  if(!uid||document.getElementById('appScreen').classList.contains('hidden')){
   account=null;providers={};pending=false;clear();buttons.forEach(b=>b.classList.add('hidden'));
   if(dialog.open)dialog.close();
   return;
  }
  try{
   const {data,error}=await sb.rpc('cms_calendar_settings',{p_action:'status'});
   if(serial!==epoch||uid!==currentUser?.id)return;
   if(error||data?.enabled!==true){
    account=null;providers={};clear();buttons.forEach(b=>b.classList.add('hidden'));
    if(dialog.open)dialog.close();
    return;
   }
   account=uid;providers=data.providers??{};buttons.forEach(b=>b.classList.remove('hidden'));render();
  }catch{/* optional feature remains hidden on connection failure */}
 }
 async function change(provider,action){
  if(!owned()||pending)return;
  if(action==='enable'&&providers[provider]&&!confirm('Ta zëvendësosh linkun? Kalendari i lidhur me linkun e vjetër nuk do të marrë më ndryshime.'))return;
  if(action==='disable'&&!confirm('Ta çaktivizosh këtë link? Që të hiqen edhe kopjet nga telefoni, hiq abonimin atje.'))return;
  const serial=++epoch,uid=account;
  pending=true;clear();render();message.textContent='Po ruhet…';
  try{
   const params={p_action:action,p_provider:provider};
   let token;
   if(action==='enable'){
    const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
    token=hex(crypto.getRandomValues(new Uint8Array(32)));
    params.p_hash=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))));
   }
   const {data,error}=await sb.rpc('cms_calendar_settings',params);
   if(serial!==epoch||uid!==currentUser?.id||!dialog.open)return;
   if(error||data?.enabled!==true)throw new Error('Calendar not available');
   providers=data.providers??{};
   if(action==='enable'){
    href=new URL('/functions/v1/cms-calendar/feed.ics',SUPABASE_URL);
    href.searchParams.set('key',token);shown=provider;
    $('cmsCalendarLink').value=href.href;
    $('cmsCalendarLinkLabel').textContent='Linku privat për '+platform[provider];
    $('cmsCalendarLinkBlock').classList.remove('hidden');
    $('cmsCalendarAppleOpen').classList.toggle('hidden',provider!=='apple');
    message.textContent='Përdore linkun tani. Për siguri nuk ruhet në këtë ekran pasi ta mbyllësh.';
   }else message.textContent='Linku u çaktivizua. Hiq abonimin edhe nga kalendari i telefonit.';
  }catch{if(serial===epoch)message.textContent='Ndryshimi nuk u ruajt. Provo përsëri.';}
  finally{if(serial===epoch){pending=false;render();}}
 }
 buttons.forEach(b=>b.addEventListener('click',()=>{if(owned()&&!dialog.open){clear();message.textContent='';render();dialog.showModal();}}));
 dialog.addEventListener('close',()=>{clear();pending=false;void refresh();});
 for(const [provider,suffix] of Object.entries(platform)){
  $(`cmsCalendar${suffix}`).addEventListener('click',()=>void change(provider,'enable'));
  $(`cmsCalendar${suffix}Stop`).addEventListener('click',()=>void change(provider,'disable'));
 }
 $('cmsCalendarAppleOpen').addEventListener('click',()=>{if(owned()&&shown==='apple'&&href)location.href='webcal://'+href.host+href.pathname+href.search;});
 $('cmsCalendarCopy').addEventListener('click',async()=>{
  if(!owned()||!href)return;
  try{await navigator.clipboard.writeText(href.href);message.textContent='Linku privat u kopjua.';}
  catch{$('cmsCalendarLink').select();message.textContent='Përzgjidhe dhe kopjoje linkun nga kutia.';}
 });
 const app=$('appScreen');
 if(app){new MutationObserver(()=>void refresh()).observe(app,{attributes:true,attributeFilter:['class']});void refresh();}
})();
