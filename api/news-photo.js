const {get}=require("@vercel/blob");
const {authorized,reply}=require("../lib/shared");
module.exports=async(req,res)=>{
 if(req.method!=="GET")return reply(res,405,{error:"Method not allowed"});
 const id=typeof req.query.id==="string"?req.query.id:"",index=Number(req.query.index),ext=String(req.query.ext||"");
 if(!/^[a-f0-9-]{36}$/.test(id)||!Number.isInteger(index)||index<0||index>2||!["jpg","png","webp"].includes(ext))return reply(res,400,{error:"Invalid image"});
 let a;try{a=await authorized(req)}catch{return reply(res,503,{error:"Authentication unavailable"})}
 if(!a)return reply(res,401,{error:"Administrator sign-in required"});
 try{const r=await get("news/photos/"+id+"-"+index+"."+ext,{access:"private",useCache:false});if(!r||r.statusCode!==200)return reply(res,404,{error:"Image unavailable"});
 res.setHeader("Content-Type",ext==="jpg"?"image/jpeg":"image/"+ext);res.setHeader("Cache-Control","private, no-store");res.setHeader("X-Content-Type-Options","nosniff");
 return res.status(200).send(Buffer.from(await new Response(r.stream).arrayBuffer()));
 }catch{return reply(res,503,{error:"Image unavailable"})}
};
