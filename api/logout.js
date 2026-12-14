const {reply,sameOrigin}=require("../lib/shared");
module.exports=async(req,res)=>{
 if(req.method!=="POST")return reply(res,405,{error:"Method not allowed"});
 if(!sameOrigin(req))return reply(res,403,{error:"Invalid request origin"});
 res.setHeader("Set-Cookie","ar_session=; Path=/api; Max-Age=0; HttpOnly; Secure; SameSite=Lax");return reply(res,200,{ok:true});
};
