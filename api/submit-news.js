const crypto=require("node:crypto");
const {put}=require("@vercel/blob");
const {reply,ORIGIN}=require("../lib/shared");
const {unpack}=require("../lib/media");
const {validate}=require("../lib/news");
function validChallenge(s){
 if(typeof s!=="string"||s.length>200)return false;
 const p=s.split(".");if(p.length!==3||!/^\d+$/.test(p[0])||!/^[a-f0-9]{32}$/.test(p[1])||!/^[a-f0-9]{64}$/.test(p[2]))return false;
 const age=Date.now()-Number(p[0]);if(age<2500||age>1800000)return false;
 const h=crypto.createHmac("sha256",process.env.SESSION_SECRET).update(p[0]+"."+p[1]).digest("hex");
 return crypto.timingSafeEqual(Buffer.from(h,"hex"),Buffer.from(p[2],"hex"));
}
module.exports=async(req,res)=>{
 if(req.method!=="POST")return reply(res,405,{error:"Method not allowed"});
 if(req.headers.origin!==ORIGIN)return reply(res,403,{error:"Submit from ALRecruiting.com"});
 if(!process.env.SESSION_SECRET||!process.env.BLOB_READ_WRITE_TOKEN)return reply(res,503,{error:"Submissions unavailable"});
 if(!String(req.headers["content-type"]||"").startsWith("application/json"))return reply(res,415,{error:"JSON required"});
 if(Number(req.headers["content-length"]||0)>3900000)return reply(res,413,{error:"Submission too large"});
 const b=req.body||{};
 if(typeof b!=="object"||Array.isArray(b))return reply(res,400,{error:"Invalid submission"});
 if(b.website)return reply(res,200,{ok:true,message:"Submission received"});
 if(!validChallenge(b.challenge))return reply(res,422,{error:"Submission expired or completed too quickly. Reload and try again."});
 let item,photos;try{
 item=validate(b);if(!b.confirmPublic)throw Error("Confirm the recruiting details are appropriate to publish");
 photos=Array.isArray(b.photos)?b.photos:[];if(photos.length>3)throw Error("Upload at most 3 images");
 if(photos.length&&!b.photoRights)throw Error("You must own these images or have the copyright owner's permission to publish them");
 photos=photos.map(p=>unpack(p));
 }catch(e){return reply(res,422,{error:e.message})}
 if(process.env.TURNSTILE_SECRET_KEY){
  if(!b.turnstileToken)return reply(res,422,{error:"Anti-spam verification required"});
  try{const result=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body:new URLSearchParams({secret:process.env.TURNSTILE_SECRET_KEY,response:b.turnstileToken}),signal:AbortSignal.timeout(9000)});if(!result.ok||(await result.json()).success!==true)return reply(res,422,{error:"Anti-spam verification failed"})}catch{return reply(res,503,{error:"Anti-spam verification unavailable"})}
 }
 try{
 const ip=String(req.headers["x-forwarded-for"]||req.socket?.remoteAddress||"unknown").split(",")[0].trim();
 const windowId=Math.floor(Date.now()/600000);
 const hash=crypto.createHmac("sha256",process.env.SESSION_SECRET).update(ip).digest("hex").slice(0,32);
 let allowed=false;
 for(let i=0;i<3;i++){try{await put("news/limits/"+windowId+"/"+hash+"-"+i+".txt","1",{access:"private",contentType:"text/plain",addRandomSuffix:false,allowOverwrite:false});allowed=true;break}catch(e){if(/already|exists|conflict|409/i.test(e.message||""))continue;throw e}}
 if(!allowed)return reply(res,429,{error:"You have submitted several news tips. Please try again after 10 minutes."});
 const id=crypto.randomUUID();
 const record={...item,id,photoRights:!!photos.length&&b.photoRights===true,photos:photos.map((p,i)=>({index:i,ext:p.ext})),submittedAt:new Date().toISOString()};
 for(let i=0;i<photos.length;i++)await put("news/photos/"+id+"-"+i+"."+photos[i].ext,photos[i].bytes,{access:"private",contentType:photos[i].mime,addRandomSuffix:false,allowOverwrite:false});
 await put("news/pending/"+id+".json",JSON.stringify(record),{access:"private",contentType:"application/json",addRandomSuffix:false,allowOverwrite:false});
 return reply(res,201,{ok:true,message:"Thank you! Your recruiting news has been submitted for review."});
 }catch(e){console.error("News intake error",e.message);return reply(res,503,{error:"Unable to submit recruiting news right now"})}
};
