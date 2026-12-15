const titles=Object.freeze({call:'Telefonatë',viewing:'Vizitë prone',meeting:'Takim',event:'Aktivitet në agjendë',task:'Detyrë',followup:'Follow up'});
const fmtDate=d=>d.replaceAll('-','');
const fmtTime=d=>d.toISOString().replaceAll('-','').replaceAll(':','').split('.')[0]+'Z';
const compact=d=>/^\d{4}-\d{2}-\d{2}$/.test(d??'')&&Number.isFinite(Date.parse(d));
const esc=s=>s.replaceAll('\\','\\\\').replaceAll(',','\\,').replaceAll(';','\\;').replace(/\r\n|[\r\n]/g,'\\n');
export async function sha256(value){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
}
export function calendar(rows){
 const out=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Extra Realty//Extra CMS Calendar//SQ','CALSCALE:GREGORIAN','METHOD:PUBLISH','X-WR-CALNAME:Extra CMS','X-WR-TIMEZONE:Europe/Tirane'];
 for(const row of rows){
  if(!/^[a-f0-9]{32}$/.test(row.uid??'')||!Object.hasOwn(titles,row.kind)||!compact(row.day)) continue;
  const start=row.starts?new Date(row.starts):null,end=row.ends?new Date(row.ends):null;
  if(start&&!Number.isFinite(+start)) continue;
  const day=new Date(row.day+'T00:00:00Z');
  const next=new Date(+day+86400000).toISOString().slice(0,10);
  const stamp=start??day;
  out.push('BEGIN:VEVENT','UID:'+row.uid+'@extra-cms.vercel.app','DTSTAMP:'+fmtTime(stamp));
  if(start){
   out.push('DTSTART:'+fmtTime(start),'DTEND:'+fmtTime(end&&+end>+start?end:new Date(+start+1800000)));
  }else{
   out.push('DTSTART;VALUE=DATE:'+fmtDate(row.day),'DTEND;VALUE=DATE:'+fmtDate(next));
  }
  out.push('SUMMARY:'+esc(titles[row.kind]),'CLASS:PRIVATE','TRANSP:TRANSPARENT',
   'URL:https://extra-cms.vercel.app/'+(row.kind==='followup'?'#followups':'#agenda'),'END:VEVENT');
 }
 return out.concat('END:VCALENDAR','').join('\r\n');
}
