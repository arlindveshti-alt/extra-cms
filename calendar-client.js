(() => {
 const $=id=>document.getElementById(id),dialog=$('cmsCalendar'),message=$('cmsCalendarState'),app=$('appScreen');
 const buttons=[$('cmsCalendarDesktop'),$('cmsCalendarMobile')];
 if(!dialog||!app||buttons.some(b=>!b))return;
 let account=null,providers={},google={available:false,health:'off'},pending=false,epoch=0,href=null;
 const callbackText={connected:'Google Calendar u lidh. Hyrjet do të shfaqen te kalendari Extra CMS.',
  cancelled:'Lidhja me Google nuk u konfirmua.',expired:'Kërkesa skadoi. Provo ta lidhësh përsëri.',failed:'Google Calendar nuk u lidh. Provo përsëri.'};
 const callback=Object.keys(callbackText).find(k=>location.hash==='#calendar-'+k);
 let showCallback=!!callback;
 const owned=()=>!!account&&account===currentUser?.id&&!app.classList.contains('hidden');
 function clear(){
  href=null;$('cmsCalendarLink').value='';
  $('cmsCalendarLinkBlock').classList.add('hidden');$('cmsCalendarAppleOpen').classList.add('hidden');
 }
 function render(){
  $('cmsCalendarApple').textContent=providers.apple?(href?'Abonimi është gati':'Zëvendëso abonimin Apple'):'Lidhe me Apple Calendar';
  $('cmsCalendarApple').disabled=pending||!!href;
  $('cmsCalendarAppleStop').disabled=pending;$('cmsCalendarAppleStop').classList.toggle('hidden',!providers.apple);
  const connected=google.health!=='off';
  $('cmsCalendarGoogle').disabled=pending||!google.available||connected;
  $('cmsCalendarGoogle').textContent=connected?'Google Calendar i lidhur':'Lidhe me Google';
  $('cmsCalendarGoogleStop').disabled=pending;$('cmsCalendarGoogleStop').classList.toggle('hidden',!connected);
  $('cmsCalendarGoogleText').textContent=!google.available?'Autorizimi me Google nuk është aktiv në këtë provë.':
    google.health==='reauthorize'?'Leja ka skaduar. Shkëpute dhe lidhe përsëri.':
    google.health==='waiting'?'Po presim që Google Calendar të marrë ndryshimet.':
    connected?'Hyrjet pasqyrohen te kalendari Extra CMS në llogarinë tënde Google.':
    'Zgjidh llogarinë dhe prano lidhjen. Extra CMS krijon vetëm kalendarin e vet.';
 }
 async function googleApi(action){
  const {data}=await sb.auth.getSession(),session=data?.session;
  if(!session?.access_token)throw new Error('Not signed in');
  const url=new URL('/functions/v1/cms-calendar-google/'+action,SUPABASE_URL);
  const r=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+session.access_token},signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw new Error('Calendar unavailable');
  return await r.json();
 }
 async function refresh(){
  const uid=currentUser?.id,serial=++epoch;
  if(!uid||app.classList.contains('hidden')){
   account=null;providers={};google={available:false,health:'off'};pending=false;clear();buttons.forEach(b=>b.classList.add('hidden'));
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
   if(showCallback&&!dialog.open){
    showCallback=false;message.textContent=callbackText[callback];
    history.replaceState(null,'',location.pathname+location.search);dialog.showModal();
   }
   const info=await googleApi('status').catch(()=>({available:false,health:'off'}));
   if(serial!==epoch||uid!==currentUser?.id)return;
   google=info;render();
  }catch{/* optional feature remains hidden on connection failure */}
 }
 function appleOpen(){
  if(owned()&&href)location.href='webcal://'+href.host+href.pathname+href.search;
 }
 async function appleChange(action){
  if(!owned()||pending)return;
  if(action==='enable'&&providers.apple&&!confirm('Ta zëvendësosh abonimin? Kalendari i lidhur me linkun e vjetër nuk do të marrë më ndryshime.'))return;
  if(action==='disable'&&!confirm('Ta çaktivizosh? Që të hiqen edhe kopjet nga telefoni, hiq abonimin atje.'))return;
  const serial=++epoch,uid=account;
  pending=true;clear();render();message.textContent='Po ruhet…';
  try{
   const params={p_action:action,p_provider:'apple'};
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
    href.searchParams.set('key',token);
    $('cmsCalendarLink').value=href.href;
    $('cmsCalendarLinkLabel').textContent='Linku privat për Apple (vetëm nëse Calendar nuk hapet)';
    $('cmsCalendarLinkBlock').classList.remove('hidden');
    $('cmsCalendarAppleOpen').classList.remove('hidden');
    message.textContent='Nëse Calendar nuk hapet vetë, shtyp «Hape në Apple Calendar».';
    if(navigator.userActivation?.isActive)appleOpen();
   }else message.textContent='Lidhja u çaktivizua. Hiq abonimin edhe nga Calendar.';
  }catch{if(serial===epoch)message.textContent='Ndryshimi nuk u ruajt. Provo përsëri.';}
  finally{if(serial===epoch){pending=false;render();}}
 }
 async function googleChange(action){
  if(!owned()||pending||!google.available)return;
  if(action==='disconnect'&&!confirm('Ta shkëputësh Google? Përditësimet ndalen; kalendarin ekzistues mund ta heqësh nga Google Calendar.'))return;
  const serial=++epoch,uid=account;
  pending=true;render();message.textContent=action==='start'?'Po hapet Google…':'Po shkëputet…';
  try{
   const data=await googleApi(action);
   if(serial!==epoch||uid!==currentUser?.id||!dialog.open)return;
   if(action==='start'){
    const u=new URL(data.url);
    if(u.origin!=='https://accounts.google.com'||u.pathname!=='/o/oauth2/v2/auth')throw new Error('Bad authorization destination');
    location.assign(u.href);return;
   }
   google.health='off';message.textContent='Lidhja me Google u shkëput.';
  }catch{if(serial===epoch)message.textContent='Google Calendar nuk u lidh. Provo përsëri.';}
  finally{if(serial===epoch){pending=false;render();}}
 }
 buttons.forEach(b=>b.addEventListener('click',()=>{if(owned()&&!dialog.open){clear();message.textContent='';render();dialog.showModal();}}));
 dialog.addEventListener('close',()=>{clear();pending=false;void refresh();});
 $('cmsCalendarGoogle').addEventListener('click',()=>void googleChange('start'));
 $('cmsCalendarGoogleStop').addEventListener('click',()=>void googleChange('disconnect'));
 $('cmsCalendarApple').addEventListener('click',()=>void appleChange('enable'));
 $('cmsCalendarAppleStop').addEventListener('click',()=>void appleChange('disable'));
 $('cmsCalendarAppleOpen').addEventListener('click',appleOpen);
 $('cmsCalendarCopy').addEventListener('click',async()=>{
  if(!owned()||!href)return;
  try{await navigator.clipboard.writeText(href.href);message.textContent='Linku privat u kopjua.';}
  catch{$('cmsCalendarLink').select();message.textContent='Përzgjidhe dhe kopjoje linkun nga kutia.';}
 });
 new MutationObserver(()=>void refresh()).observe(app,{attributes:true,attributeFilter:['class']});void refresh();
})();
