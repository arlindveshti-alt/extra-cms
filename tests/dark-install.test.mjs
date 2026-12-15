import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=(p)=>fs.readFileSync(new URL('../'+p,import.meta.url));
const code=String(read('mobile-theme.js'));
function testTheme(saved,systemDark){
  const docListeners={},winListeners={};
  const root={dataset:{}}, storage={value:saved};
  const btns=['light','dark','system'].map(v=>({dataset:{cmsThemeChoice:v},setAttribute(k,x){this[k]=x}}));
  const meta={setAttribute(k,x){this[k]=x}};
  vm.runInNewContext(code,{
    document:{documentElement:root,querySelector:()=>meta,querySelectorAll:()=>btns,addEventListener:(k,f)=>docListeners[k]=f},
    matchMedia:()=>({matches:systemDark,addEventListener(){}}),
    localStorage:{getItem:()=>storage.value,setItem:(_,v)=>storage.value=v},
    addEventListener:(k,f)=>winListeners[k]=f,
  });
  return {root,meta,btns,storage,docListeners,winListeners};
}
const fresh=testTheme(null,false);
assert.equal(fresh.root.dataset.cmsTheme,'dark');
assert.equal(fresh.meta.content,'#131a29');
assert.equal(fresh.btns[1]['aria-pressed'],'true');
assert.equal(testTheme('light',true).root.dataset.cmsTheme,'light');
assert.equal(testTheme('dark',false).root.dataset.cmsTheme,'dark');
assert.equal(testTheme('system',false).root.dataset.cmsTheme,'light');
assert.equal(testTheme('system',true).root.dataset.cmsTheme,'dark');
fresh.docListeners.click({target:{closest:()=>fresh.btns[0]}});
assert.equal(fresh.storage.value,'light');
fresh.winListeners.storage({key:'extra-cms-ui-theme-v1',newValue:null});
assert.equal(fresh.root.dataset.cmsTheme,'dark');
const manifest=JSON.parse(read('manifest.webmanifest'));
assert.equal(manifest.id,'/');
assert.equal(manifest.start_url,'/');
assert.equal(manifest.background_color,'#131a29');
for(const icon of [...manifest.icons,{src:'/icons/extra-dark-touch-180.png',sizes:'180x180'}]){
  const png=read(icon.src.substring(1)),[w,h]=icon.sizes.split('x').map(Number);
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[w,h]);
}
assert.ok(manifest.icons.some(i=>i.purpose==='maskable'));
assert.match(String(read('index.html')),/rel="apple-touch-icon" sizes="180x180" href="\/icons\/extra-dark-touch-180\.png"/);
console.log('PASS: Dark default, saved Light/Dark/Automatic unchanged, app identity stable, Android/iOS icon sizes.');
