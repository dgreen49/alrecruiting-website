const {test,beforeEach,after}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const Module=require('node:module');
// Isolated fixtures: no real network, credentials, public content or storage.
Object.assign(process.env,{SESSION_SECRET:'a'.repeat(64),GITHUB_OAUTH_CLIENT_ID:'fake-client',GITHUB_OAUTH_CLIENT_SECRET:'fake-secret',GITHUB_ADMIN_ID:'123',BLOB_READ_WRITE_TOKEN:'fake-blob'});
const blobs=new Map(),writes=[];
let published,turnstile,failProspectPut,fetchCalls;
const blobMock={
 async put(path,body,opts){assert.equal(opts.access,'private','all test submissions must remain private');if(blobs.has(path)&&opts.allowOverwrite===false)throw Error('already exists');blobs.set(path,Buffer.from(body));return {pathname:path};},
 async get(path,opts){assert.equal(opts.access,'private');return blobs.has(path)?{statusCode:200,stream:new Response(blobs.get(path)).body}:null;},
 async del(path){blobs.delete(path)},
 async list({prefix}){return {blobs:[...blobs.keys()].filter(p=>p.startsWith(prefix)).map(pathname=>({pathname})),hasMore:false}}
};
const originalLoad=Module._load;Module._load=function(id,...args){return id==='@vercel/blob'?blobMock:originalLoad.call(this,id,...args)};
const shared=require('../lib/shared');
const handlers={publicData:require('../api/public-data'),challenge:require('../api/submission-challenge'),prospect:require('../api/submit-prospect'),news:require('../lib/news-handlers/submit-news'),manage:require('../api/manage'),reviewProspect:require('../api/review-submissions'),reviewNews:require('../lib/news-handlers/review-news'),pendingPhoto:require('../api/pending-photo'),newsPhoto:require('../lib/news-handlers/news-photo'),adminPhoto:require('../api/admin-photo'),callback:require('../api/callback'),session:require('../api/session')};
Module._load=originalLoad;
const originalFetch=global.fetch;
const testPlayer={name:'Test Player',school:'Fixture High School',year:2028,position:'WR',offers:['Original College'],commitment:'',source:'https://x.com/TestPlayer'};
const originalNews={type:'offer',date:new Date().toISOString().slice(0,10),playerName:testPlayer.name,school:testPlayer.school,college:'Fixture College',year:2028,playerId:'test-player-fixture-high-school-2028',summary:'Synthetic update for isolated tests only.',source:'https://example.com/fixture'};
const fakeToken='fake-token';
function cookie(id=123){return 'ar_session='+shared.seal({id,t:fakeToken,exp:Date.now()+60000})}
function response(data,status=200){return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}})}
function fromFile(path){return response({content:Buffer.from(JSON.stringify(published[path])).toString('base64'),sha:'fixture-sha'})}
function installFetch(){global.fetch=async(url,opts={})=>{url=String(url);fetchCalls.push({url,method:opts.method||'GET'});
 if(url==='https://api.github.com/user')return response({id:123,login:'fixture-admin'});
 if(url==='https://challenges.cloudflare.com/turnstile/v0/siteverify')return response(turnstile);
 if(url==='https://raw.githubusercontent.com/dgreen49/alrecruiting-website/main/data/prospects.json')return response(published['data/prospects.json']);
 const match=/^https:\/\/api\.github\.com\/repos\/dgreen49\/alrecruiting-website\/contents\/(data\/(?:news|prospects)\.json)$/.exec(url);
 if(match){const path=match[1];if(opts.method==='PUT'){if(path==='data/prospects.json'&&failProspectPut)return response({message:'conflict'},409);published[path]=JSON.parse(Buffer.from(JSON.parse(opts.body).content,'base64'));writes.push(path);return response({content:{sha:'new-fixture-sha'}})}return fromFile(path)}
 throw Error('Unexpected network request: '+url);};}
