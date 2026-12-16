(() => {
  const $ = id => document.getElementById(id);
  const login = $('cmsMfaForm'), setup = $('cmsMfaSettings'), recover = $('cmsMfaRecovery');
  if (!login || !setup || !recover) return;
  const passwordDialog = $('cmsAgentPassword');
  const mfa = sb.auth.mfa;
  const clean = node => { node.value = ''; };
  const six = x => /^\d{6}$/.test(x);
  let verified = [], enrolling = null, target = null, resume = null, ready = false;
  let passwordTarget=null,passwordBusy=false;
  let loginBusy = false, setupBusy = false, recoveryBusy = false;
  const msg = (id,value) => $(id).textContent = value;
  const list = async () => {
    const {data,error} = await mfa.listFactors();
    if (error) throw error;
    return (data?.totp||[]).filter(f=>f.status==='verified');
  };
  const refreshReady = async () => {
    if (!currentUser?.id) return;
    const actor=currentUser.id;
    const {data,error}=await sb.rpc('cms_mfa_rollout_ready');
    if (actor!==currentUser?.id) return;
    ready=!error&&data===true;
    for (const id of ['cmsMfaDesktop','cmsMfaMobile']) $(id).classList.toggle('hidden',!ready);
    if (typeof renderTeam==='function') renderTeam();
  };
  window.cmsMfaReady=()=>ready;
  window.cmsMfaRefresh=()=>void refreshReady().catch(()=>{});
  const clearSecret=()=>{
    $('cmsMfaQr').removeAttribute('src');
    $('cmsMfaQr').classList.add('hidden');
    msg('cmsMfaSecret','');clean($('cmsMfaSetupCode'));
  };
  window.cmsMfaReset=()=>{
    ready=false;target=null;resume=null;verified=[];enrolling=null;
    login.reset();clearSecret();recover.querySelector('form').reset();
    passwordTarget=null;passwordDialog?.querySelector('form').reset();
    if(passwordDialog?.open)passwordDialog.close();
    if(setup.open)setup.close();if(recover.open)recover.close();
  };
  window.cmsMfaIntercept=async continuation=>{
    if(!mfa)return false;
    try{
      const {data,error}=await mfa.getAuthenticatorAssuranceLevel();
      if(error)throw error;
      if(data?.currentLevel==='aal2'||data?.nextLevel!=='aal2')return false;
      const factors=await list();
      showLogin();cmsPanel('cmsMfaForm');
      const field=$('cmsMfaFactor');field.replaceChildren();
      for(const f of factors){
        const opt=document.createElement('option');opt.value=f.id;opt.textContent=f.friendly_name||'Aplikacioni i kodeve';field.append(opt);
      }
      $('cmsMfaFactorLabel').classList.toggle('hidden',factors.length<2);
      login.querySelector('[type=submit]').disabled=!factors.length;
      resume=continuation;cmsMessage(factors.length?'':'Nuk u gjet një kod i mbështetur. Kontakto administratorin.');
      $('cmsMfaCode').focus();
      return true;
    }catch{
      showLogin();cmsPanel('cmsLoginForm');cmsMessage('Nuk u verifikua siguria e hyrjes. Provo përsëri.');
      return true;
    }
  };
  login.onsubmit=async e=>{
    e.preventDefault();
    if(loginBusy||!resume)return;
    const code=$('cmsMfaCode').value.trim(),factorId=$('cmsMfaFactor').value;
    clean($('cmsMfaCode'));
    if(!six(code)||!factorId){cmsMessage('Shkruaj kodin me 6 shifra.');return;}
    loginBusy=true;cmsFormBusy(login,true);
    try{
      const {error}=await mfa.challengeAndVerify({factorId,code});if(error)throw error;
      const next=resume;resume=null;cmsMessage();
      if(next==='recover'){cmsPanel('cmsNewPasswordForm');$('cmsNewPassword').focus();}
      else await bootstrapSession();
    }catch{cmsMessage('Kodi nuk u pranua. Provo me kodin e fundit.');}
    finally{loginBusy=false;cmsFormBusy(login,false);}
  };
  $('cmsMfaCancel').onclick=async()=>{
    if(loginBusy)return;
    resume=null;login.reset();cmsRecovery=false;
    try{await sb.auth.signOut({scope:'local'});}finally{currentUser=null;currentProfile=null;showLogin();cmsPanel('cmsLoginForm');cmsMessage();}
  };
  const refreshFactors=async()=>{
    verified=await list();
    msg('cmsMfaSettingMessage',verified.length?'Verifikimi me dy hapa është aktiv.':'Verifikimi me dy hapa nuk është aktiv.');
    $('cmsMfaStart').hidden=!!verified.length;
    $('cmsMfaDisable').hidden=!verified.length;
    $('cmsMfaSetupBody').classList.add('hidden');
  };
  const openSettings=async()=>{
    if(!currentUser?.id||!ready)return;
    clearSecret();enrolling=null;setup.showModal();
    try{await refreshFactors();}catch{msg('cmsMfaSettingMessage','Nuk u kontrollua gjendja e 2FA. Mbylle dhe provo përsëri.');}
  };
  $('cmsMfaDesktop').onclick=openSettings;$('cmsMfaMobile').onclick=openSettings;
  $('cmsMfaStart').onclick=async()=>{
    if(setupBusy||!ready||verified.length||enrolling)return;
    setupBusy=true;
    try{
      const {data,error}=await mfa.enroll({factorType:'totp',friendlyName:'Extra CMS '+new Date().toISOString().slice(0,16)});
      if(error||!data?.id||!data.totp?.secret)throw error||Error();
      enrolling=data.id;
      const uri=data.totp.qr_code||'';
      if(uri.startsWith('data:image/svg+xml')){
        $('cmsMfaQr').src=uri;$('cmsMfaQr').classList.remove('hidden');
      }
      if(/^[A-Z2-7]{12,128}$/i.test(data.totp.secret))msg('cmsMfaSecret',data.totp.secret);
      msg('cmsMfaSettingMessage','Shto llogarinë në aplikacionin e kodeve dhe vendos kodin me 6 shifra.');
      $('cmsMfaStart').hidden=true;$('cmsMfaDisable').hidden=true;
      $('cmsMfaSetupBody').classList.remove('hidden');$('cmsMfaSetupCode').focus();
    }catch{msg('cmsMfaSettingMessage','Nuk u hap konfigurimi. Provo përsëri.');}
    finally{setupBusy=false;}
  };
  $('cmsMfaDisable').onclick=()=>{
    if(setupBusy||!verified[0])return;
    clearSecret();msg('cmsMfaSettingMessage','Për të çaktivizuar 2FA, konfirmo me një kod të ri nga aplikacioni i kodeve.');
    $('cmsMfaSetupBody').classList.remove('hidden');$('cmsMfaSetupCode').focus();
  };
  $('cmsMfaSetupBody').onsubmit=async e=>{
    e.preventDefault();if(setupBusy)return;
    const code=$('cmsMfaSetupCode').value.trim();clean($('cmsMfaSetupCode'));
    if(!six(code))return;
    const factorId=enrolling||verified[0]?.id;
    if(!factorId)return;
    setupBusy=true;
    try{
      const result=await mfa.challengeAndVerify({factorId,code});
      if(result.error)throw result.error;
      if(!enrolling){
        const off=await mfa.unenroll({factorId});if(off.error)throw off.error;
        await sb.auth.refreshSession();
      }
      enrolling=null;clearSecret();await refreshFactors();
    }catch{msg('cmsMfaSettingMessage','Kodi ose ndryshimi nuk u pranua. Kontrollo gjendjen dhe provo me kod të ri.');}
    finally{setupBusy=false;}
  };
  $('cmsMfaSetupClose').onclick=async()=>{
    if(setupBusy)return;setupBusy=true;
    const pending=enrolling;enrolling=null;clearSecret();
    try{if(pending)await mfa.unenroll({factorId:pending});}catch{}finally{setup.close();setupBusy=false;}
  };
  setup.addEventListener('cancel',e=>{e.preventDefault();void $('cmsMfaSetupClose').onclick();});

  window.cmsMfaOpenRecovery=agentId=>{
    if(!ready||!isAdmin()||currentUser?.id===agentId)return;
    const agent=getUsers().find(u=>u.id===agentId&&u.active&&u.role==='agent');
    if(!agent)return;
    target=agent.id;recover.querySelector('form').reset();
    msg('cmsMfaRecoverySubject',agent.name+' · '+agent.email);
    msg('cmsMfaRecoveryMessage','');recover.showModal();
  };
  $('cmsMfaRecoveryClose').onclick=()=>{if(!recoveryBusy){target=null;recover.close();recover.querySelector('form').reset();}};
  recover.addEventListener('cancel',e=>{e.preventDefault();$('cmsMfaRecoveryClose').onclick();});
  recover.querySelector('form').onsubmit=async e=>{
    e.preventDefault();
    const actor=currentUser?.id, recipient=target, code=$('cmsMfaRecoveryCode').value.trim(),reason=$('cmsMfaRecoveryReason').value.trim();
    clean($('cmsMfaRecoveryCode'));
    if(recoveryBusy||!ready||!actor||!recipient||!isAdmin()||!six(code)||reason.length<10||!$('cmsMfaIdentityVerified').checked)return;
    const form=e.currentTarget;recoveryBusy=true;cmsFormBusy(form,true);msg('cmsMfaRecoveryMessage','');
    try{
      const factors=await list();
      if(!factors.length){msg('cmsMfaRecoveryMessage','Aktivizo fillimisht 2FA në llogarinë tënde të administratorit.');return;}
      const result=await mfa.challengeAndVerify({factorId:factors[0].id,code});if(result.error)throw result.error;
      if(actor!==currentUser?.id||recipient!==target||!isAdmin())return;
      const {data,error}=await sb.functions.invoke('cms-mfa-recovery',{body:{target_user_id:recipient,reason,identity_verified:true}});
      if(error||!data?.ok){msg('cmsMfaRecoveryMessage','Rikuperimi nuk u konfirmua. Mos e përsërit menjëherë; kontrollo gjendjen e llogarisë.');return;}
      recover.querySelector('form').reset();
      msg('cmsMfaRecoveryMessage','Linku i rikuperimit u dërgua në emailin e verifikuar të agjentit.');
    }catch{msg('cmsMfaRecoveryMessage','Kodi ose rikuperimi nuk u konfirmua.');}
    finally{recoveryBusy=false;cmsFormBusy(form,false);}
  };
  if(!passwordDialog)return;
  const pwForm=passwordDialog.querySelector('form');
  window.cmsOpenAgentPassword=agentId=>{
    if(!ready||!isAdmin()||currentUser?.id===agentId||passwordBusy)return;
    const agent=getUsers().find(u=>u.id===agentId&&u.role==='agent');
    if(!agent)return;
    passwordTarget=agent.id;pwForm.reset();
    msg('cmsAgentPasswordSubject',agent.name+' · '+agent.email);
    msg('cmsAgentPasswordMessage','');
    passwordDialog.showModal();
  };
  $('cmsAgentPasswordClose').onclick=()=>{if(!passwordBusy){passwordTarget=null;pwForm.reset();passwordDialog.close();}};
  passwordDialog.addEventListener('cancel',e=>{e.preventDefault();$('cmsAgentPasswordClose').onclick();});
  pwForm.onsubmit=async e=>{
    e.preventDefault();
    const actor=currentUser?.id,recipient=passwordTarget;
    if(passwordBusy||!ready||!actor||!recipient||!isAdmin())return;
    const pw=$('cmsAgentPasswordNew').value, second=$('cmsAgentPasswordConfirm').value, code=$('cmsAgentPasswordCode').value.trim();
    if(pw!==second){msg('cmsAgentPasswordMessage','Fjalëkalimet nuk përputhen.');return;}
    if(pw.length<12||new TextEncoder().encode(pw).length>72||pw!==pw.trim()||!six(code)){
      msg('cmsAgentPasswordMessage','Përdor të paktën 12 karaktere dhe shkruaj kodin me 6 shifra.');return;
    }
    pwForm.reset();passwordBusy=true;cmsFormBusy(pwForm,true);msg('cmsAgentPasswordMessage','');
    try{
      const factors=await list();
      if(!factors.length){msg('cmsAgentPasswordMessage','Aktivizo fillimisht 2FA te Cilësimet e llogarisë sate.');return;}
      const verified=await mfa.challengeAndVerify({factorId:factors[0].id,code});if(verified.error)throw verified.error;
      if(actor!==currentUser?.id||recipient!==passwordTarget||!isAdmin())return;
      const result=await sb.functions.invoke('cms-agent-password',{body:{target_user_id:recipient,password:pw}});
      if(result.error||!result.data?.ok){
        let status;
        try{status=(await result.error?.context?.json())?.code;}catch{}
        const errors={
          password_rejected:'Fjalëkalimi nuk u pranua. Zgjidh një tjetër pas një minute.',
          changed_unverified:'Fjalëkalimi ndryshoi, por mbyllja e seancave të vjetra nuk u konfirmua.',
          recent:'Prit një minutë para një prove tjetër.',
          forbidden:'Nuk u lejua. Kontrollo që agjenti ka email të verifikuar.',
        };
        msg('cmsAgentPasswordMessage',errors[status]||'Rezultati nuk u konfirmua. Mos e përsërit menjëherë.');return;
      }
      msg('cmsAgentPasswordMessage','Fjalëkalimi u rivendos dhe seancat e mëparshme u mbyllën.');
    }catch{msg('cmsAgentPasswordMessage','Kodi ose rivendosja nuk u konfirmua.');}
    finally{passwordBusy=false;cmsFormBusy(pwForm,false);}
  };
})();
