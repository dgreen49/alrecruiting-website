const {list,get,put,del}=require("@vercel/blob");
const {authorized,reply,sameOrigin,HEADER,REPO}=require("../lib/shared");
const {validate,headline,playerSlug}=require("../lib/news");
const {publishPhoto}=require("../lib/media");
const idPattern=/^[a-f0-9-]{36}$/;
async function read(path){const r=await get(path,{access:"private",useCache:false});if(!r||r.statusCode!==200)throw Error("Pending news unavailable");return await new Response(r.stream).json()}
async function gh(token,path,method,body){const r=await fetch("https://api.github.com/repos/"+REPO+"/contents/"+path,{method,headers:{...HEADER,Authorization:"Bearer "+token,...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(18000)});const data=await r.json().catch(()=>({}));return {ok:r.ok,status:r.status,data}}
module.exports=async(req,res)=>{
 if(!["GET","POST"].includes(req.method))return reply(res,405,{error:"Method not allowed"});
 if(req.method==="POST"&&!sameOrigin(req))return reply(res,403,{error:"Invalid origin"});
 let auth;try{auth=await authorized(req)}catch{return reply(res,503,{error:"Authentication unavailable"})}
 if(!auth)return reply(res,401,{error:"Administrator sign-in required"});
 if(!process.env.BLOB_READ_WRITE_TOKEN)return reply(res,503,{error:"Private storage unavailable"});
 try{
 if(req.method==="GET"){
  let cursor,items=[],pages=0;
  do{const result=await list({prefix:"news/pending/",limit:100,cursor});for(const b of result.blobs){if(!/^news\/pending\/[a-f0-9-]{36}\.json$/.test(b.pathname))continue;try{items.push(await read(b.pathname))}catch(e){console.error("Unreadable news record",e.message)}}cursor=result.hasMore?result.cursor:undefined;pages++}while(cursor&&pages<5);
  items.sort((a,b)=>String(b.submittedAt).localeCompare(String(a.submittedAt)));
  return reply(res,200,{items,hasMore:!!cursor});
 }
 const b=req.body||{},id=typeof b.id==="string"?b.id:"",action=b.action;
 if(!idPattern.test(id)||!["edit","approve","reject"].includes(action))return reply(res,400,{error:"Invalid request"});
 const path="news/pending/"+id+".json",old=await read(path);
 if(old.id!==id)return reply(res,409,{error:"Invalid news record"});
 if(action==="edit"){
  if(String(b.version||"")!==String(old.editedAt||old.submittedAt||""))return reply(res,409,{error:"This news tip was updated. Refresh before editing."});
  let fields;try{fields=validate({...b.fields,playerId:b.fields?.playerId||""})}catch(e){return reply(res,422,{error:e.message})}
  const edited={...old,...fields,editedAt:new Date().toISOString(),editedBy:auth.user.login};
  await put(path,JSON.stringify(edited),{access:"private",contentType:"application/json",addRandomSuffix:false,allowOverwrite:true});
  return reply(res,200,{ok:true,action:"edited",item:edited});
 }
 const photoPaths=Array.isArray(old.photos)?old.photos.filter(x=>Number.isInteger(x.index)&&x.index>=0&&x.index<3&&["jpg","png","webp"].includes(x.ext)).map(x=>"news/photos/"+id+"-"+x.index+"."+x.ext):[];
 if(action==="reject"){
  let warning="";
 if(b.updatePlayer===true&&edited.playerId&&["offer","commitment","decommitment"].includes(edited.type)){
  try{
   const currentPlayers=await gh(auth.token,"data/prospects.json","GET");if(!currentPlayers.ok)throw Error("Unable to load prospects");
   const list=JSON.parse(Buffer.from(currentPlayers.data.content,"base64").toString("utf8"));
   const ix=Array.isArray(list)?list.findIndex(p=>playerSlug(p)===edited.playerId):-1;if(ix<0)throw Error("Player not found");
   const player=list[ix];
   if(edited.type==="offer"){const offers=Array.isArray(player.offers)?player.offers.slice():[];if(!offers.some(x=>String(x).toLowerCase()===edited.college.toLowerCase()))offers.push(edited.college);player.offers=offers}
   if(edited.type==="commitment")player.commitment=edited.college;
   if(edited.type==="decommitment")player.commitment="";
   const data=Buffer.from(JSON.stringify(list,null,2)+"\n").toString("base64");
   const update=await gh(auth.token,"data/prospects.json","PUT",{message:"Apply approved "+edited.type+" news to "+player.name,content:data,sha:currentPlayers.data.sha,branch:"main"});
   if(!update.ok)throw Error("GitHub prospect update failed ("+update.status+")");
  }catch(e){warning="News published, but the linked prospect was not updated automatically: "+e.message+". Please update the player in the prospect editor."}
 }
 for(const p of photoPaths)await del(p).catch(()=>{});
  await del(path);return reply(res,200,{ok:true,action:"rejected"});
 }
 let edited;try{edited=validate(old)}catch(e){return reply(res,422,{error:e.message})}
 if(photoPaths.length&&!old.photoRights)return reply(res,422,{error:"Photo rights confirmation missing"});
 let player=null;
 if(edited.playerId){
  const r=await fetch("https://raw.githubusercontent.com/"+REPO+"/main/data/prospects.json",{signal:AbortSignal.timeout(9000)});
  if(!r.ok)return reply(res,502,{error:"Unable to verify linked player"});
  const players=await r.json();player=Array.isArray(players)?players.find(x=>playerSlug(x)===edited.playerId):null;
  if(!player)return reply(res,422,{error:"Linked player no longer exists. Edit the news tip to choose a different player."});
  edited.playerName=player.name;edited.school=player.school;edited.year=Number(player.year);
 }
 const current=await gh(auth.token,"data/news.json","GET");if(!current.ok)return reply(res,502,{error:"Unable to load published news"});
 const entries=JSON.parse(Buffer.from(current.data.content,"base64").toString("utf8"));
 if(!Array.isArray(entries))return reply(res,502,{error:"Invalid public news data"});
 if(entries.some(x=>x.id===id))return reply(res,409,{error:"This news tip has already been published; reject the duplicate pending entry."});
 const images=[];
 for(let i=0;i<photoPaths.length;i++){
  const img=await get(photoPaths[i],{access:"private",useCache:false});
  if(!img||img.statusCode!==200)return reply(res,422,{error:"A submitted image is missing"});
  const bytes=Buffer.from(await new Response(img.stream).arrayBuffer());
  if(bytes.length>1200000)return reply(res,422,{error:"An image is too large"});
  const ext=old.photos.find(x=>photoPaths[i].endsWith("-"+x.index+"."+x.ext))?.ext||"jpg";
  images.push(await publishPhoto(auth.token,bytes,ext));
 }
 const published={id,...edited,title:headline(edited),summary:edited.summary.slice(0,650),images,url:edited.source||"",publishedAt:new Date().toISOString()};
 const updated=Buffer.from(JSON.stringify([...entries,published],null,2)+"\n").toString("base64");
 const save=await gh(auth.token,"data/news.json","PUT",{message:"Approve recruiting news: "+published.title,content:updated,sha:current.data.sha,branch:"main"});
 if(!save.ok)return reply(res,save.status===409?409:502,{error:"News publishing failed. Submission remains pending."});
 for(const p of photoPaths)await del(p).catch(()=>{});
 await del(path).catch(()=>{});
 return reply(res,200,{ok:true,action:"approved",id,warning});
 }catch(e){console.error("News moderation error",e.message);return reply(res,503,{error:"Unable to complete news review"})}
};