function challenge(age=5000){const payload=(Date.now()-age)+'.'+crypto.randomBytes(16).toString('hex');return payload+'.'+crypto.createHmac('sha256',process.env.SESSION_SECRET).update(payload).digest('hex')}
async function call(name,{method='GET',body={},query={},auth=false,origin='https://alrecruiting.com',extra={}}={}){const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(c){this.code=c;return this},json(v){this.body=v;return this},send(v){this.body=v;return this},redirect(c,url){this.code=c;this.url=url;return this}};await handlers[name]({method,body,query,headers:{origin,'content-type':'application/json',...(auth?{cookie:cookie()}:{}),...extra},socket:{remoteAddress:'192.0.2.10'}},res);return res}
function prospectBody(overrides={}){return {name:'Synthetic Prospect',school:'Fixture Academy',year:2028,position:'WR',source:'fixtureplayer',offers:'Fixture College',confirmPublic:true,challenge:challenge(),...overrides}}
function newsBody(overrides={}){return {...originalNews,confirmPublic:true,challenge:challenge(),...overrides}}
function pending(prefix){return [...blobs.keys()].filter(p=>p.startsWith(prefix)&&p.endsWith('.json')).map(p=>JSON.parse(blobs.get(p)))}
function setTurnstile(){process.env.TURNSTILE_SITE_KEY='fake-sitekey';process.env.TURNSTILE_SECRET_KEY='fake-secretkey'}
beforeEach(()=>{blobs.clear();writes.length=0;fetchCalls=[];published={'data/prospects.json':[structuredClone(testPlayer)],'data/news.json':[]};turnstile={success:true,hostname:'alrecruiting.com',action:'prospect'};failProspectPut=false;delete process.env.TURNSTILE_SITE_KEY;delete process.env.TURNSTILE_SECRET_KEY;installFetch()});
after(()=>{global.fetch=originalFetch});
test('unauthenticated admin, queues, and photos reject access',async()=>{for(const [name,query] of [['manage',{kind:'prospects'}],['reviewProspect',{}],['reviewNews',{}],['pendingPhoto',{id:'00000000-0000-0000-0000-000000000000',ext:'jpg'}],['newsPhoto',{id:'00000000-0000-0000-0000-000000000000',index:0,ext:'jpg'}]])assert.equal((await call(name,{query})).code,401,name);assert.equal((await call('adminPhoto',{method:'POST'})).code,401);assert.equal(writes.length,0);assert.equal(blobs.size,0)});
test('cross-origin admin and public writes are rejected',async()=>{for(const name of ['prospect','news','reviewProspect','reviewNews','adminPhoto','manage'])assert.equal((await call(name,{method:name==='manage'?'PUT':'POST',origin:'https://example.com',auth:true,query:{kind:'prospects'}})).code,403,name);assert.equal(writes.length,0);assert.equal(blobs.size,0)});
test('OAuth callback rejects malformed Unicode state before contacting GitHub',async()=>{const result=await call('callback',{query:{state:'é'.repeat(32),code:'fixture'},extra:{cookie:'ar_oauth_state='+'a'.repeat(32)+'; ar_oauth_pkce=fixture'}});assert.equal(result.code,302);assert.match(result.url,/invalid-login-state/);assert.equal(fetchCalls.length,0)});
test('session checks reject forged cookies, accept owner session',async()=>{assert.equal((await call('session',{extra:{cookie:'ar_session=forged'}})).body.authenticated,false);assert.equal((await call('session',{auth:true})).body.authenticated,true)});
test('both submission forms reject unsigned, early and expired challenges',async()=>{for(const [name,make] of [['prospect',prospectBody],['news',newsBody]])for(const c of ['invalid',challenge(0),challenge(1800001)])assert.equal((await call(name,{method:'POST',body:make({challenge:c})})).code,422,name);assert.equal(blobs.size,0)});
test('both forms and challenge endpoint fail closed for either missing Turnstile key',async()=>{for(const only of ['TURNSTILE_SITE_KEY','TURNSTILE_SECRET_KEY']){delete process.env.TURNSTILE_SITE_KEY;delete process.env.TURNSTILE_SECRET_KEY;process.env[only]='incomplete';assert.equal((await call('challenge')).code,503);assert.equal((await call('prospect',{method:'POST',body:prospectBody()})).code,503);assert.equal((await call('news',{method:'POST',body:newsBody()})).code,503)}assert.equal(blobs.size,0)});
test('both forms reject missing token and incorrect hostname, action or unsuccessful validation',async()=>{setTurnstile();for(const [name,make] of [['prospect',prospectBody],['news',newsBody]]){assert.equal((await call(name,{method:'POST',body:make()})).code,422);for(const t of [{success:false,hostname:'alrecruiting.com',action:name},{success:true,hostname:'example.com',action:name},{success:true,hostname:'alrecruiting.com',action:'other'}]){turnstile=t;assert.equal((await call(name,{method:'POST',body:make({turnstileToken:'fixture'})})).code,422)}}assert.equal(blobs.size,0)});
test('verified submissions remain private, with no public writes',async()=>{setTurnstile();assert.equal((await call('prospect',{method:'POST',body:prospectBody({turnstileToken:'fixture'})})).code,201);turnstile.action='news';assert.equal((await call('news',{method:'POST',body:newsBody({turnstileToken:'fixture'})})).code,201);assert.equal(pending('submissions/pending/').length,1);assert.equal(pending('news/pending/').length,1);assert.deepEqual(writes,[])});
test('rate limit blocks the fourth submission in each intake',async()=>{for(const [name,make] of [['prospect',prospectBody],['news',newsBody]]){for(let i=0;i<3;i++)assert.equal((await call(name,{method:'POST',body:make()})).code,201);assert.equal((await call(name,{method:'POST',body:make()})).code,429)}assert.equal(writes.length,0)});
test('prospect queue supports edit, stale-edit conflict, and approval without publishing notes',async()=>{assert.equal((await call('prospect',{method:'POST',body:prospectBody({notes:'Private fixture notes'})})).code,201);const [p]=pending('submissions/pending/');const fields={...p,name:'Corrected Fixture',offers:'Fixture College'};let r=await call('reviewProspect',{method:'POST',auth:true,body:{id:p.id,action:'edit',version:p.submittedAt,fields}});assert.equal(r.code,200);assert.equal(pending('submissions/pending/')[0].name,'Corrected Fixture');assert.equal((await call('reviewProspect',{method:'POST',auth:true,body:{id:p.id,action:'edit',version:p.submittedAt,fields}})).code,409);r=await call('reviewProspect',{method:'POST',auth:true,body:{id:p.id,action:'approve'}});assert.equal(r.code,200);assert.equal(published['data/prospects.json'][1].name,'Corrected Fixture');assert.ok(!('notes' in published['data/prospects.json'][1]));assert.equal(pending('submissions/pending/').length,0);assert.equal(pending('submissions/approved/')[0].notes,'Private fixture notes')});
test('news queue edit and reject never publishes or updates the player',async()=>{await call('news',{method:'POST',body:newsBody()});const [p]=pending('news/pending/');const r=await call('reviewNews',{method:'POST',auth:true,body:{id:p.id,action:'edit',version:p.submittedAt,fields:{...p,title:'Corrected fixture headline'}}});assert.equal(r.code,200);assert.equal(pending('news/pending/')[0].title,'Corrected fixture headline');assert.equal((await call('reviewNews',{method:'POST',auth:true,body:{id:p.id,action:'reject',updatePlayer:true}})).code,200);assert.equal(pending('news/pending/').length,0);assert.deepEqual(writes,[])});
test('news approval without player update publishes and returns success',async()=>{await call('news',{method:'POST',body:newsBody()});const [p]=pending('news/pending/');const r=await call('reviewNews',{method:'POST',auth:true,body:{id:p.id,action:'approve',updatePlayer:false}});assert.equal(r.code,200);assert.equal(r.body.warning,'');assert.equal(published['data/news.json'].length,1);assert.deepEqual(writes,['data/news.json']);assert.equal(pending('news/pending/').length,0)});
test('news approval with player update applies offer after article publishes',async()=>{await call('news',{method:'POST',body:newsBody()});const [p]=pending('news/pending/');const r=await call('reviewNews',{method:'POST',auth:true,body:{id:p.id,action:'approve',updatePlayer:true}});assert.equal(r.code,200);assert.equal(r.body.warning,'');assert.deepEqual(published['data/prospects.json'][0].offers,['Original College','Fixture College']);assert.deepEqual(writes,['data/news.json','data/prospects.json']);assert.equal(pending('news/pending/').length,0)});
test('news approval reports partial success honestly when linked player write fails',async()=>{await call('news',{method:'POST',body:newsBody()});const [p]=pending('news/pending/');failProspectPut=true;const r=await call('reviewNews',{method:'POST',auth:true,body:{id:p.id,action:'approve',updatePlayer:true}});assert.equal(r.code,200);assert.match(r.body.warning,/News published, but/);assert.equal(published['data/news.json'].length,1);assert.equal(pending('news/pending/').length,0)});

