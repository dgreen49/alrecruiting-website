const crypto=require("node:crypto");
const {put}=require("@vercel/blob");
const {reply,ORIGIN}=require("../lib/shared");
const {unpack,height,weight,safeHighlight,fortyTime,fortyTiming,playerXAccount}=require("../lib/media");
const clean=(v,max)=>typeof v==="string"?v.trim().slice(0,max):"";
function urlCheck(v){try{const u=new URL(v);return u.protocol==="https:"&&u.hostname.length>3&&!u.username&&!u.password&&v.length<=600}catch{return false}}
function verifyChallenge(text,req){
 if(typeof text!=="string"||text.length>200)return false;
 const p=text.split(".");if(p.length!==3||!p[0]||!/^[a-f0-9]{32}$/.test(p[1])||!/^[a-f0-9]{64}$/.test(p[2]))return false;
 const issued=Number(p[0]),age=Date.now()-issued;
 if(!Number.isSafeInteger(issued)||age<2500||age>30*60*1000)return false;
 const expected=crypto.createHmac("sha256",process.env.SESSION_SECRET).update(p[0]+"."+p[1]).digest("hex");
 return crypto.timingSafeEqual(Buffer.from(expected,"hex"),Buffer.from(p[2],"hex"));
}
async function verifyTurnstile(token,req){
 if(!process.env.TURNSTILE_SECRET_KEY)return true;
 if(!token)return false;
 const params=new URLSearchParams({secret:process.env.TURNSTILE_SECRET_KEY,response:token});
 const ip=String(req.headers["x-forwarded-for"]||"").split(",")[0].trim();if(ip)params.set("remoteip",ip);
 const result=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body:params,signal:AbortSignal.timeout(9000)});
 if(!result.ok)return false;return (await result.json()).success===true;
}
module.exports=async(req,res)=>{
 if(req.method!=="POST")return reply(res,405,{error:"Method not allowed"});
 if(req.headers.origin!==ORIGIN)return reply(res,403,{error:"Request must be submitted from ALRecruiting.com"});
 if(!process.env.BLOB_READ_WRITE_TOKEN||!process.env.SESSION_SECRET)return reply(res,503,{error:"Submissions are unavailable"});
 if(!String(req.headers["content-type"]||"").startsWith("application/json"))return reply(res,415,{error:"JSON body required"});
 if(Number(req.headers["content-length"]||0)>2200000)return reply(res,413,{error:"Submission is too large"});
 const b=req.body||{};if(typeof b!=="object"||Array.isArray(b))return reply(res,400,{error:"Invalid submission"});
 if(b.website)return reply(res,200,{ok:true,message:"Your submission has been received for review."});
 if(!verifyChallenge(b.challenge,req))return reply(res,422,{error:"Submission expired or submitted too quickly. Refresh the form and try again."});
 const name=clean(b.name,100),school=clean(b.school,120),year=Number(b.year),position=clean(b.position,10).toUpperCase();
 const offers=clean(b.offers,1000).split(/[,\n]/).map(x=>x.trim().slice(0,120)).filter(Boolean).slice(0,40);
 const commitment=clean(b.commitment,120),source=playerXAccount(b.source),notes=clean(b.notes,900);
 const h=height(b.height),w=weight(b.weight),highlights=safeHighlight(b.highlights);
 const dash=fortyTime(b.fortyTime),timing=fortyTiming(b.fortyTiming);
 if(Boolean(b.fortyTime)!==Boolean(b.fortyTiming)||b.fortyTime&&!dash||b.fortyTiming&&!timing)return reply(res,422,{error:"Enter both a valid 40-yard dash time (e.g. 4.52) and laser/hand timing method, or leave both blank."});
 if(b.height&&!h||b.weight&&!w||b.highlights&&!highlights)return reply(res,422,{error:"Check height (example: 6\'2\"), weight (pounds), or highlight URL."});
 if(b.photo&&!b.photoRights)return reply(res,422,{error:"Confirm you own the photo or have permission to authorize its publication."});
 let photo=null;try{if(b.photo)photo=unpack(b.photo)}catch(e){return reply(res,422,{error:e.message})}
 if(!name||!school||!Number.isInteger(year)||year<2026||year>2045||!["QB","RB","WR","TE","OL","DL","LB","DB","ATH","K","P"].includes(position)||!source)return reply(res,422,{error:"Complete required fields and enter the player’s X username (for example, @PlayerUsername)."});
 if(!b.confirmPublic)return reply(res,422,{error:"Please confirm that the information is public and appropriate to share."});
 if((process.env.TURNSTILE_SECRET_KEY&&!process.env.TURNSTILE_SITE_KEY)||(process.env.TURNSTILE_SITE_KEY&&!process.env.TURNSTILE_SECRET_KEY))return reply(res,503,{error:"Anti-spam verification is not configured correctly."});
 try{
 if(!await verifyTurnstile(b.turnstileToken,req))return reply(res,422,{error:"Anti-spam verification failed. Please try again."});
 // Up to three submissions per IP in a fixed 10-minute window, using atomic private markers.
 // This permits "Add Another Prospect" while retaining a basic abuse limit.
 const ip=String(req.headers["x-forwarded-for"]||req.socket?.remoteAddress||"unknown").split(",")[0].trim();
 const windowId=Math.floor(Date.now()/600000);
 const hash=crypto.createHmac("sha256",process.env.SESSION_SECRET).update(ip).digest("hex").slice(0,32);
 let rateSlot=false;
 for(let i=0;i<3;i++){
  const marker="submissions/limits/"+windowId+"/"+hash+(i?"-"+i:"")+".txt";
  try{await put(marker,"1",{access:"private",contentType:"text/plain",addRandomSuffix:false,allowOverwrite:false});rateSlot=true;break}
  catch(e){if(/already|exists|conflict|409/i.test(String(e.message||"")))continue;throw e}
 }
 if(!rateSlot)return reply(res,429,{error:"You have submitted several prospects recently. Please try again after the 10-minute submission window."});
 const id=crypto.randomUUID(),record={id,name,school,year,position,offers:[...new Set(offers)],commitment,source,notes,height:h,weight:w,fortyTime:dash,fortyTiming:timing,highlights,photoRights:!!photo&&b.photoRights===true,photoExt:photo?.ext||"",submittedAt:new Date().toISOString()};
 if(photo)await put("submissions/photos/"+id+"."+photo.ext,photo.bytes,{access:"private",contentType:photo.mime,addRandomSuffix:false,allowOverwrite:false});
 await put("submissions/pending/"+id+".json",JSON.stringify(record),{access:"private",contentType:"application/json",addRandomSuffix:false,allowOverwrite:false});
 return reply(res,201,{ok:true,message:"Thanks! Your prospect information has been submitted for review. It will not appear publicly unless approved."});
 }catch(e){console.error("Public submission storage error",e?.message);return reply(res,503,{error:"We couldn't save your submission right now. Please try again later."})}
};
