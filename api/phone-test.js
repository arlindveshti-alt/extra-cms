const {createHash,timingSafeEqual}=require('node:crypto');
const {waitUntil}=require('@vercel/functions');
const {sendNotification}=require('web-push');
const expected=Buffer.from('15fc196aa8fa0ecda9407f68f822c1ed387cc34db396978489dc6d17f2c4ece6','hex'), end=1797340753292;
function validEndpoint(input){
  try{
    const u=new URL(input);
    return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&!u.hash&&
      (u.hostname==='fcm.googleapis.com'||u.hostname==='web.push.apple.com'||u.hostname.endsWith('.push.apple.com')||u.hostname==='updates.push.services.mozilla.com');
  }catch{return false;}
}
function b64(s,n){return typeof s==='string'&&s.length===n&&/^[a-zA-Z0-9_-]+$/.test(s);}
module.exports=(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(process.env.VERCEL_ENV!=='preview'||Date.now()>end)return res.status(404).end();
  if(req.method!=='POST')return res.status(405).end();
  const m=req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{32})$/);
  if(!m||!timingSafeEqual(createHash('sha256').update(m[1]).digest(),expected))return res.status(403).end();
  const {subscription:s,signing}=req.body||{};
  if(!s||typeof s.endpoint!=='string'||s.endpoint.length>2048||!validEndpoint(s.endpoint)||!b64(s.keys?.p256dh,87)||!b64(s.keys?.auth,22)||
      !b64(signing?.publicKey,87)||!b64(signing?.privateKey,43))return res.status(422).end();
  waitUntil(new Promise(resolve=>setTimeout(resolve,15000)).then(async()=>{
    try{
      const reply=await sendNotification({endpoint:s.endpoint,keys:{p256dh:s.keys.p256dh,auth:s.keys.auth}},JSON.stringify({kind:'test',id:'phone-check'}),{
        vapidDetails:{subject:'https://extra-cms.vercel.app',publicKey:signing.publicKey,privateKey:signing.privateKey},
        TTL:90,timeout:5500,urgency:'high',topic:'extracms-phone-test'
      });
      console.info('EXTRA phone test provider status',reply.statusCode);
    }catch(err){console.info('EXTRA phone test not accepted',Number(err?.statusCode)||0);}
  }));
  return res.status(202).json({delay:15});
};