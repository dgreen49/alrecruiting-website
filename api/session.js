const {authorized,configured,reply}=require("../lib/shared");
module.exports=async(req,res)=>{
 if(req.method!=="GET")return reply(res,405,{error:"Method not allowed"});
 try{const session=await authorized(req);return reply(res,200,{authenticated:!!session,user:session?session.user:null,configured:configured()})}
 catch(e){console.error("Session check error",e.message);return reply(res,503,{authenticated:false,configured:configured(),error:"Unable to verify GitHub session"})}
};
