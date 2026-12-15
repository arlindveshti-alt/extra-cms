(() => {
  const root=document.documentElement;
  const key='extra-cms-ui-theme-v1';
  const system=matchMedia('(prefers-color-scheme: dark)');
  const allowed=new Set(['light','dark','system']);
  const defaultPreference='dark';
  let preference=defaultPreference;
  try{
    const saved=localStorage.getItem(key);
    if(allowed.has(saved))preference=saved;
  }catch{}
  function apply(){
    const active=preference==='system'?(system.matches?'dark':'light'):preference;
    root.dataset.cmsTheme=active;
    const tag=document.querySelector('meta[name="theme-color"]');
    if(tag)tag.setAttribute('content',active==='dark'?'#131a29':'#f5f7fb');
    for(const btn of document.querySelectorAll('[data-cms-theme-choice]')){
      btn.setAttribute('aria-pressed',String(btn.dataset.cmsThemeChoice===preference));
    }
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest?.('[data-cms-theme-choice]');
    if(!b||!allowed.has(b.dataset.cmsThemeChoice))return;
    preference=b.dataset.cmsThemeChoice;
    try{localStorage.setItem(key,preference);}catch{}
    apply();
  });
  system.addEventListener?.('change',()=>{if(preference==='system')apply();});
  addEventListener('storage',e=>{if(e.key===key){preference=allowed.has(e.newValue)?e.newValue:defaultPreference;apply();}});
  apply();
  document.addEventListener('DOMContentLoaded',apply,{once:true});
})();