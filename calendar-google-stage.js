(() => {
 const url='https://lkidosmbyubcdodlnwbr.supabase.co', key='sb_publishable_vWHlIMopgrQ7N1rqh9rgfA_tzB_u7lT';
 const endpoint=url+'/functions/v1/cms-calendar-google/', storage='extra-cms-isolated-google-session-v1';
 const $=id=>document.getElementById(id), msg=t=>$('status').textContent=t;
 const labels={connected:'Google Calendar u lidh. Tani presim hyrjet e provës.',cancelled:'Nuk e konfirmove lidhjen me Google.',expired:'Prova skadoi. Shtyp Lidhe me Google përsëri.',failed:'Google Calendar nuk u lidh. Provo përsëri.'};
 let token=sessionStorage.getItem(storage)??'',active=false,working=false;
 function set(next){
  token=next;active=!!next;
  if(next)sessionStorage.setItem(storage,next);else sessionStorage.removeItem(storage);
  $('login').hidden=active;$('connect').hidden=!active;
 }
 async function api(action){
  const res=await fetch(endpoint+action,{method:'POST',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)});
  if(res.status===401){set('');throw new Error('expired');}
  if(!res.ok)throw new Error('unavailable');
  return await res.json();
 }
 async function refresh(){
  if(!active)return;
  $('google').disabled=true;
  try{
   const data=await api('status');const linked=data.health!=='off';
   $('google').disabled=!data.available||linked;$('disconnect').hidden=!linked;
   $('google').textContent=linked?'Google Calendar i lidhur':'Lidhe me Google';
   const k=location.hash.slice(10);
   if(location.hash.startsWith('#calendar-')&&Object.hasOwn(labels,k)){msg(labels[k]);history.replaceState(null,'',location.pathname);}
   else msg(!data.available?'Autorizimi i provës me Google nuk është aktiv ende.':
    linked?'Google është lidhur. Kontrollo kalendarin Extra CMS.':'Shtyp Lidhe me Google dhe zgjidh llogarinë e provës.');
  }catch(e){msg(e.message==='expired'?'Hyr sërish me llogarinë e provës.':'Shërbimi i provës nuk përgjigjet ende.');}
 }
 $('login').onsubmit=async e=>{
  e.preventDefault();if(working)return;working=true;$('loginButton').disabled=true;msg('Po hyn…');
  const payload={email:$('email').value.trim(),password:$('password').value};$('password').value='';
  try{
   const r=await fetch(url+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
   const d=await r.json();
   if(!r.ok||!d.access_token)throw new Error('bad credentials');
   set(d.access_token);await refresh();
  }catch{msg('Hyrja nuk u krye. Përdor emailin dhe fjalëkalimin e provës, jo të versionit live.');}
  finally{working=false;$('loginButton').disabled=false;}
 };
 $('google').onclick=async ()=>{
  $('google').disabled=true;msg('Po hapet Google…');
  try{const data=await api('start'),u=new URL(data.url);if(u.origin!=='https://accounts.google.com'||u.pathname!=='/o/oauth2/v2/auth')throw new Error('wrong destination');location.assign(u.href);}
  catch{msg('Google nuk u hap. Provo përsëri pasi të jetë konfiguruar.');if(active)$('google').disabled=false;}
 };
 $('disconnect').onclick=async ()=>{
  if(!confirm('Do të ndalojë sinkronizimi i provës. Ta shkëputësh?'))return;
  try{await api('disconnect');await refresh();}catch{msg('Nuk u shkëput. Provo përsëri.');}
 };
 $('logout').onclick=async ()=>{
  const old=token;set('');msg('Dole nga prova.');
  if(old)try{await fetch(url+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+old}});}catch{}
 };
 const entry=location.hash.startsWith('#prova=')?location.hash.slice(7):'';
 if(/^[a-f0-9]{64}$/.test(entry)){
  history.replaceState(null,'',location.pathname);
  $('login').hidden=true;$('pilot').hidden=false;
  $('confirmPilot').onclick=async ()=>{
   $('confirmPilot').disabled=true;msg('Po hapet hyrja e provës…');
   try{
    const r=await fetch(url+'/functions/v1/cms-calendar-trial-login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:entry}),signal:AbortSignal.timeout(20000)});
    const d=await r.json();if(!r.ok||!d.access_token)throw new Error('not active');
    $('pilot').hidden=true;set(d.access_token);await refresh();
   }catch{msg('Linku nuk u përdor dot ose ka skaduar. Mos e zëvendëso me fjalëkalimin e Extra CMS live.');}
  };
 }else{set(token);void refresh();}
})();
