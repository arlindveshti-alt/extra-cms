(() => {
  const button=document.getElementById('cmsPushToggle'),status=document.getElementById('cmsPushStatus');
  document.querySelector('.top-actions').after(status);
  const mobileButton=document.getElementById('glassPushToggle'),mobileStatus=document.getElementById('glassPushStatus');
  const prompt=document.getElementById('cmsPushPrompt');
  const accept=document.getElementById('cmsPushAccept');
  const offered=new Set(), promptPrefix='extra-cms-push-offered-v1:';
  let refresh=0, promptActor=null;
  function offerOnce(actor){
    if(!prompt?.showModal||prompt.open||document.querySelector('dialog[open]')||offered.has(actor))return;
    try{if(localStorage.getItem(promptPrefix+actor))return;}catch(e){}
    prompt.showModal();
    promptActor=actor;
    offered.add(actor);
    try{localStorage.setItem(promptPrefix+actor,'1');}catch(e){}
  }
  if(prompt&&accept){
    accept.onclick=()=>{
      const actor=promptActor;
      prompt.close();
      if(actor&&actor===currentUser?.id&&!button.disabled)void button.onclick();
    };
  }
  const localKey='extra-cms-push-owner';
  function message(msg){for(const x of [status,mobileStatus])if(x){x.textContent=msg;x.classList.toggle('hidden',!msg);}}
  function availability(enabled){window.cmsPushReady=enabled;for(const id of ['quickFollowTimeRow','contactPushReminderRow'])document.getElementById(id)?.classList.toggle('hidden',!enabled);mobileButton?.classList.toggle('hidden',!enabled);}
  function canPush(){return 'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;}
  function appleNeedsInstall(){
    return (/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)) &&
      !matchMedia('(display-mode: standalone)').matches && navigator.standalone!==true;
  }
  function asBytes(s){const b=atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'='));return Uint8Array.from(b,c=>c.charCodeAt(0));}
  let key=null;
  function updateButton(on){for(const b of [button,mobileButton])if(b){b.textContent=on?'Çaktivizo njoftimet':'Aktivizo njoftimet';b.setAttribute('aria-pressed',String(on));}}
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
  window.cmsRemovePushDevice=async()=>{
    ++refresh;key=null;promptActor=null;availability(false);
    if(prompt?.open)prompt.close();
    try{await remove();}finally{message('');button.classList.add('hidden');}
  };
  window.cmsRefreshPush=async()=>{
    const generation=++refresh;
    button.classList.add('hidden');
    key=null;availability(false);
    if(!currentUser?.id||(typeof currentProfile!=='undefined'&&currentProfile?.role==='manager'))return;
    const actor=currentUser.id;
    try{
      const r=await fetch(SUPABASE_URL+'/functions/v1/cms-push-dispatch',{cache:'no-store',signal:AbortSignal.timeout(6000)});
      if(!r.ok)return;
      const candidate=(await r.json()).publicKey;
      if(typeof candidate!=='string'||!candidate||actor!==currentUser?.id||generation!==refresh)return;
      // A first-ever launch may still be installing the service worker.
      const capable=canPush()&&!appleNeedsInstall();
      const reg=capable?(await getRegistration()):null;
      const sub=await reg?.pushManager.getSubscription();
      if(actor!==currentUser?.id||generation!==refresh)return;
      key=candidate;availability(true);
      let active=false;
      try{active=!!sub&&localStorage.getItem(localKey)===actor;}catch(e){}
      updateButton(active);
      button.classList.remove('hidden');
      if(capable&&!active&&Notification.permission!=='denied'){
        if(reg?.active)offerOnce(actor);
        else navigator.serviceWorker.ready.then(async ready=>{
          if(!ready?.active||generation!==refresh||actor!==currentUser?.id)return;
          const existing=await ready.pushManager.getSubscription();
          if(generation!==refresh||actor!==currentUser?.id||Notification.permission==='denied')return;
          let owned=false;
          try{owned=!!existing&&localStorage.getItem(localKey)===actor;}catch(e){}
          updateButton(owned);
          if(!owned&&!button.disabled)offerOnce(actor);
        }).catch(()=>{});
      }
    }catch(e){}
  };
  button.onclick=async()=>{
    if(!currentUser?.id||!key||button.disabled)return;
    if(appleNeedsInstall()){message('Shto EXTRA CMS në Home Screen dhe hape nga ikona, pastaj aktivizo njoftimet.');return;}
    if(!canPush()){message('Ky shfletues nuk ofron njoftime për këtë app.');return;}
    if(Notification.permission==='denied'){message('Lejo njoftimet nga cilësimet e pajisjes dhe provo përsëri.');return;}
    button.disabled=true;if(mobileButton)mobileButton.disabled=true;message('');
    try{
      const actor=currentUser.id;
      if(button.getAttribute('aria-pressed')==='true'){await remove();message('Njoftimet u çaktivizuan në këtë pajisje.');return;}
      const applicationServerKey=asBytes(key);
      // In browsers that need a gesture, make the request in the click handler.
      const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
      if(permission!=='granted'){message('Njoftimet nuk u lejuan.');return;}
      if(actor!==currentUser?.id||!key)return;
      const reg=await getRegistration();
      if(actor!==currentUser?.id||!key)return;
      if(!reg?.active){message('Rifresko app-in dhe provo përsëri.');return;}
      let sub=await reg.pushManager.getSubscription();
      if(sub&&localStorage.getItem(localKey)!==actor){await sub.unsubscribe();sub=null;}
      if(actor!==currentUser?.id||!key)return;
      const fresh=!sub;
      if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
      try{
        const data=sub.toJSON(),keys=data.keys||{};
        if(actor!==currentUser?.id)throw Error('Account changed');
        const {error}=await sb.from('cms_push_devices').insert({owner_id:actor,endpoint:sub.endpoint,p256dh:keys.p256dh,auth_key:keys.auth});
        if(error){
          const check=await sb.from('cms_push_devices').select('id').eq('owner_id',actor).eq('endpoint',sub.endpoint).maybeSingle();
          if(!check.data?.id||actor!==currentUser?.id)throw error;
        }
        localStorage.setItem(localKey,actor);
        updateButton(true);message('Njoftimet janë aktive në këtë pajisje.');
      }catch(e){if(fresh)await sub.unsubscribe();throw e;}
    }catch(e){message('Njoftimet nuk u aktivizuan. Provo përsëri.');}
    finally{button.disabled=false;if(mobileButton)mobileButton.disabled=false;}
  };
  if(mobileButton)mobileButton.onclick=()=>button.onclick();
  if(typeof currentUser!=='undefined'&&currentUser)window.cmsRefreshPush();
})();