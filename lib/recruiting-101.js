const crypto=require("node:crypto");
const {put,list,get,del}=require("@vercel/blob");
const {reply,sameOrigin,authorized}=require("./shared");
const {configured,validChallenge,verifyTurnstile}=require("./submission-security");
const prefix="recruiting-101/";
const opts={access:"private",contentType:"application/json",addRandomSuffix:false,allowOverwrite:false};
const conflict=e=>/already exists|already been uploaded|conflict|409|overwrite/i.test(String(e?.message||""));
const digest=value=>crypto.createHash("sha256").update(value).digest("hex");
const hmac=value=>crypto.createHmac("sha256",process.env.SESSION_SECRET).update(value).digest("hex");
const text=(v)=>typeof v==="string"?v.trim():"";
const emailValid=e=>e.length<=254&&/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/i.test(e)&&!e.includes("..")&&e.split("@")[0].length<=64;
const message=kind=>kind==="question"?"Thank you! Your question has been submitted. We may answer it in a future Recruiting 101 update.":"Thank you! You’re on the newsletter signup list.";
async function submit(req,res){
 if(req.method!=="POST")return reply(res,405,{error:"Method not allowed"});
 if(!sameOrigin(req))return reply(res,403,{error:"Submit from ALRecruiting.com"});
 if(!process.env.BLOB_READ_WRITE_TOKEN||!process.env.SESSION_SECRET||!configured())return reply(res,503,{error:"Submissions are temporarily unavailable."});
 if(!String(req.headers["content-type"]||"").startsWith("application/json"))return reply(res,415,{error:"JSON body required"});
 if(Number(req.headers["content-length"]||0)>12000)return reply(res,413,{error:"Submission is too large"});
 const b=req.body;
 if(!b||typeof b!=="object"||Array.isArray(b)||!["question","newsletter"].includes(b.kind))return reply(res,400,{error:"Invalid submission"});
 if(b.website)return reply(res,200,{ok:true,message:message(b.kind)});
 const question=text(b.question),email=text(b.email).toLowerCase();
 if(b.kind==="question"&&(question.length<10||question.length>1500||b.confirm!==true))return reply(res,422,{error:"Enter a question (10–1,500 characters) and confirm it contains no personal information."});
 if(b.kind==="newsletter"&&(!emailValid(email)||b.consent!==true))return reply(res,422,{error:"Enter a valid email address and confirm your newsletter signup."});
 if(!validChallenge(b.challenge))return reply(res,422,{error:"Security check expired or submitted too quickly. Please try again."});
 try{
  if(!await verifyTurnstile(b.turnstileToken,"recruiting101"))return reply(res,422,{error:"Security verification failed. Please try again."});
  const ip=String(req.headers["x-forwarded-for"]||req.socket?.remoteAddress||"unknown").split(",")[0].trim();
  const windowId=Math.floor(Date.now()/600000),hash=hmac(ip);
  let allowed=false;
  for(let i=0;i<5;i++){
   try{await put(prefix+"limits/"+windowId+"/"+hash+"-"+i+".json","1",opts);allowed=true;break}
   catch(e){if(!conflict(e))throw e}
  }
  if(!allowed)return reply(res,429,{error:"Too many submissions. Please try again in 10 minutes."});
  const submittedAt=new Date().toISOString();
  if(b.kind==="question"){
   const id=crypto.randomUUID();
   await put(prefix+"questions/"+id+".json",JSON.stringify({id,question,submittedAt}),opts);
  }else{
   // A deterministic private identifier prevents duplicate signups, without exposing the address in a URL.
   const id=digest(email);
   try{await put(prefix+"subscribers/"+id+".json",JSON.stringify({id,email,submittedAt,consentVersion:"newsletter-v1-adult-opt-in"}),opts)}
   catch(e){if(!conflict(e))throw e}
  }
  return reply(res,201,{ok:true,message:message(b.kind)});
 }catch(e){console.error("Recruiting 101 submission failed");return reply(res,503,{error:"Unable to save right now. Please try again later."})}
}
async function admin(req,res){
 if(!["GET","POST"].includes(req.method))return reply(res,405,{error:"Method not allowed"});
 if(req.method==="POST"&&!sameOrigin(req))return reply(res,403,{error:"Invalid origin"});
 let auth;try{auth=await authorized(req)}catch{return reply(res,503,{error:"Unable to authenticate"})}
 if(!auth)return reply(res,401,{error:"Administrator sign-in required"});
 if(!process.env.BLOB_READ_WRITE_TOKEN)return reply(res,503,{error:"Private storage is unavailable"});
 const kind=req.method==="GET"?req.query?.view:req.body?.view;
 if(!["questions","subscribers"].includes(kind))return reply(res,400,{error:"Invalid list"});
 const idValid=id=>typeof id==="string"&&(kind==="questions"?/^[a-f0-9-]{36}$/:/^[a-f0-9]{64}$/).test(id);
 const base=prefix+kind+"/";
 try{
  if(req.method==="POST"){
   if(!String(req.headers["content-type"]||"").startsWith("application/json")||req.body?.action!=="delete"||!idValid(req.body?.id))return reply(res,400,{error:"Invalid deletion request"});
   await del(base+req.body.id+".json");
   return reply(res,200,{ok:true});
  }
  const cursor=typeof req.query?.cursor==="string"&&req.query.cursor.length<=2000?req.query.cursor:undefined;
  const result=await list({prefix:base,limit:50,cursor});
  const items=await Promise.all(result.blobs.map(async blob=>{
   const id=blob.pathname.slice(base.length,-5);
   if(!blob.pathname.startsWith(base)||!blob.pathname.endsWith(".json")||!idValid(id))return null;
   const r=await get(blob.pathname,{access:"private",useCache:false});
   if(!r||r.statusCode!==200)throw Error("Unable to read record");
   const item=await new Response(r.stream).json();
   if(item.id!==id)throw Error("Invalid record");
   return kind==="questions"?{id,question:item.question,submittedAt:item.submittedAt}:{id,email:item.email,submittedAt:item.submittedAt};
  }));
  return reply(res,200,{items:items.filter(Boolean).sort((a,b)=>b.submittedAt.localeCompare(a.submittedAt)),cursor:result.hasMore?result.cursor:null});
 }catch(e){console.error("Recruiting 101 admin operation failed");return reply(res,503,{error:"Unable to complete request. Please try again."})}
}
module.exports={submit,admin};