test('deployed public-data router dispatches news submission and protected news review',async()=>{const r=await call('publicData',{method:'POST',query:{kind:'submit-news'},body:newsBody()});assert.equal(r.code,201);assert.equal(pending('news/pending/').length,1);assert.equal((await call('publicData',{query:{kind:'review-news'}})).code,401);assert.equal((await call('publicData',{query:{kind:'news-photo',id:'00000000-0000-0000-0000-000000000000',index:0,ext:'jpg'}})).code,401);const list=await call('publicData',{query:{kind:'review-news'},auth:true});assert.equal(list.code,200);assert.equal(list.body.items.length,1)});
test('news clients reference deployed router and API directory stays within 12 functions',()=>{const fs=require('node:fs'),path=require('node:path'),root=path.join(__dirname,'..');assert.equal(fs.readdirSync(path.join(root,'api')).filter(n=>n.endsWith('.js')).length,12);for(const page of ['news-submit.html','news-review.html']){const html=fs.readFileSync(path.join(root,page),'utf8');assert.ok(!html.includes('/api/news?action='),page);assert.match(html,/\/api\/public-data\?kind=/);}});

test('admin saves preserve recruiting citations, complete articles and approved editorial images',async()=>{
 const offerSources=[{label:'Recruiting offer database',url:'https://example.com/offers'}];
 const p={...testPlayer,offerSources};
 let res=await call('manage',{method:'PUT',auth:true,query:{kind:'prospects'},body:{sha:'fixture-sha',items:[p]}});
 assert.equal(res.code,200);
 assert.deepEqual(published['data/prospects.json'][0].offerSources,offerSources);
 const image='https://raw.githubusercontent.com/dgreen49/alrecruiting-website/main/media/news/fixture.png';
 const logo='https://upload.wikimedia.org/wikipedia/commons/a/b/fixture.png';
 const article={...originalNews,id:'11111111-1111-4111-8111-111111111111',title:'Fixture feature',type:'other',url:originalNews.source,body:['First paragraph.','Second paragraph.'],sources:offerSources,images:[image,logo,'javascript:alert(1)'],photoCredit:'Source credit'};
 res=await call('manage',{method:'PUT',auth:true,query:{kind:'news'},body:{sha:'fixture-sha',items:[article]}});
 assert.equal(res.code,200);
 const saved=published['data/news.json'][0];
 assert.deepEqual(saved.body,article.body);
 assert.deepEqual(saved.sources,offerSources);
 assert.deepEqual(saved.images,[image,logo]);
 assert.equal(saved.photoCredit,article.photoCredit);
});

test('public player profile renders safe offer citation links without changing the X account',async()=>{
 const handler=require('../api/player');
 published['data/prospects.json'][0].offerSources=[{label:'Recruiting database',url:'https://example.com/offers'},{label:'unsafe source',url:'javascript:alert(1)'}];
 const res={code:200,setHeader(){},status(c){this.code=c;return this},send(html){this.html=html;return this}};
 await handler({method:'GET',query:{slug:'test-player-fixture-high-school-2028'}},res);
 assert.equal(res.code,200);
 assert.match(res.html,/Recruiting sources/);
 assert.match(res.html,/href="https:\/\/example\.com\/offers"/);
 assert.match(res.html,/href="https:\/\/x\.com\/TestPlayer"/);
 assert.doesNotMatch(res.html,/javascript:alert|unsafe source/);
});
