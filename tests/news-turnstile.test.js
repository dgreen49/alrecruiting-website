const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");

test("news widget loads independently of player data and only enables submission after verification",async()=>{
 const html=fs.readFileSync(path.join(__dirname,"../news-submit.html"),"utf8");
 assert.match(html,/id="newsTurnstileSlot"/);
 assert.doesNotMatch(html,/id="turnstile"/);
 const inline=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
 const elements=new Map();
 const get=id=>{
  if(!elements.has(id))elements.set(id,{disabled:id==="submitButton",value:"",textContent:"",addEventListener(){},append(){},querySelector(){return {disabled:false}}});
  return elements.get(id);
 };
 let rendered,scriptLoads=0,reset=0,resolvePlayers;
 const window={turnstile:{id:"turnstile"}};
 const document={
  getElementById:get,createElement:()=>({}),
  head:{append(script){
   assert.match(script.src,/challenges\.cloudflare\.com\/turnstile/);
   scriptLoads++;
   window.turnstile={render(selector,options){rendered={selector,options};return "widget1"},reset(){reset++}};
   script.onload();
  }}
 };
 const fetch=async url=>{
  if(url==="/api/submission-challenge")return {ok:true,json:async()=>({available:true,challenge:"fixture-challenge",turnstileSiteKey:"fixture-site-key"})};
  if(url==="/api/public-data?kind=prospects")return new Promise(resolve=>{resolvePlayers=resolve});
  throw Error("Unexpected fetch "+url);
 };
 const ctx=vm.createContext({window,document,fetch,console});
 const initialized=vm.runInContext(inline,ctx);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(scriptLoads,1);
 assert.equal(rendered.selector,"#newsTurnstileSlot");
 assert.equal(rendered.options.action,"news");
 assert.equal(get("submitButton").disabled,true);
 rendered.options.callback("fixture-token");
 assert.equal(get("submitButton").disabled,false);
 assert.match(get("status").textContent,/complete/);
 rendered.options["expired-callback"]();
 assert.equal(get("submitButton").disabled,true);
 rendered.options.callback("fixture-token-2");
 vm.runInContext("resetGuard()",ctx);
 assert.equal(get("submitButton").disabled,true);
 assert.equal(reset,1);
 rendered.options["error-callback"]();
 assert.equal(get("submitButton").disabled,true);
 resolvePlayers({ok:true,json:async()=>({items:[{name:"Test Recruit",school:"Test High School",year:2029}]})});
 await initialized;
 assert.equal(vm.runInContext("players.length",ctx),1);
 assert.equal(get("submitButton").disabled,true);
});
