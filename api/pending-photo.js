const {get}=require("@vercel/blob");
const {authorized,reply}=require("../lib/shared");
module.exports=async(req,res)=>{
 if(req.method!=="GET")return reply(res,405,{error:"Method not allowed"});
 const id=typeof req.query.id==="string"?req.query.id:"",ext=typeof req.query.ext==="string"?req.query.ext:"";
 if(!/^[0-9a-f-]{36}$/.test(id)||!["jpg","png","webp"].includes(ext))return reply(res,400,{error:"Invalid photo"});
 let a;try{a=await authorized(req)}catch{return reply(res,503,{error:"Sign-in unavailable"})}
 if(!a)return reply(res,401,{error:"Administrator sign-in required"});
 try{const result=await get("submissions/photos/"+id+"."+ext,{access:"private",useCache:false});
 if(!result||result.statusCode!==200)return reply(res,404,{error:"Photo not found"});
 res.setHeader("Cache-Control","private, no-store");res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Content-Type",ext==="jpg"?"image/jpeg":"image/"+ext);
 return res.status(200).send(Buffer.from(await new Response(result.stream).arrayBuffer()));
 }catch(e){console.error("Pending photo preview error",e.message);return reply(res,503,{error:"Photo unavailable"})}
};
