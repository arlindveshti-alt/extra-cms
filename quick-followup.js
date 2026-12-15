(() => {
  const $=id=>document.getElementById(id);
  const form=$('quickFollowForm'), name=$('quickFollowName'), phone=$('quickFollowPhone');
  const results=$('quickFollowMatches'), feedback=$('quickFollowStatus'), save=$('quickFollowSave');
  const demo=document.documentElement.dataset.cmsDemo==='glass';
  const demoKey='extra-cms-quick-follow-demo-v1';
  const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
  const digits=s=>String(s||'').replace(/\D/g,'');
  let picked=null,busy=false,restored=false;
  function notify(text){feedback.textContent=text;}
  function close(){
    form.classList.add('hidden');$('quickFollowAdd').setAttribute('aria-expanded','false');
  }
  function allowed(){return !!currentUser?.id && !!currentProfile && currentProfile.active!==false && !isManager();}
  function options(){return allowed() ? visibleContacts().filter(c=>isAdmin()||c.ownerId===currentUser.id) : [];}
  function matches(){
    results.replaceChildren();
    $('quickFollowPhoneRow').classList.toggle('hidden',!!picked);
    const term=fold(name.value), num=digits(name.value);
    if(!term||picked)return;
    const hits=options().filter(c=>term.split(' ').every(word=>fold(c.name).split(' ').some(part=>part.startsWith(word)))||(num&&/^[\d+ ()-]+$/.test(term)&&digits(c.phone).includes(num))).slice(0,8);
    for(const c of hits){
      const b=document.createElement('button');b.type='button';
      b.textContent=[c.name,c.phone,isAdmin()?userById(c.ownerId)?.name:null].filter(Boolean).join(' · ');
      b.onclick=()=>{picked=c.id;name.value=c.name;phone.value='';matches();notify('Klienti u zgjodh.');$('quickFollowDate').focus();};
      results.append(b);
    }
  }
  $('quickFollowAdd').onclick=()=>{
    if(!allowed()||busy)return;
    if(!form.classList.contains('hidden')){close();return;}
    form.reset();picked=null;notify('');matches();
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Tirane',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
    $('quickFollowDate').value=parts.year+'-'+parts.month+'-'+parts.day;form.classList.remove('hidden');
    $('quickFollowAdd').setAttribute('aria-expanded','true');name.focus();
  };
  $('quickFollowCancel').onclick=()=>{if(!busy){close();notify('');$('quickFollowAdd').focus();}};
  name.oninput=()=>{picked=null;notify('');matches();};
  phone.oninput=()=>notify('');
  function storeRow(list,row){const index=list.findIndex(r=>r.id===row.id);if(index<0)list.unshift(row);else list[index]=row;}
  function demoRows(){
    try { const d=JSON.parse(localStorage.getItem(demoKey)||'{}'); return {customers:Array.isArray(d.customers)?d.customers:[],actions:Array.isArray(d.actions)?d.actions:[]}; }
    catch{return {customers:[],actions:[]};}
  }
  function persistDemo(contact,due,note){
    const state=demoRows();
    const follow={id:crypto.randomUUID(),contactId:contact.id,userId:contact.ownerId,dueDate:due,note,status:'në_pritje',completed:false,createdAt:Date.now()};
    if(!contacts.some(c=>c.id===contact.id))state.customers.unshift(contact);
    state.actions.unshift(follow);
    localStorage.setItem(demoKey,JSON.stringify(state));
    return follow;
  }
  form.onsubmit=async event=>{
    event.preventDefault();
    if(!allowed()||busy||!form.reportValidity())return;
    const clientName=name.value.trim().replace(/\s+/g,' '), clientPhone=phone.value.trim();
    const due=$('quickFollowDate').value,note=$('quickFollowNote').value.trim(), actor=currentUser.id;
    const reminder=window.cmsPushReady?$('quickFollowTime')?.value||'':'';
    if(!clientName||!due)return;
    if(clientPhone&&(!/^[+\d ()-]+$/.test(clientPhone)||digits(clientPhone).length<6)){notify('Shkruaj një numër telefoni të vlefshëm.');return;}
    let selected=options().find(c=>c.id===picked);
    if(picked&&!selected){picked=null;matches();notify('Klienti nuk është më i disponueshëm.');return;}
    if(!selected){
      const duplicates=options().filter(c=>clientPhone ? digits(c.phone)===digits(clientPhone) : fold(c.name)===fold(clientName));
      if(duplicates.length>1){notify('Ka disa klientë me këto të dhëna. Zgjidh nga sugjerimet.');name.focus();return;}
      if(duplicates.length===1)selected=duplicates[0];
    }
    busy=true;save.disabled=true;$('quickFollowCancel').disabled=true;notify('');
    try{
      let contact,follow;
      if(demo){
        contact=selected||mapContact({id:crypto.randomUUID(),owner_id:actor,full_name:clientName,phone:clientPhone,status:'i_ri',client_type:'bleres'});
        follow=persistDemo(contact,due,note);
      }else{
        const args={p_contact_id:selected?Number(selected.id):null,p_name:clientName,p_phone:clientPhone,p_due:due,p_note:note};
        const {data,error}=await (reminder?sb.rpc('cms_create_quick_followup_with_reminder',{...args,p_reminder:reminder}):sb.rpc('cms_create_quick_followup',args));
        if(error)throw error;
        contact=mapContact(data.contact);follow=mapFollowup(data.followup);
      }
      if(currentUser?.id!==actor)return;
      storeRow(contacts,contact);storeRow(followups,follow);
      close();renderAll();notify(selected?'Follow up u ruajt.':'Klienti dhe follow up u ruajtën.');
      $('quickFollowAdd').focus();
    }catch(error){
      if(currentUser?.id===actor)notify(error?.message==='reminder_must_be_in_future'?'Zgjidh një orë kujtese në të ardhmen.':error?.message==='choose_existing_contact'?'Ka disa përputhje. Rifresko listën dhe zgjidh klientin.':'Ruajtja nuk u konfirmua. Kontrollo listën para se ta provosh sërish.');
    }finally{busy=false;save.disabled=false;$('quickFollowCancel').disabled=false;}
  };
  window.cmsQuickFollowRender=()=>{
    $('quickFollowAdd').classList.toggle('hidden',!allowed());
    if(!allowed())close();
    if(demo&&allowed()&&!restored){
      restored=true;
      const s=demoRows();
      for(const c of s.customers)if(c.ownerId===currentUser.id)storeRow(contacts,c);
      for(const f of s.actions)if(f.userId===currentUser.id)storeRow(followups,f);
    }
  };
  window.cmsQuickClientCards=data=>{
    const box=$('clientCards');box.replaceChildren();
    const make=(tag,cls,value)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value)e.textContent=value;return e;};
    for(const c of data){
      const article=make('article','glass-inner-card client-card');
      const title=make('h3','glass-item-title',c.name||'Pa emër');
      const badge=make('span','badge '+badgeClass(c.status),statusLabel(c.status));
      const meta=make('p','glass-item-meta',[c.phone,c.zone,c.proptype].filter(Boolean).join(' · '));
      const button=make('button','btn',isManager()?'Shiko':'Hap klientin');
      button.type='button';button.setAttribute('aria-label',button.textContent+': '+(c.name||'Pa emër'));button.onclick=()=>openContactModal(c.id);
      const identity=make('div','glass-client-identity');
      const type=make('span','glass-client-type',clientTypeLabel(c.type));
      type.setAttribute('aria-label','Tipi i klientit: '+type.textContent);
      identity.append(title,type);
      article.append(identity,badge,meta,button);box.append(article);
    }
    if(!data.length)box.append(make('p','empty','Nuk u gjet asnjë klient.'));
  };
  if(currentUser?.id)renderAll();
})();
