import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const file=path=>fs.readFileSync(new URL('../'+path,import.meta.url),'utf8');
const code=file('daily-motivation.js');
const box={textContent:''},listeners={};
let current='2026-12-15T22:59:59Z',interval;
class TestDate extends Date { constructor(){super(current)} }
TestDate.UTC=Date.UTC;
vm.runInNewContext(code,{
  document:{getElementById:()=>box,visibilityState:'visible',addEventListener:(k,f)=>listeners[k]=f},
  window:{addEventListener:(k,f)=>listeners[k]=f},Date:TestDate,Intl,
  setInterval:(f)=>{interval=f;return 1},clearInterval(){},
});
const first=box.textContent;
assert.ok(first.length>35);
current='2026-12-15T23:00:00Z';
interval();
assert.notEqual(box.textContent,first,'Tirana midnight changes the motivation');
const second=box.textContent;
current='2026-12-16T19:15:00Z';
listeners.focus();
assert.equal(box.textContent,second,'Same date uses the same message');
current='2026-12-16T23:00:00Z';
listeners.pageshow();
assert.notEqual(box.textContent,second,'Returning to the app refreshes the message');
const values=new Set();
for(let n=0;n<200;n++){
  current=new Date(Date.UTC(2027,0,n+1,12)).toISOString();interval();
  assert.ok(!values.has(box.textContent),'No repeated combination in 200 consecutive days');
  values.add(box.textContent);
}
assert.match(file('index.html'),/id="glassMotivationTitle">Motivim për sot<\/h2>/);
console.log('PASS: 200 unique daily messages, Tirana midnight and resume refresh.');
