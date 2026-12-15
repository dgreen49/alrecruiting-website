const extraHandlers={
 "submit-news":require("../lib/news-handlers/submit-news"),
 "review-news":require("../lib/news-handlers/review-news"),
 "news-photo":require("../lib/news-handlers/news-photo"),
 "news-article":require("../lib/news-handlers/news-article")
};
const {reply}=require("../lib/shared");
module.exports=async(req,res)=>{
 const action=String(req.query?.kind||"");
 if(Object.prototype.hasOwnProperty.call(extraHandlers,action))return extraHandlers[action](req,res);
 if(req.method!=="GET")return reply(res,405,{error:"Method not allowed"});
 const kind=String(req.query.kind||"");
 if(!["prospects","news"].includes(kind))return reply(res,400,{error:"Unknown public data"});
 res.setHeader("Cache-Control","public, s-maxage=90, stale-while-revalidate=30");
 try{
  const url="https://api.github.com/repos/dgreen49/alrecruiting-website/contents/data/"+kind+".json";
  const response=await fetch(url,{headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"ALRecruitingPublicSite"},cache:"no-store",signal:AbortSignal.timeout(9000)});
  if(!response.ok)throw Error("GitHub API "+response.status);
  const file=await response.json();
  const items=JSON.parse(Buffer.from(file.content,"base64").toString("utf8"));
  if(!Array.isArray(items))throw Error("Invalid published data");
  return reply(res,200,{items});
 }catch(e){
  console.error("Public data API error",e.message);
  try{
   const url="https://raw.githubusercontent.com/dgreen49/alrecruiting-website/main/data/"+kind+".json?fresh="+Date.now();
   const response=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(8000)});
   if(response.ok){const items=await response.json();if(Array.isArray(items))return reply(res,200,{items})}
  }catch(e){console.error("Public data fallback error",e.message)}
  res.setHeader("Cache-Control","no-store");
  return reply(res,503,{error:"Unable to load latest recruiting data"});
 }
};