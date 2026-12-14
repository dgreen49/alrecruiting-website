const {authorized,reply,sameOrigin}=require("../lib/shared");
const {unpack,publishPhoto}=require("../lib/media");
module.exports=async(req,res)=>{
 if(req.method!=="POST")return reply(res,405,{error:"Method not allowed"});
 if(!sameOrigin(req))return reply(res,403,{error:"Invalid origin"});
 let auth;try{auth=await authorized(req)}catch{return reply(res,503,{error:"Authentication unavailable"})}
 if(!auth)return reply(res,401,{error:"Administrator sign-in required"});
 if(Number(req.headers["content-length"]||0)>1900000)return reply(res,413,{error:"Image upload too large"});
 if(!req.body?.photo||req.body?.photoRights!==true)return reply(res,422,{error:"A photo and rights confirmation are required"});
 try{const image=unpack(req.body.photo);const photo=await publishPhoto(auth.token,image.bytes,image.ext);return reply(res,200,{photo})}
 catch(e){return reply(res,422,{error:String(e.message||"Unable to upload photo")})}
};
