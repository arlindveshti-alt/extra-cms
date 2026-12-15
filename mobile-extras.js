(() => {
  const $=id=>document.getElementById(id);
  const preview=document.documentElement.dataset.cmsDemo==='glass';
  const form=$('glassNoteForm'),list=$('glassNotesList'), status=$('glassNotesStatus');
  if(!form||!list)return;
  const pending={account:null,seq:0,id:null,saving:false,rows:[]};
  const out=msg=>status.textContent=msg;
  const make=(tag,cls,value)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(value!==undefined)el.textContent=value;return el;};
  const key=actor=>'extra-glass-notes-demo-v1:'+actor;
  const id=()=>crypto.randomUUID();
  async function db(action,actor,note,noteId){
    if(preview){
      let records;
      try{records=JSON.parse(localStorage.getItem(key(actor))||'[]');if(!Array.isArray(records))records=[];}catch{records=[];}
      if(action==='list')return records;
      if(action==='delete')records=records.filter(x=>x.id!==noteId);
      if(action==='save'){
        const row={...note,id:noteId||id(),updated_at:new Date().toISOString()};
        records=[row,...records.filter(x=>x.id!==row.id)];
      }
      localStorage.setItem(key(actor),JSON.stringify(records));return;
    }
    const col=sb.from('cms_personal_notes');
    if(action==='list'){
      const {data,error}=await col.select('id,title,body,updated_at').eq('owner_id',actor).order('updated_at',{ascending:false}).limit(200);
      if(error)throw error;return data||[];
    }
    const write=action==='delete'
      ? col.delete().eq('owner_id',actor).eq('id',noteId)
      : noteId?col.update(note).eq('owner_id',actor).eq('id',noteId):col.insert({...note,owner_id:actor});
    const {data,error}=await write.select('id').single();
    if(error||!data)throw error||Error('Note unavailable');
  }
  function closeForm(){pending.id=null;form.reset();form.classList.add('hidden');}
  function edit(note){
    if(pending.saving||!currentUser?.id)return;
    pending.id=note?.id||null;
    $('glassNoteTitle').value=note?.title||'';
    $('glassNoteBody').value=note?.body||'';
    form.classList.remove('hidden');$('glassNoteBody').focus();
  }
  function render(records){
    list.replaceChildren();
    for(const note of records){
      const card=make('article','glass-inner-card glass-note-card');
      const contents=make('details','glass-note-contents');
      const summary=make('summary');
      const label=String(note.title||'').trim()||'Shënim';
      summary.append(make('strong','glass-item-title',label));
      summary.append(make('span','glass-note-excerpt',String(note.body||'').replace(/\s+/g,' ').trim()));
      const body=make('p','glass-note-text',note.body||'');
      const actions=make('div','glass-note-actions');
      const change=make('button',null,'Ndrysho');change.type='button';change.onclick=()=>edit(note);
      const remove=make('button','glass-note-remove','Fshi');remove.type='button';
      remove.onclick=async()=>{
        const actor=currentUser?.id;
        if(!actor||pending.saving||!confirm('Ta fshij këtë shënim?'))return;
        pending.saving=true;
        try{await db('delete',actor,null,note.id);if(pending.account===actor){if(pending.id===note.id)closeForm();await load();}}
        catch{if(pending.account===actor)out('Shënimi nuk u fshi. Provo përsëri.');}
        finally{if(pending.account===actor)pending.saving=false;}
      };
      actions.append(change,remove);contents.append(summary,body,actions);card.append(contents);list.append(card);
    }
  }
  async function load(){
    const actor=currentUser?.id,seq=++pending.seq;
    if(!actor)return;
    if(pending.account!==actor){pending.account=actor;pending.rows=[];list.replaceChildren();closeForm();}
    out('Po ngarkohen shënimet…');
    try{
      const rows=await db('list',actor);
      if(seq!==pending.seq||actor!==currentUser?.id)return;
      pending.rows=rows;render(rows);out(rows.length?'':'Nuk ke ende shënime.');
    }catch{if(seq===pending.seq)out('Nuk u ngarkuan shënimet. Hape sërish këtë pamje.');}
  }
  $('glassNoteNew').onclick=()=>edit(null);
  $('glassNoteCancel').onclick=()=>{if(!pending.saving)closeForm();};
  form.onsubmit=async e=>{
    e.preventDefault();
    const actor=currentUser?.id;
    if(!actor||pending.saving)return;
    const title=$('glassNoteTitle').value.trim(),body=$('glassNoteBody').value.trim();
    if(!body||title.length>100||body.length>4000){out('Shkruaj një shënim deri në 4 000 karaktere.');return;}
    pending.saving=true;$('glassNoteSave').disabled=true;
    try{
      await db('save',actor,{title,body},pending.id);
      if(actor===currentUser?.id&&pending.account===actor){closeForm();await load();}
    }catch{if(actor===pending.account)out('Shënimi nuk u ruajt. Teksti është ende në formular.');}
    finally{if(actor===pending.account){pending.saving=false;$('glassNoteSave').disabled=false;}}
  };
  function decimal(value){
    const raw=value.trim().replace(',','.');
    return /^[0-9]{1,9}(?:\.[0-9]{1,6})?$/.test(raw)?Number(raw):NaN;
  }
  function calc(){
    const amount=decimal($('glassFxAmount').value),rate=decimal($('glassFxRate').value);
    const target=$('glassFxCode').value,side=$('glassFxSide').value;
    $('glassFxHint').textContent=side==='buy'?'Kur shet valutë, përdor kursin «Blerje» të sportelit.':'Kur blen valutë, përdor kursin «Shitje» të sportelit.';
    const canCalculate=Number.isFinite(amount)&&Number.isFinite(rate)&&amount>=0&&rate>0&&['buy','sell'].includes(side)&&/^[A-Z]{3}$/.test(target);
    if(!canCalculate){$('glassFxResult').textContent='—';return;}
    const result=side==='buy'?amount*rate:amount/rate;
    $('glassFxResult').textContent='≈ '+new Intl.NumberFormat('sq-AL',{maximumFractionDigits:2}).format(result)+' '+(side==='buy'?'ALL':target);
  }
  for(const field of ['glassFxAmount','glassFxRate','glassFxCode','glassFxSide'])$(field).addEventListener('input',calc);
  window.cmsGlassExtrasView=view=>{
    if(view==='notes')void load();
    if(view==='currency')calc();
  };
  window.cmsGlassExtrasReset=()=>{
    ++pending.seq;pending.account=null;pending.id=null;pending.saving=false;pending.rows=[];
    $('glassNoteSave').disabled=false;list.replaceChildren();out('');closeForm();
    $('glassFxAmount').value='';$('glassFxRate').value='';$('glassFxResult').textContent='—';

  };
})();