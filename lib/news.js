const TYPES={visit:"College Visit",offer:"New Offer",commitment:"Commitment",decommitment:"Decommitment",camp:"Camp / Event",other:"Other News"};
const trim=(v,max)=>typeof v==="string"?v.trim().slice(0,max):"";
function validDate(v){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const date=new Date(v+"T00:00:00Z");return !Number.isNaN(date.valueOf())&&date.toISOString().slice(0,10)===v&&v>="2000-01-01"&&v<=new Date(Date.now()+366*86400000).toISOString().slice(0,10)}
function url(v){if(!v)return "";try{const u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password&&v.length<=600?u.href:""}catch{return ""}}
const slug=s=>String(s??"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
const playerSlug=p=>[slug(p.name),slug(p.school),String(p.year||"")].join("-");
function validate(input){
 if(!input||typeof input!=="object"||Array.isArray(input))throw Error("Invalid news");
 const type=trim(input.type,20),date=trim(input.date,10),playerName=trim(input.playerName,100),school=trim(input.school,120),college=trim(input.college,120),summary=trim(input.summary,1000),title=trim(input.title,180),source=url(input.source),playerId=trim(input.playerId,220),year=input.year?Number(input.year):null;
 if(!TYPES[type])throw Error("Choose a news category");
 if(!validDate(date))throw Error("Enter a valid event date (required for visits, commitments, and all other updates)");
 if(!playerName)throw Error("Enter the player's name");
 if(!summary||summary.length<10)throw Error("Add at least 10 characters describing the recruiting news");
 if(!college&&type!=="other")throw Error("Enter the college, camp, or organization");
 if(input.source&&!source)throw Error("Supporting links must use HTTPS");
 if(year&&(!Number.isInteger(year)||year<2020||year>2050))throw Error("Invalid graduation year");
 if(playerId&&!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(playerId))throw Error("Invalid linked player");
 if(input.playerId&&input.playerId.length>220)throw Error("Invalid linked player");
 if(!playerId&&!school)throw Error("Enter the player's school when no existing profile is selected");
 if(input.title&&input.title.length>180)throw Error("Headline is too long");
 if(input.summary&&input.summary.length>1000)throw Error("Description is too long");
 return {type,date,playerName,school,college,summary,title,source,playerId,year};
}
const headline=p=>p.title||p.playerName+" — "+(TYPES[p.type]||"Recruiting News")+(p.college?" ("+p.college+")":"");
module.exports={TYPES,trim,validDate,url,slug,playerSlug,validate,headline};
