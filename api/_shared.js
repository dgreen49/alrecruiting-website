const crypto=require("node:crypto");
const REPO="dgreen49/alrecruiting-website",ORIGIN="https://alrecruiting.com";
const HEADER={Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"ALRecruitingAdmin"};
const adminId=Number(process.env.GITHUB_ADMIN_ID||"0");
const cookie=(req,name)=>{const match=(req.headers.cookie||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="));return match?match.slice(name.length+1):""};
const reply=(res,status,obj)=>{res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");return res.status(status).json(obj)};
const configured=()=>!!(process.env.GITHUB_OAUTH_CLIENT_ID&&process.env.GITHUB_OAUTH_CLIENT_SECRET&&/^[0-9a-f]{64}$/i.test(process.env.SESSION_SECRET||"")&&adminId);
const secret=()=>{if(!/^[0-9a-f]{64}$/i.test(process.env.SESSION_SECRET||""))throw Error("Missing encryption key");return Buffer.from(process.env.SESSION_SECRET,"hex")};
function seal(value){const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv("aes-256-gcm",secret(),iv);const data=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),data]).toString("base64url")}
function unseal(value){try{const buf=Buffer.from(value,"base64url");if(buf.length<30||buf.length>10000)return null;const dec=crypto.createDecipheriv("aes-256-gcm",secret(),buf.subarray(0,12));dec.setAuthTag(buf.subarray(12,28));return JSON.parse(Buffer.concat([dec.update(buf.subarray(28)),dec.final()]).toString("utf8"))}catch{return null}}
async function githubUser(token){const r=await fetch("https://api.github.com/user",{headers:{...HEADER,Authorization:"Bearer "+token},signal:AbortSignal.timeout(8000)});return r.ok?await r.json():null}
async function authorized(req){if(!configured())return null;const s=unseal(cookie(req,"ar_session"));if(!s||typeof s.t!=="string"||Date.now()>s.exp||Number(s.id)!==adminId)return null;const user=await githubUser(s.t);return user&&Number(user.id)===adminId?{token:s.t,user:{id:user.id,login:user.login}}:null}
const sameOrigin=req=>req.headers.origin===ORIGIN;
module.exports={crypto,REPO,ORIGIN,HEADER,adminId,cookie,reply,configured,seal,authorized,sameOrigin,githubUser};
