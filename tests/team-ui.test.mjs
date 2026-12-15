import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM,VirtualConsole} from 'jsdom';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'), ids={manager:'mgr',admin:'adm',agent:'agt',newMember:'new'};
const team=Object.entries(ids).slice(0,3).map(([role,id])=>({id,full_name:role,role,email:role+'@example.invalid',is_active:true}));
const contact={id:41,owner_id:ids.agent,full_name:'Synthetic Contact',phone:'35569000000',status:'i_ri',priority:'normal',custom_fields:[]};
async function instance(role) {
 const requests=[],errors=[];
 const client={
  auth:{getUser:async()=>({data:{user:{id:ids[role],email:role+'@example.invalid'}}}),onAuthStateChange(){},signOut:async()=>({}),signUp:async data=>{requests.push(['signup',data.email]);return {data:{user:{id:ids.newMember}}};}},
  rpc:async (n,params)=>{requests.push(['rpc',n,params]);return {data:n==='cms_manager_agent_roster'?[team[2]]:null,error:null}},
  from(name){
   let where={},write=null;
   const data=()=> name==='profiles'?(where.id===ids.newMember?[{id:ids.newMember,email:'new@example.invalid'}]:where.id?team.filter(u=>u.id===where.id):team):name==='contacts'?[contact]:[];
   const q={select(){return q},order(){return q},gte(){return q},lte(){return q},limit(){return q},eq(k,v){where[k]=v;return q},
    single(){return Promise.resolve({data:write?{id:53}:data()[0],error:null});},
    insert(v){write=v;requests.push(['insert',name,v]);return q},
    then(f){return Promise.resolve(f({data:data(),error:null}));}};
   return q;
  }
 };
 const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 const dom=new JSDOM(html,{url:'https://example.invalid',pretendToBeVisual:true,runScripts:'dangerously',virtualConsole:vc,beforeParse(w){w.supabase={createClient:()=>client};w.alert=()=>{};}});
 const w=dom.window, el=x=>w.document.getElementById(x);await new Promise(r=>setTimeout(r,120));
 assert.deepEqual(errors,[]);
 return {w,el,requests,close:()=>dom.window.close()};
}
const m=await instance('manager');
assert.equal(m.el('sideRole').textContent,'Menaxher');
assert.ok(m.el('adminOnlyTeamBtn').classList.contains('hidden'));
assert.ok(m.el('newContactBtn').classList.contains('hidden'));
assert.equal(m.requests.some(x=>x[1]==='cms_manager_agent_roster'),true);
m.w.setView('contacts');
assert.match(m.el('contactsBody').textContent,/Synthetic Contact/);
assert.equal(m.el('contactsBody').querySelectorAll('select').length,0);
m.w.openContactModal('41');
assert.ok(m.el('c_owner').disabled&&m.el('c_name').disabled&&m.el('saveContactBtn').disabled);
m.w.closeContactModal();
m.w.setView('agenda');
m.el('agendaAdd').click();
assert.equal(m.el('agendaAssign').value,'agt');
assert.equal(m.el('agendaKind').value,'task');
assert.equal(m.el('agendaKind').disabled,true);
m.el('agendaTitle').value='Takim test';
m.el('agendaDate').value='2032-01-15';
m.el('agendaStart').value='14:30';
await m.w.agendaSave({preventDefault(){}});
assert.ok(m.requests.some(x=>x[0]==='insert'&&x[1]==='agenda_events'&&x[2].kind==='task'&&x[2].owner_id==='agt'));
m.close();

const a=await instance('admin');
a.w.openUserModal();
assert.deepEqual(Array.from(a.el('u_role').options,x=>x.value),['agent','manager','admin']);
assert.equal(a.el('u_phone').type,'tel');
assert.equal(a.el('u_avatar').type,'file');
a.el('u_name').value='Synthetic New';
a.el('u_email').value='new@example.invalid';
a.el('u_password').value='Synthetic Fixture Only';
a.el('u_phone').value='+355 69 123 4567';
a.el('u_role').value='manager';
await a.w.saveUser();
assert.ok(a.requests.some(x=>x[1]==='cms_admin_finish_member'&&x[2].p_role==='manager'&&x[2].p_phone.startsWith('+355')));
assert.ok(!a.el('userModalWrap').classList.contains('open'));
a.close();
console.log('PASS: Manager sees read-only contact, no Team management, can assign task; Admin can choose role, phone and photo.');
