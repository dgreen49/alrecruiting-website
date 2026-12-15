const {randomUUID}=require("node:crypto");
const {REPO,HEADER}=require("./shared");
const MAX=1200000;
function unpack(data){if(typeof data!=="string"||data.length>1700000)throw Error("Photo must be a JPEG, PNG or WebP under 1.2 MB");
 const match=/^data:(image\/jpeg|image\/png|image\/webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);if(!match)throw Error("Choose a JPEG, PNG or WebP image");
 const bytes=Buffer.from(match[2],"base64");if(bytes.length<100||bytes.length>MAX)throw Error("Photo size must be under 1.2 MB");
 const mime=match[1],signature=mime==="image/jpeg"?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:mime==="image/png"?bytes.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")):bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP";
 if(!signature)throw Error("The uploaded file does not match its image format");
 return {bytes,mime,ext:mime==="image/jpeg"?"jpg":mime==="image/png"?"png":"webp"};
}
function publicUrl(path){return "https://raw.githubusercontent.com/"+REPO+"/main/"+path}
function safePhoto(url){if(typeof url!=="string"||url.length>400)return "";try{const u=new URL(url);return u.protocol==="https:"&&u.hostname==="raw.githubusercontent.com"&&u.pathname.startsWith("/"+REPO+"/main/media/players/")&&/^\/[^?#]+\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(u.pathname) ?u.href:""}catch{return ""}}
function safeHighlight(url){if(!url)return "";try{const u=new URL(url);return u.protocol==="https:"&&!u.username&&!u.password&&url.length<=600?u.href:""}catch{return ""}}
function height(value){if(value==null||value==="")return "";const t=String(value).trim();return /^(?:[4-7]'(?:[0-9]|1[01])"|(?:[4-7])\s*ft\s*(?:[0-9]|1[01])\s*in)$/i.test(t)?t:""}
function weight(value){if(value==null||value==="")return "";const n=Number(value);return Number.isInteger(n)&&n>=70&&n<=450?n:""}
function playerXAccount(value){
 if(typeof value!=="string"||!value.trim()||value.length>600)return "";
 const raw=value.trim();
 let username=raw.replace(/^@/,"");
 if(/^https?:\/\//i.test(raw)){
  try{
   const u=new URL(raw);
   if(u.protocol!=="https:"||u.username||u.password||!["x.com","www.x.com","twitter.com","www.twitter.com"].includes(u.hostname.toLowerCase()))return "";
   const parts=u.pathname.split("/").filter(Boolean);
   if(parts.length!==1||u.search||u.hash)return "";
   username=parts[0];
  }catch{return ""}
 }
 if(!/^[A-Za-z0-9_]{1,15}$/.test(username))return "";
 const reserved=new Set(["home","search","explore","intent","i","settings","messages","notifications","compose","share","login","signup"]);
 if(reserved.has(username.toLowerCase()))return "";
 return "https://x.com/"+username;
}
function fortyTime(value){if(value==null||value==="")return "";const text=String(value).trim();if(!/^[3-9]\.\d{1,2}$/.test(text))return "";const n=Number(text);return n>=3&&n<10?n.toFixed(2):""}
function fortyTiming(value){return value==="laser"||value==="hand"?value:""}
async function publishPhoto(token,bytes,ext){const id=randomUUID(),path="media/players/"+id+"."+ext;
 const resp=await fetch("https://api.github.com/repos/"+REPO+"/contents/"+path,{method:"PUT",headers:{...HEADER,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({message:"Add licensed player photo",content:bytes.toString("base64"),branch:"main"}),signal:AbortSignal.timeout(18000)});
 if(!resp.ok)throw Error("Unable to publish player photo ("+resp.status+")");
 return publicUrl(path);
}
module.exports={unpack,safePhoto,safeHighlight,height,weight,fortyTime,fortyTiming,playerXAccount,publishPhoto,MAX};
