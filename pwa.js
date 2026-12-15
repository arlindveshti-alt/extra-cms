(() => {
  const install = document.getElementById('cmsInstallApp');
  const dialog = document.getElementById('cmsInstallDialog');
  const instructions = document.getElementById('cmsInstallInstructions');
  let deferredInstall = null;
  function standalone(){return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;}
  function refresh(){install.classList.toggle('hidden',standalone());}
  addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;refresh();});
  addEventListener('appinstalled',()=>{deferredInstall=null;refresh();});
  matchMedia('(display-mode: standalone)').addEventListener?.('change',refresh);
  install.addEventListener('click',async()=>{
    if(deferredInstall){
      const prompt=deferredInstall;deferredInstall=null;
      try{await prompt.prompt();return;}catch(e){}
    }
    const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
    const android=/Android/.test(navigator.userAgent);
    instructions.textContent=apple?'Në Safari: Shpërnda → Shto në ekranin kryesor → Shto.':android?'Në Chrome: hap menunë ⋮ → Shto në ekranin kryesor → Instalo.':'Hap menunë e shfletuesit dhe zgjidh Instalo EXTRA CMS, nëse ofrohet. Në telefon përdor Safari ose Chrome.';
    dialog.showModal();
  });
  window.cmsApplyRoute=()=>{
    const routes={'#agenda':'agenda','#followups':'followups'};
    const view=routes[location.hash];
    if(!view||document.getElementById('appScreen').classList.contains('hidden')||typeof setView!=='function')return;
    const button=[...document.querySelectorAll('.menu button')].find(b=>b.getAttribute('onclick')?.includes("'"+view+"'"));
    setView(view,button);
    history.replaceState(null,'',location.pathname+location.search);
  };
  addEventListener('hashchange',window.cmsApplyRoute);
  if('serviceWorker' in navigator){
    navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(()=>{});
    navigator.serviceWorker.addEventListener('message',e=>{
      if(e.data?.action==='open-view'&&['agenda','followups'].includes(e.data.view)){
        location.hash=e.data.view;window.cmsApplyRoute();
      }
    });
  }
  refresh();window.cmsApplyRoute();
})();