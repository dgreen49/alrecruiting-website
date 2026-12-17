const {crypto,ORIGIN,cookie,seal,githubUser,configured,adminId}=require("../lib/shared");
module.exports=async(req,res)=>{
 res.setHeader("Set-Cookie",["ar_oauth_state=; Path=/api; Max-Age=0; HttpOnly; Secure; SameSite=Lax","ar_oauth_pkce=; Path=/api; Max-Age=0; HttpOnly; Secure; SameSite=Lax"]);
 res.setHeader("Cache-Control","no-store");
 const fail=reason=>res.redirect(302,ORIGIN+"/admin.html?error="+encodeURIComponent(reason));
 if(req.method!=="GET"||!configured())return fail("not-configured");
 const state=String(req.query.state||""),saved=cookie(req,"ar_oauth_state"),verifier=cookie(req,"ar_oauth_pkce"),code=String(req.query.code||"");
 if(!code||!saved||!verifier||code.length>200||!(/^[A-Za-z0-9_-]{32}$/.test(state)&&/^[A-Za-z0-9_-]{32}$/.test(saved))||!crypto.timingSafeEqual(Buffer.from(state),Buffer.from(saved)))return fail("invalid-login-state");
 try{
 const r=await fetch("https://github.com/login/oauth/access_token",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify({client_id:process.env.GITHUB_OAUTH_CLIENT_ID,client_secret:process.env.GITHUB_OAUTH_CLIENT_SECRET,code,redirect_uri:ORIGIN+"/api/callback",code_verifier:verifier}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)return fail("github-login-failed");
 const result=await r.json();
 if(!result.access_token||!String(result.scope||"").split(",").includes("public_repo"))return fail("missing-repository-permission");
 const user=await githubUser(result.access_token);if(!user||Number(user.id)!==adminId)return fail("not-authorized");
 const session=seal({id:user.id,t:result.access_token,exp:Date.now()+8*60*60*1000});
 res.setHeader("Set-Cookie","ar_session="+session+"; Path=/api; Max-Age=28800; HttpOnly; Secure; SameSite=Lax");
 return res.redirect(302,ORIGIN+"/admin.html");
 }catch(err){console.error("GitHub OAuth error",err.message);return fail("login-unavailable")}
};

