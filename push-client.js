(() => {
  const button=document.getElementById('cmsPushToggle'),status=document.getElementById('cmsPushStatus');
  document.querySelector('.top-actions').after(status);
  const localKey='extra-cms-push-owner';
  function message(msg){status.textContent=msg;status.classList.toggle('hidden',!msg);}
  function canPush(){return 'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;}
  function appleNeedsInstall(){
    return (/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)) &&
      !matchMedia('(display-mode: standalone)').matches && navigator.standalone!==true;
  }
  function asBytes(s){const b=atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'='));return Uint8Array.from(b,c=>c.charCodeAt(0));}
  let key=null;
  function updateButton(on){button.textContent=on?'Çaktivizo njoftimet':'Aktivizo njoftimet';button.setAttribute('aria-pressed',String(on));}
  async function getRegistration(){return navigator.serviceWorker.getRegistration('/');}
  async function remove(){
    if(!canPush())return;
    const reg=await getRegistration(), sub=await reg?.pushManager.getSubscription();
    if(sub){
      try{await sub.unsubscribe();}catch(e){}
      if(currentUser?.id)try{await sb.from('cms_push_devices').delete().eq('owner_id',currentUser.id).eq('endpoint',sub.endpoint).abortSignal(AbortSignal.timeout(2500));}catch(e){}
    }
    localStorage.removeItem(localKey);updateButton(false);
  }
  window.cmsRemovePushDevice=async()=>{try{await remove();}finally{message('');button.classList.add('hidden');}};
  window.cmsRefreshPush=async()=>{
    button.classList.add('hidden');
    if(!currentUser?.id)return;
    const actor=currentUser.id;
    try{
      const r=await fetch(SUPABASE_URL+'/functions/v1/cms-push-dispatch',{cache:'no-store'});
      if(!r.ok)return;
      key=(await r.json()).publicKey;
      if(!key||actor!==currentUser?.id)return;
      const reg=canPush()?await getRegistration():null;
      const sub=await reg?.pushManager.getSubscription();
      updateButton(!!sub&&localStorage.getItem(localKey)===actor);
      button.classList.remove('hidden');
    }catch(e){}
  };
  button.onclick=async()=>{
    if(!currentUser?.id||!key)return;
    if(appleNeedsInstall()){message('Shto EXTRA CMS në Home Screen dhe hape nga ikona, pastaj aktivizo njoftimet.');return;}
    if(!canPush()){message('Ky shfletues nuk ofron njoftime për këtë app.');return;}
    if(Notification.permission==='denied'){message('Lejo njoftimet nga cilësimet e pajisjes dhe provo përsëri.');return;}
    button.disabled=true;message('');
    try{
      const actor=currentUser.id;
      if(button.getAttribute('aria-pressed')==='true'){await remove();message('Njoftimet u çaktivizuan në këtë pajisje.');return;}
      const permission=await Notification.requestPermission();
      if(permission!=='granted'){message('Njoftimet nuk u lejuan.');return;}
      const reg=await getRegistration();
      if(!reg?.active){message('Rifresko app-in dhe provo përsëri.');return;}
      let sub=await reg.pushManager.getSubscription();
      if(sub){await sub.unsubscribe();sub=null;}
      sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:asBytes(key)});
      try{
        const data=sub.toJSON(),keys=data.keys||{};
        if(actor!==currentUser?.id)throw Error('Account changed');
        const {error}=await sb.from('cms_push_devices').insert({owner_id:actor,endpoint:sub.endpoint,p256dh:keys.p256dh,auth_key:keys.auth});
        if(error)throw error;
        localStorage.setItem(localKey,actor);
        updateButton(true);message('Njoftimet janë aktive në këtë pajisje.');
      }catch(e){await sub.unsubscribe();throw e;}
    }catch(e){message('Njoftimet nuk u aktivizuan. Provo përsëri.');}
    finally{button.disabled=false;}
  };
  if(typeof currentUser!=='undefined'&&currentUser)window.cmsRefreshPush();
})();