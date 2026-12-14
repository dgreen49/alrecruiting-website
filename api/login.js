const {crypto,ORIGIN,reply,configured}=require("../lib/shared");
module.exports=async(req,res)=>{
 if(req.method!=="GET")return reply(res,405,{error:"Method not allowed"});
 if(!configured())return reply(res,503,{error:"GitHub sign-in needs to be configured. See the setup guide."});
 const state=crypto.randomBytes(24).toString("base64url"),verifier=crypto.randomBytes(32).toString("base64url");
 const challenge=crypto.createHash("sha256").update(verifier).digest("base64url");
 res.setHeader("Set-Cookie",["ar_oauth_state="+state+"; Path=/api; Max-Age=600; HttpOnly; Secure; SameSite=Lax","ar_oauth_pkce="+verifier+"; Path=/api; Max-Age=600; HttpOnly; Secure; SameSite=Lax"]);
 res.setHeader("Cache-Control","no-store");
 const u=new URL("https://github.com/login/oauth/authorize");
 u.searchParams.set("client_id",process.env.GITHUB_OAUTH_CLIENT_ID);u.searchParams.set("redirect_uri",ORIGIN+"/api/callback");u.searchParams.set("scope","public_repo");u.searchParams.set("state",state);u.searchParams.set("code_challenge",challenge);u.searchParams.set("code_challenge_method","S256");
 return res.redirect(302,u.toString());
};
