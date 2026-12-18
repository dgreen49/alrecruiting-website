const {list,get,del,put}=require("@vercel/blob");
const {authorized,reply,sameOrigin}=require("../lib/shared");
const {safeHighlight,height,weight,fortyTime,fortyTiming,playerXAccount,publishPhoto}=require("../lib/media");
function safe(s,max){return typeof s==="string"?s.trim().slice(0,max):""}
function validUrl(s){try{const u=new URL(s);return u.protocol==="https:"&&!!u.hostname}catch{return false}}
module.exports=async(req,res)=>{
 if(req.query?.kind==="recruiting-101")return require("../lib/recruiting-101").admin(req,res);
 if(!["GET","POST"].includes(req.method))return reply(res,405,{error:"Method not allowed"});
 if(req.method==="POST"&&!sameOrigin(req))return reply(res,403,{error:"Invalid origin"});
 let auth;try{auth=await authorized(req)}catch(e){return reply(res,503,{error:"Unable to authenticate"})}
 if(!auth)return reply(res,401,{error:"Sign in as the AL Recruiting administrator"});
 if(!process.env.BLOB_READ_WRITE_TOKEN)return reply(res,503,{error:"Private submission storage is not connected"});
 const load=async pathname=>{const r=await get(pathname,{access:"private",useCache:false});if(!r||r.statusCode!==200)throw Error("Submission unavailable");return await new Response(r.stream).json()};
 try{
 if(req.method==="GET"){
 const approved=req.query.view==="approved";
 const prefix=approved?"submissions/approved/":"submissions/pending/";
 let cursor,items=[],pages=0;
 do{const response=await list({prefix,limit:100,cursor});for(const item of response.blobs){if(!/^submissions\/(?:pending|approved)\/[a-f0-9-]{36}\.json$/.test(item.pathname)||!item.pathname.startsWith(prefix))continue;try{items.push(await load(item.pathname))}catch(e){console.error("Unreadable pending item",e?.message)}}cursor=response.hasMore?response.cursor:undefined;pages++}while(cursor&&pages<5);
 items.sort((a,b)=>String(b.approvedAt||b.submittedAt).localeCompare(String(a.approvedAt||a.submittedAt)));
 return reply(res,200,{items,hasMore:!!cursor});
 }
 const b=req.body||{},id=safe(b.id,40),action=safe(b.action,20);
 if(!/^[a-f0-9-]{36}$/.test(id)||!["approve","reject","edit"].includes(action))return reply(res,400,{error:"Invalid review request"});
 const pathname="submissions/pending/"+id+".json",item=await load(pathname);
 if(item.id!==id)return reply(res,409,{error:"Invalid submission record"});
 if(action==="edit"){
  if(!String(req.headers["content-type"]||"").startsWith("application/json"))return reply(res,415,{error:"JSON body required"});
  if(Number(req.headers["content-length"]||0)>16000)return reply(res,413,{error:"Edit request is too large"});
  const fields=b.fields;
  if(!fields||typeof fields!=="object"||Array.isArray(fields))return reply(res,400,{error:"Edited prospect fields are required"});
  if(b.version!==String(item.editedAt||item.submittedAt||""))return reply(res,409,{error:"This submission has changed. Refresh the queue before editing again."});
  const name=safe(fields.name,100),school=safe(fields.school,120),year=Number(fields.year),position=safe(fields.position,10).toUpperCase();
  const offers=typeof fields.offers==="string"?fields.offers.split(/[\n,]/).map(x=>safe(x,120)).filter(Boolean):null;
  const commitment=safe(fields.commitment,120),source=playerXAccount(fields.source),notes=safe(fields.notes,900);
  const h=height(fields.height),w=weight(fields.weight),highlights=safeHighlight(fields.highlights);
  const dash=fortyTime(fields.fortyTime),timing=fortyTiming(fields.fortyTiming);
  if(Boolean(fields.fortyTime)!==Boolean(fields.fortyTiming)||fields.fortyTime&&!dash||fields.fortyTiming&&!timing)return reply(res,422,{error:"Enter both a valid 40-yard dash time and laser/hand timing method, or leave both blank."});
  if(!name||!school||!Number.isInteger(year)||year<2026||year>2045||!["QB","RB","WR","TE","OL","DL","LB","DB","ATH","K","P"].includes(position))return reply(res,422,{error:"Player name, school, graduation year or position is invalid."});
  if(!offers||offers.length>60||fields.offers.length>4000)return reply(res,422,{error:"Enter no more than 60 college offers."});
  if(!source)return reply(res,422,{error:"Enter the player’s X account URL (example: https://x.com/username), not a link to an individual post."});
  if(fields.height&&!h||fields.weight&&!w||fields.highlights&&!highlights)return reply(res,422,{error:"Check height (e.g. 6'2\"), weight (70–450 lbs) or the HTTPS highlights URL."});
  if(fields.name?.length>100||fields.school?.length>120||String(fields.commitment||"").length>120||String(fields.notes||"").length>900)return reply(res,422,{error:"One of the fields is too long."});
  // Preserve the existing submission's ID, original submission timestamp, photo, and copyright attestation.
  const updated={...item,name,school,year,position,offers:[...new Set(offers)],commitment,source,notes,height:h,weight:w,fortyTime:dash,fortyTiming:timing,highlights,editedAt:new Date().toISOString(),editedBy:auth.user.login};
  await put(pathname,JSON.stringify(updated),{access:"private",contentType:"application/json",addRandomSuffix:false,allowOverwrite:true});
  return reply(res,200,{ok:true,action:"edited",item:updated});
 }
 if(action==="reject"){if(item.photoExt&&["jpg","png","webp"].includes(item.photoExt))await del("submissions/photos/"+id+"."+item.photoExt).catch(()=>{});await del(pathname);return reply(res,200,{ok:true,action:"rejected"})}
 // Approval must only publish validated public fields; never publish submission notes.
 const name=safe(item.name,100),school=safe(item.school,120),position=safe(item.position,10).toUpperCase(),year=Number(item.year),source=playerXAccount(item.source);
 if(!name||!school||!Number.isInteger(year)||!playerXAccount(source)||!["QB","RB","WR","TE","OL","DL","LB","DB","ATH","K","P"].includes(position))return reply(res,422,{error:"This submission needs correction before it can be approved"});
 // Only approve when matched against a fresh version of the GitHub data to prevent overwriting editors.
 const path="data/prospects.json",headers={Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",Authorization:"Bearer "+auth.token,"User-Agent":"ALRecruitingAdmin"};
 const fetchResult=await fetch("https://api.github.com/repos/dgreen49/alrecruiting-website/contents/"+path,{headers,signal:AbortSignal.timeout(9000)});
 if(!fetchResult.ok)return reply(res,502,{error:"Unable to read GitHub prospects"});
 const file=await fetchResult.json(),players=JSON.parse(Buffer.from(file.content,"base64").toString("utf8"));
 if(!Array.isArray(players))return reply(res,502,{error:"GitHub data isn't valid"});
 if(players.some(x=>safe(x.name,100).toLowerCase()===name.toLowerCase()&&safe(x.school,120).toLowerCase()===school.toLowerCase()&&Number(x.year)===year)){
 return reply(res,409,{error:"This player is already published. Update the existing player manually, then reject this duplicate submission."});
 }
 let photo="";
 if(item.photoExt){
  if(!item.photoRights||!["jpg","png","webp"].includes(item.photoExt))return reply(res,422,{error:"Photo publication rights have not been confirmed"});
  const image=await get("submissions/photos/"+id+"."+item.photoExt,{access:"private",useCache:false});
  if(!image||image.statusCode!==200)return reply(res,422,{error:"Submitted photo is missing"});
  const bytes=Buffer.from(await new Response(image.stream).arrayBuffer());
  if(bytes.length>1200000)return reply(res,422,{error:"Submitted photo exceeds maximum size"});
  photo=await publishPhoto(auth.token,bytes,item.photoExt);
 }
 const entry={name,school,year,position,offers:Array.isArray(item.offers)?[...new Set(item.offers.map(x=>safe(x,120)).filter(Boolean))].slice(0,60):[],commitment:safe(item.commitment,120),source,height:height(item.height),weight:weight(item.weight),fortyTime:fortyTime(item.fortyTime),fortyTiming:fortyTiming(item.fortyTiming),highlights:safeHighlight(item.highlights),photo};
 const updated=Buffer.from(JSON.stringify([...players,entry],null,2)+"\n").toString("base64");
 const write=await fetch("https://api.github.com/repos/dgreen49/alrecruiting-website/contents/"+path,{method:"PUT",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({message:"Approve public prospect submission: "+name,content:updated,sha:file.sha,branch:"main"}),signal:AbortSignal.timeout(12000)});
 if(!write.ok)return reply(res,write.status===409?409:502,{error:"GitHub publication failed; submission remains in the queue."});
 // Preserve the complete original submission and its private comments for the administrator.
 // Never publish free-text notes to the public profile without separate editorial review.
 try{
  const archive={...item,approvedAt:new Date().toISOString(),approvedBy:auth.user.login,publishedProfile:{name,school,year},status:"approved"};
  await put("submissions/approved/"+id+".json",JSON.stringify(archive),{access:"private",contentType:"application/json",addRandomSuffix:false,allowOverwrite:true});
 }catch(e){console.error("Approved submission archive error",e?.message);return reply(res,200,{ok:true,action:"approved",warning:"Player published, but comments could not be archived. The pending submission was kept. Contact the administrator before rejecting or deleting it."})}
 try{if(item.photoExt)await del("submissions/photos/"+id+"."+item.photoExt).catch(()=>{});await del(pathname)}catch(e){console.error("Approved but cleanup failed",e?.message);return reply(res,200,{ok:true,action:"approved",warning:"Published and archived, but pending item cleanup needs attention."})}
 return reply(res,200,{ok:true,action:"approved"});
 }catch(e){console.error("Submission review error",e?.message);return reply(res,503,{error:"Unable to complete the review request"})}
};
