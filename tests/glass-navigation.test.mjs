import fs from 'node:fs';
import assert from 'node:assert/strict';
import {JSDOM,VirtualConsole} from 'jsdom';
const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
const source=read('index.html'),demo=read('glass-demo.html'),css=read('mobile-home.css');
const mock=demo.match(/<script>(\(\(\) => \{[\s\S]*?window\.supabase=\{[\s\S]*?<\/script>)/)?.[1]?.replace(/<\/script>$/,'');
assert.ok(mock?.includes('window.supabase'));
function create(html,{mobile=true,reduce=false,start=''}={}){
 const errors=[],motions=[];
 const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 const d=new JSDOM(html,{url:'https://preview.example.invalid/'+start,runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
  w.matchMedia=(q)=>({matches:q.includes('prefers-reduced-motion')?reduce:q.includes('standalone')?true:q.includes('min-width: 0px')?true:mobile,addEventListener(){}});
  w.scrollTo=()=>{};
  w.Element.prototype.animate=function(frames,opts){motions.push({id:this.id,frames,opts});return {finished:Promise.resolve(),cancel(){}};};
  w.alert=()=>{};w.confirm=()=>true;
 }});
 return {w:d.window, $:id=>d.window.document.getElementById(id), errors,motions,close:()=>d.window.close()};
}
const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms));
const visible=(ui,id)=>ui.$(id)&&!ui.$(id).classList.contains('hidden');
const ui=create(demo);
await tick(100);
assert.equal(visible(ui,'homeView'),true);
assert.equal(visible(ui,'glassHeader'),false);
const tabs=Array.from(ui.w.document.querySelectorAll('#glassHomeGrid button'));
assert.deepEqual(tabs.map(x=>x.textContent.trim()),['Agjenda','Follow up','Klientët','Shënime','Këmbim','Cilësime']);
for(const [i,id] of ['agenda','followups','contacts','notes','currency','settings'].entries()){
  tabs[i].click();await tick();
  assert.equal(visible(ui,id+'View'),true,id);
  assert.equal(visible(ui,'glassHeader'),true);
  if(id==='agenda'){
    assert.ok(ui.w.document.querySelectorAll('.glass-task-card,.glass-event-card').length>=2);
    assert.equal(ui.w.document.querySelector('.glass-item-details').open,false);
  }
  if(id==='followups'){
    assert.equal(ui.w.document.querySelectorAll('.glass-follow-card .badge').length,1);
    assert.equal(ui.w.document.querySelector('.glass-follow-card .glass-client-type').textContent,'Blerës');
    assert.equal(ui.w.document.querySelector('.glass-follow-card details').open,false);
    const fill=(id,value)=>{ui.$(id).value=value;ui.$(id).dispatchEvent(new ui.w.Event('input'));};
    ui.$('quickFollowAdd').click();
    fill('quickFollowName','shembull b');
    assert.equal(ui.$('quickFollowMatches').querySelectorAll('button').length,1);
    ui.$('quickFollowMatches').querySelector('button').click();
    assert.equal(ui.$('quickFollowPhoneRow').classList.contains('hidden'),true);
    await ui.$('quickFollowForm').onsubmit({preventDefault(){}});
    assert.equal(ui.w.document.querySelectorAll('.glass-follow-card').length,2);
    assert.ok([...ui.w.document.querySelectorAll('.glass-follow-card .glass-client-type')].some(x=>x.textContent==='Qiramarrës'));
    ui.$('quickFollowAdd').click();
    fill('quickFollowName','Klient i ri provë');
    fill('quickFollowPhone','069 000 0033');
    await ui.$('quickFollowForm').onsubmit({preventDefault(){}});
    assert.match(ui.$('quickFollowStatus').textContent,/Klienti dhe follow up/);
    assert.equal(ui.w.document.querySelectorAll('.glass-follow-card').length,3);
    const saved=JSON.parse(ui.w.localStorage.getItem('extra-cms-quick-follow-demo-v1'));
    assert.equal(saved.customers.length,1);
    assert.equal(saved.actions.length,2);
    assert.equal(saved.actions[0].contactId,saved.customers[0].id);
  }
  if(id==='contacts'){
    assert.equal(ui.$('clientCards').querySelectorAll('.client-card').length,3);
    assert.ok([...ui.$('clientCards').querySelectorAll('.glass-client-type')].some(x=>x.textContent==='Qiramarrës'));
    assert.match(ui.$('clientCards').textContent,/Klient i ri provë/);
  }
  if(id==='notes'){
    ui.$('glassNoteNew').click();
    ui.$('glassNoteTitle').value='Shembull';
    ui.$('glassNoteBody').value='<iframe src="bad">';
    await ui.$('glassNoteForm').onsubmit({preventDefault(){}});
    assert.match(ui.$('glassNotesList').textContent,/Shembull/);
    assert.equal(ui.$('glassNotesList').querySelectorAll('iframe').length,0);
    assert.equal(ui.$('glassNotesList').querySelector('details').open,false);
  }
  if(id==='settings'){
    const dark=ui.w.document.querySelector('[data-cms-theme-choice="dark"]');
    const light=ui.w.document.querySelector('[data-cms-theme-choice="light"]');
    dark.click();
    assert.equal(ui.w.document.documentElement.dataset.cmsTheme,'dark');
    assert.equal(dark.getAttribute('aria-pressed'),'true');
    assert.equal(ui.w.localStorage.getItem('extra-cms-ui-theme-v1'),'dark');
    light.click();
    assert.equal(ui.w.document.documentElement.dataset.cmsTheme,'light');
  }
  if(id==='currency'){
    assert.equal(ui.w.document.querySelector('.glass-fx-source-link').getAttribute('href'),'https://iliria98.com/');
    ui.$('glassFxAmount').value='10';
    ui.$('glassFxRate').value='89,50';
    ui.$('glassFxRate').dispatchEvent(new ui.w.Event('input'));
    assert.match(ui.$('glassFxResult').textContent,/895\s+ALL/);
    ui.$('glassFxRate').value='0';
    ui.$('glassFxRate').dispatchEvent(new ui.w.Event('input'));
    assert.equal(ui.$('glassFxResult').textContent,'—');
  }
  ui.$('glassBack').click();await tick(85);
  assert.equal(visible(ui,'homeView'),true);
}
assert.equal(ui.motions.some(x=>x.frames.some(f=>f.filter==='blur(9px)')),true);
assert.equal(ui.motions.some(x=>x.frames.some(f=>f.filter==='blur(7px)')),true);
tabs[0].click();await tick();ui.w.history.back();await tick(80);
assert.equal(visible(ui,'homeView'),true);
assert.deepEqual(ui.errors,[]);
ui.close();
const reduced=create(demo,{reduce:true});await tick(100);reduced.w.document.querySelector('[data-glass-route="agenda"]').click();await tick();assert.equal(visible(reduced,'agendaView'),true);assert.equal(reduced.motions.length,0);reduced.close();
const live=source.replace('<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>','<script>'+mock+'</script>').replace('<script src="/mobile-home.js" defer></script>','<script>'+read('mobile-home.js')+'</script>').replace('<script src="/pwa.js" defer></script>','');
const desktop=create(live,{mobile:false});await tick(100);assert.equal(visible(desktop,'dashboardView'),true);assert.ok(!desktop.$('appScreen').classList.contains('cms-glass-mounted'));desktop.close();
const deep=create(live,{start:'#agenda'});await tick(100);assert.equal(visible(deep,'agendaView'),true);deep.$('glassBack').click();await tick();assert.equal(visible(deep,'homeView'),true);deep.close();
assert.match(css,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
assert.match(css,/prefers-reduced-motion/);
console.log('PASS: 6 glass routes, collapsed Agenda and Follow-up details, safe note save, official link and local conversion, persisted theme, animated back and browser back, reduced motion and desktop.');
