const crypto=require('node:crypto');
const configured=()=>Boolean(process.env.TURNSTILE_SITE_KEY)===Boolean(process.env.TURNSTILE_SECRET_KEY);
function validChallenge(text){
 if(typeof text!=="string"||text.length>200||!process.env.SESSION_SECRET)return false;
 const p=text.split('.');
 if(p.length!==3||!/^\d+$/.test(p[0])||!/^[a-f0-9]{32}$/.test(p[1])||!/^[a-f0-9]{64}$/.test(p[2]))return false;
 const issued=Number(p[0]),age=Date.now()-issued;
 if(!Number.isSafeInteger(issued)||age<2500||age>1800000)return false;
 const expected=crypto.createHmac('sha256',process.env.SESSION_SECRET).update(p[0]+'.'+p[1]).digest('hex');
 return crypto.timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(p[2],'hex'));
}
async function verifyTurnstile(token,action){
 if(!configured())throw Error('Incomplete anti-spam configuration');
 if(!process.env.TURNSTILE_SECRET_KEY)return true;
 if(typeof token!=='string'||!token||token.length>2048)return false;
 const r=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
  method:'POST',body:new URLSearchParams({secret:process.env.TURNSTILE_SECRET_KEY,response:token}),signal:AbortSignal.timeout(9000)
 });
 if(!r.ok)throw Error('Anti-spam verification unavailable');
 const result=await r.json();
 return result.success===true&&result.hostname==='alrecruiting.com'&&result.action===action;
}
module.exports={configured,validChallenge,verifyTurnstile};
