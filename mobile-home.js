(() => {
  const app=document.getElementById('appScreen');
  if(!app)return;
  const $=id=>document.getElementById(id);
  const mq=matchMedia('(max-width: 760px)');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const labels={home:'EXTRA CMS',contacts:'Klientët',followups:'Follow up',agenda:'Agjenda',settings:'Cilësime',dashboard:'Përmbledhje',team:'Agjentët',pipeline:'Pipeline',notes:'Shënime',currency:'Këmbim valutor'};
  const back=$('glassBack'),title=$('glassPageTitle'),action=$('glassPageAction');
  let actor=null,serial=0,pathKey='',lastTile=null,animations=[];
  function valid(view){return Object.hasOwn(labels,view)&&(view!=='team'||isAdmin());}
  function enabled(){return mq.matches&&!app.classList.contains('hidden')&&!!currentUser;}
  function openView(view, button){if(valid(view))setView(view,button);}
  function refreshPicture(){
    const src=$('topLogo')?.getAttribute('src');
    if(src&&$('glassBrandLogo').getAttribute('src')!==src)$('glassBrandLogo').src=src;
  }
  window.cmsGlassReflect=view=>{
    if(!app.classList.contains('cms-glass-mounted'))return;
    app.dataset.glassView=view;
    $('glassHeader').classList.toggle('hidden',view==='home');
    title.textContent=labels[view]||'EXTRA CMS';
    const contact=view==='contacts'&&!isManager();
    const team=view==='team'&&isAdmin();
    action.classList.toggle('hidden',!contact&&!team);
    action.textContent=team?'+ Agjent':'+ Klient';
    action.onclick=team?()=>openUserModal():()=>openContactModal();
    if(view==='settings'){
      $('glassAccountName').textContent=currentProfile?.name||'Llogaria ime';
      $('glassAccountRole').textContent=TEAM_ROLES[currentProfile?.role]||'Agjent';
      $('glassTeam').classList.toggle('hidden',!isAdmin());
      $('glassInstall').classList.toggle('hidden',matchMedia('(display-mode: standalone)').matches||navigator.standalone===true);
    }
  };
  function focusView(view){
    if(view==='home'){
      if(lastTile?.isConnected)lastTile.focus({preventScroll:true});
      else $('glassHomeTitle').focus({preventScroll:true});
    }else title.focus({preventScroll:true});
  }
  function stopAnimations(){
    for(const a of animations)a.cancel();
    animations=[];
  }
  async function route(view,options={}){
    if(!enabled()||!valid(view))return;
    const id=++serial;
    stopAnimations();
    const prior=currentView;
    if(prior===view){if(options.focus)focusView(view);return;}
    const old=$(prior+'View');
    const canAnimate=!!options.animate&&!reduced.matches&&typeof old?.animate==='function';
    if(canAnimate){
      const out=old.animate([{opacity:1,filter:'blur(0px)'},{opacity:.18,filter:'blur(7px)',transform:'scale(.989)'}],
        {duration:125,easing:'cubic-bezier(.42,0,1,1)',fill:'forwards'});
      animations.push(out);
      try{await out.finished;}catch{}
    }
    if(id!==serial||!enabled())return;
    stopAnimations();
    if(options.history){
      const state={...(history.state||{}),extraGlass:{owner:pathKey,view}};
      if(prior==='home'&&view!=='home')history.pushState(state,'',location.pathname+location.search);
      else history.replaceState(state,'',location.pathname+location.search);
    }
    openView(view);
    try{window.scrollTo(0,0);}catch{}
    if(options.focus)focusView(view);
    const next=$(view+'View');
    if(canAnimate&&next?.animate){
      animations.push(next.animate([{opacity:0,filter:'blur(9px)',transform:'translateY(5px) scale(.994)'},{opacity:1,filter:'blur(0px)',transform:'none'}],
        {duration:215,easing:'cubic-bezier(.2,.74,.28,1)'}));
    }
  }
  function syncMode(){
    if(!enabled()){
      ++serial;stopAnimations();
      app.classList.remove('cms-glass-mounted');
      if(['home','settings','notes','currency'].includes(currentView))openView('dashboard',document.querySelector('.menu button'));
      return;
    }
    app.classList.add('cms-glass-mounted','cms-glass-surface');
    refreshPicture();
    const fresh=actor!==currentUser.id;
    if(fresh){
      actor=currentUser.id;serial++;stopAnimations();lastTile=null;pathKey=Math.random().toString(36).slice(2);
      const explicit=location.hash==='#agenda'?'agenda':location.hash==='#followups'?'followups':'home';
      openView(explicit);
      if(explicit==='home')history.replaceState({...(history.state||{}),extraGlass:{owner:pathKey,view:'home'}},'',location.pathname+location.search);
    }else if(currentView==='dashboard'||currentView==='pipeline')openView('home');
    else window.cmsGlassReflect(currentView);
  }
  window.cmsGlassInit=()=>{
    if(!enabled())return;
    if(actor!==currentUser.id||!app.classList.contains('cms-glass-mounted'))syncMode();
    else window.cmsGlassReflect(currentView);
  };
  window.cmsGlassReset=()=>{actor=null;++serial;stopAnimations();app.classList.remove('cms-glass-mounted');};
  mq.addEventListener?.('change',syncMode);
  app.addEventListener('click',e=>{
    const tile=e.target.closest?.('[data-glass-route]');
    if(!tile||!enabled())return;
    if(currentView==='home')lastTile=tile;
    void route(tile.dataset.glassRoute,{animate:true,focus:true,history:true});
  });
  back.onclick=()=>{
    if(!enabled()||currentView==='home')return;
    const tag=history.state?.extraGlass;
    if(tag?.owner===pathKey&&tag.view!=='home'){history.back();return;}
    void route('home',{animate:true,focus:true});
  };
  addEventListener('popstate',e=>{
    if(!enabled())return;
    const tag=e.state?.extraGlass;
    void route(tag?.owner===pathKey&&valid(tag.view)?tag.view:'home',{animate:true,focus:true});
  });
  $('glassExport').onclick=()=>exportCSV();
  $('glassInstall').onclick=()=>$('cmsInstallApp').click();
  $('glassLogout').onclick=()=>logout();
  window.cmsGlassInit();
})();