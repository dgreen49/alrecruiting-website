const crypto=require("node:crypto");
const {reply}=require("../lib/shared");
const {configured}=require("../lib/submission-security");
module.exports=async(req,res)=>{
 if(req.method!=="GET")return reply(res,405,{error:"Method not allowed"});
 if(!process.env.BLOB_READ_WRITE_TOKEN||!process.env.SESSION_SECRET||!configured())return reply(res,503,{available:false,error:"Submissions are temporarily unavailable"});
 const issued=Date.now(),nonce=crypto.randomBytes(16).toString("hex");
 const payload=issued+"."+nonce;
 const signature=crypto.createHmac("sha256",process.env.SESSION_SECRET).update(payload).digest("hex");
 return reply(res,200,{available:true,challenge:payload+"."+signature,turnstileSiteKey:process.env.TURNSTILE_SITE_KEY||""});
};

