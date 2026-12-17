const {REPO,HEADER,authorized,reply,sameOrigin}=require("../lib/shared");
const {safePhoto,safeHighlight,height,weight,fortyTime,fortyTiming,playerXAccount}=require("../lib/media");
const {validate:validateNews,headline:newsHeadline}=require("../lib/news");
const PATHS={prospects:"data/prospects.json",news:"data/news.json"};
const raw=v=>typeof v==="string"?v.trim():"";
const clean=(v,max)=>raw(v).slice(0,max);
function validUrl(v){if(!v)return "";try{const u=new URL(String(v));if(u.protocol!=="https:"||!u.hostname||u.username||u.password||String(v).length>600)throw Error();return u.toString()}catch{throw Error("Each source must be a valid HTTPS link")}}
function citationLinks(value){
 if(!Array.isArray(value))return [];
 return value.slice(0,5).filter(x=>x&&typeof x==="object"&&clean(x.label,100)&&x.url).map(x=>({label:clean(x.label,100),url:validUrl(x.url)})).filter(x=>x.url);
}
function articleImage(value){
 if(safePhoto(value))return safePhoto(value);
 try{const u=new URL(value);if(u.protocol!=="https:"||u.username||u.password)return "";
 if(u.hostname==="upload.wikimedia.org"&&u.pathname.startsWith("/wikipedia/commons/"))return u.href;
 if(u.hostname==="raw.githubusercontent.com"&&u.pathname.startsWith("/"+REPO+"/main/media/news/")&&/\.(png|jpe?g|webp)$/i.test(u.pathname))return u.href;
 }catch{}
 return "";
}
function validate(input,kind){
 if(!Array.isArray(input)||input.length>1500)throw Error("Expected a list of up to 1500 records");
 return input.map((item,i)=>{
 if(!item||typeof item!=="object"||Array.isArray(item))throw Error("Invalid record at row "+(i+1));
 if(kind==="prospects"){
 const name=clean(item.name,100),school=clean(item.school,120),position=clean(item.position,10).toUpperCase(),year=Number(item.year);
 if(!name||!school||!["QB","RB","WR","TE","OL","DL","LB","DB","ATH","K","P"].includes(position)||!Number.isInteger(year)||year<2026||year>2045)throw Error("Incomplete player name, school, class, or position on row "+(i+1));
 if(!Array.isArray(item.offers)||item.offers.length>60)throw Error("Invalid offers on row "+(i+1));
 const offers=[...new Set(item.offers.map(x=>clean(x,120)).filter(Boolean))];
 const source=playerXAccount(item.source);if(!source)throw Error("A valid player X account URL is required for each published prospect");
 if(item.height&&!height(item.height))throw Error("Invalid height on row "+(i+1));
 if(item.weight&&!weight(item.weight))throw Error("Invalid weight on row "+(i+1));
 if(item.highlights&&!safeHighlight(item.highlights))throw Error("Invalid highlight URL on row "+(i+1));
 if(item.photo&&!safePhoto(item.photo))throw Error("Invalid player photo URL on row "+(i+1));
 if(Boolean(item.fortyTime)!==Boolean(item.fortyTiming)||item.fortyTime&&!fortyTime(item.fortyTime)||item.fortyTiming&&!fortyTiming(item.fortyTiming))throw Error("40-yard dash requires a valid time and laser/hand timing method on row "+(i+1));
 return {name,school,year,position,offers,commitment:clean(item.commitment,120),source,height:height(item.height),weight:weight(item.weight),fortyTime:fortyTime(item.fortyTime),fortyTiming:fortyTiming(item.fortyTiming),highlights:safeHighlight(item.highlights),photo:safePhoto(item.photo),...(Array.isArray(item.offerSources)?{offerSources:citationLinks(item.offerSources)}:{})};
 }
 if(item.id&&item.type){
  if(!/^[a-f0-9-]{36}$/.test(item.id))throw Error("Invalid news ID on row "+(i+1));
  const p=validateNews(item),imgs=Array.isArray(item.images)?item.images.map(articleImage).filter(Boolean).slice(0,3):[];
  const displayTitle=clean(item.title,180)||newsHeadline(p);
  return {...p,id:item.id,title:displayTitle,summary:clean(item.summary,650),images:imgs,url:validUrl(item.url)||p.source||"",publishedAt:clean(item.publishedAt,40),...(Array.isArray(item.body)?{body:item.body.slice(0,15).map(x=>clean(x,1600)).filter(Boolean)}:{}),...(Array.isArray(item.sources)?{sources:citationLinks(item.sources)}:{}),...(item.photoCredit?{photoCredit:clean(item.photoCredit,300)}:{})};
 }
 const title=clean(item.title,180),summary=clean(item.summary,650),date=raw(item.date),url=validUrl(item.url);
 if(!title||!summary||!url||!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(new Date(date+"T00:00:00Z").getTime()))throw Error("Invalid news title, date, summary or source on row "+(i+1));
 return {title,date,summary,url};
 });
}
async function gh(token,method,path,body){
 const r=await fetch("https://api.github.com/repos/"+REPO+"/contents/"+path,{method,headers:{...HEADER,Authorization:"Bearer "+token,...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});
 const json=await r.json().catch(()=>({}));return {status:r.status,ok:r.ok,data:json};
}
module.exports=async(req,res)=>{
 res.setHeader("Cache-Control","no-store");
 if(!["GET","PUT"].includes(req.method))return reply(res,405,{error:"Method not allowed"});
 if(req.method==="PUT"&&!sameOrigin(req))return reply(res,403,{error:"Invalid request origin"});
 const kind=String(req.query.kind||""),path=PATHS[kind];if(!path)return reply(res,400,{error:"Unknown record type"});
 let auth;try{auth=await authorized(req)}catch(err){console.error("Auth unavailable",err.message);return reply(res,503,{error:"Authentication unavailable"})}
 if(!auth)return reply(res,401,{error:"GitHub administrator sign-in required"});
 if(req.method==="GET"){
 try{const r=await gh(auth.token,"GET",path);if(!r.ok)return reply(res,r.status===403?403:502,{error:"Cannot load GitHub file ("+r.status+")"});
 const content=JSON.parse(Buffer.from(r.data.content,"base64").toString("utf8"));return reply(res,200,{items:content,sha:r.data.sha})}
 catch(err){console.error("Admin read error",err.message);return reply(res,502,{error:"Unable to load records"})}
 }
 if(!String(req.headers["content-type"]||"").startsWith("application/json"))return reply(res,415,{error:"JSON required"});
 const size=Number(req.headers["content-length"]||"0");if(size>250000)return reply(res,413,{error:"Request too large"});
 try{
 const b=typeof req.body==="object"?req.body:JSON.parse(String(req.body||"{}"));
 if(!b||typeof b.sha!=="string"||!Array.isArray(b.items))return reply(res,400,{error:"File version and items required"});
 const items=validate(b.items,kind),content=Buffer.from(JSON.stringify(items,null,2)+"\n").toString("base64");
 if(content.length>220000)return reply(res,413,{error:"Too many records for this editor"});
 const result=await gh(auth.token,"PUT",path,{message:"Publish "+kind+" via AL Recruiting admin",content,sha:b.sha,branch:"main"});
 if(!result.ok){if(result.status===409||result.status===422)return reply(res,409,{error:"Records changed in GitHub. Reload before retrying."});return reply(res,502,{error:"GitHub rejected update ("+result.status+"). Check OAuth permissions."})}
 return reply(res,200,{ok:true,sha:result.data.content&&result.data.content.sha});
 }catch(err){if(/Invalid|Incomplete|Each source|Expected|news|row|offers|public source/.test(err.message))return reply(res,422,{error:err.message});console.error("Admin write error",err.message);return reply(res,502,{error:"Unable to save records"})}
};
