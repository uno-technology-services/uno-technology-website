/* Uno session client: login, refresh, expiry, lockout, logout. Same Supabase wire shape (local or hosted).
   Backward compatible with the admin panel: CLOUD.token/loggedIn/email/login/logout/check/load/save/upload.
   Added (M3): single-flight refresh, offline-safe sessions, auth-lost event, cross-tab sign-out,
   client lockout (persisted), cached profile for offline start. No secrets are stored: only the session tokens
   the server issued, in localStorage like before; passwords are never stored. */
(function(){
var G=typeof window!=="undefined"?window:globalThis;
var c=G.UNO_CFG,K="uno_sess",LK="uno_lock",PK="uno_prof",S=null,inflight=null,listeners=[];
var LOCK_AFTER=5,LOCK_STEPS=[30,60,300,900,3600];   /* seconds, grows with repeated lockouts; reset by a good login */
function ls(){try{return G.localStorage}catch(e){return null}}
function rd(k){try{return JSON.parse(ls().getItem(k)||"null")}catch(e){return null}}
function wr(k,v){try{if(v==null)ls().removeItem(k);else ls().setItem(k,JSON.stringify(v))}catch(e){}}
S=rd(K);
function emit(type,detail){
  listeners.slice().forEach(function(f){try{f(type,detail)}catch(e){}});
  try{if(G.document&&G.CustomEvent)G.document.dispatchEvent(new G.CustomEvent("uno-auth",{detail:{type:type,reason:detail&&detail.reason}}))}catch(e){}
}
function store(s){S=s;wr(K,s)}
function mkErr(code,msg,extra){var e=new Error(msg);e.code=code;if(extra)for(var k in extra)e[k]=extra[k];return e}
function j(r){return r.text().then(function(t){var d;try{d=JSON.parse(t)}catch(e){d=t}if(!r.ok){var e=new Error((d&&(d.msg||d.message||d.error_description||d.error))||r.status);e.status=r.status;e.body=d;throw e}return d})}
function net(p){return p.catch(function(e){if(e&&e.status)throw e;throw mkErr("NETWORK","network",{offline:true})})}
function setSess(d){
  store({access_token:d.access_token,refresh_token:d.refresh_token,expires_at:Math.floor(Date.now()/1000)+(d.expires_in||3600)-60,
    email:(d.user&&d.user.email)||(S&&S.email),uid:(d.user&&d.user.id)||(S&&S.uid),signed_at:(S&&S.signed_at)||Date.now()})
}
function now(){return Math.floor(Date.now()/1000)}
/* ---- token with single-flight refresh ---- */
function token(){
  if(!S)return Promise.reject(mkErr("NO_SESSION","not logged in"));
  if(S.expires_at>now())return Promise.resolve(S.access_token);
  if(inflight)return inflight;
  var rt=S.refresh_token;
  inflight=net(fetch(c.url+"/auth/v1/token?grant_type=refresh_token",{method:"POST",headers:{apikey:c.key,"Content-Type":"application/json"},body:JSON.stringify({refresh_token:rt})}).then(j)).then(function(d){
    setSess(d);inflight=null;emit("refreshed");return S.access_token
  },function(e){
    inflight=null;
    if(e&&e.code==="NETWORK")throw e;                       /* offline or server down: keep the session, retry later */
    if(e&&e.status>=500)throw mkErr("NETWORK","server error",{offline:true});
    if(e&&e.status===403&&e.body&&e.body.error==="account_disabled"){
      store(null);wr(PK,null);emit("lost",{reason:"account_disabled"});
      throw mkErr("ACCOUNT_DISABLED","account disabled",{ar:"الحساب موقوف، راجع المدير.",en:"This account is stopped. Ask the manager."})
    }
    store(null);emit("lost",{reason:"expired"});throw mkErr("SESSION_EXPIRED","session expired")
  });
  return inflight;
}
function H(t,extra){var h={apikey:c.key,Authorization:"Bearer "+t};for(var k in extra)h[k]=extra[k];return h}
/* ---- lockout (client side, per email, persisted so a reload does not reset it) ---- */
function lkey(email){return String(email||"").trim().toLowerCase()}
function lockState(email){
  var all=rd(LK)||{},r=all[lkey(email)]||{fails:0,level:0,until:0};
  var left=Math.max(0,Math.ceil((r.until||0)-Date.now()/1000));
  return{locked:left>0,seconds:left,fails:r.fails||0,remaining:Math.max(0,LOCK_AFTER-(r.fails||0))};
}
function lockWrite(email,fn){var all=rd(LK)||{},k=lkey(email),r=all[k]||{fails:0,level:0,until:0};fn(r);all[k]=r;wr(LK,all)}
function lockFail(email){lockWrite(email,function(r){r.fails=(r.fails||0)+1;if(r.fails>=LOCK_AFTER){r.until=Date.now()/1000+LOCK_STEPS[Math.min(r.level||0,LOCK_STEPS.length-1)];r.level=(r.level||0)+1;r.fails=0}})}
function lockClear(email){var all=rd(LK)||{};delete all[lkey(email)];wr(LK,all)}
/* ---- cross tab: another tab signed out or in ---- */
try{G.addEventListener&&G.addEventListener("storage",function(ev){
  if(ev.key!==K)return;
  var n=rd(K);
  if(!n&&S){S=null;emit("lost",{reason:"signed_out_elsewhere"})}else if(n){S=n}
})}catch(e){}
var API={token:token,
 loggedIn:function(){return !!S},
 email:function(){return S&&S.email},
 uid:function(){return S&&S.uid},
 /* seconds until the access token needs a refresh (negative: already due) */
 expiresIn:function(){return S?S.expires_at-now():null},
 onChange:function(f){listeners.push(f);return function(){listeners=listeners.filter(function(x){return x!==f})}},
 lockState:lockState,
 profile:function(){var p=rd(PK);return p&&S&&p.uid===S.uid?p:null},
 setProfile:function(p){if(S)wr(PK,Object.assign({uid:S.uid,at:Date.now()},p))},
 login:function(email,pw){
  var em=String(email||"").trim().toLowerCase();
  var ls_=lockState(em);
  if(ls_.locked)return Promise.reject(mkErr("LOCKED","locked",{seconds:ls_.seconds}));
  return net(fetch(c.url+"/auth/v1/token?grant_type=password",{method:"POST",headers:{apikey:c.key,"Content-Type":"application/json"},body:JSON.stringify({email:em,password:pw})}).then(j)).then(function(d){
    lockClear(em);var prev=S&&S.uid;store(null);setSess(d);
    if(prev&&prev!==S.uid)wr(PK,null);
    emit("login");return d
  },function(e){
    if(e&&e.code==="NETWORK")throw e;
    if(e&&e.status>=500)throw mkErr("NETWORK","server error",{offline:true});
    /* the password was right, the account is stopped: say so and do not count it as a wrong try */
    if(e&&e.status===403&&e.body&&e.body.error==="account_disabled")
      throw mkErr("ACCOUNT_DISABLED","account disabled",{ar:"الحساب موقوف، راجع المدير.",en:"This account is stopped. Ask the manager."});
    lockFail(em);var st=lockState(em);
    throw mkErr(st.locked?"LOCKED":"BAD_CREDENTIALS","bad credentials",{seconds:st.seconds,remaining:st.remaining})
  })
 },
 logout:function(reason){
  var had=!!S,old=S;
  /* tell the server too, so the token in this browser stops working everywhere, not only here */
  try{if(old&&old.access_token)fetch(c.url+"/auth/v1/logout",{method:"POST",headers:{apikey:c.key,Authorization:"Bearer "+old.access_token,"Content-Type":"application/json"},body:JSON.stringify({refresh_token:old.refresh_token})}).catch(function(){})}catch(e){}
  store(null);wr(PK,null);inflight=null;
  try{if(G.navigator&&G.navigator.serviceWorker&&G.navigator.serviceWorker.controller)G.navigator.serviceWorker.controller.postMessage("purge")}catch(e){}
  if(had)emit("lost",{reason:reason||"signed_out"})
 },
 check:function(){return token().then(function(t){return net(fetch(c.url+"/auth/v1/user",{headers:H(t)}).then(j))}).catch(function(e){
  if(e&&e.status===401){ /* server refused a token we thought valid: force one refresh, then re-ask */
   if(S){S.expires_at=0}
   return token().then(function(t){return net(fetch(c.url+"/auth/v1/user",{headers:H(t)}).then(j))})
  }
  throw e})},
 load:function(){return fetch(c.url+"/rest/v1/site_content?id=eq.1&select=data,updated_at",{headers:{apikey:c.key}}).then(j).then(function(r){return r&&r[0]||null})},
 save:function(data){return token().then(function(t){return fetch(c.url+"/rest/v1/site_content?on_conflict=id",{method:"POST",headers:H(t,{"Content-Type":"application/json",Prefer:"resolution=merge-duplicates,return=minimal"}),body:JSON.stringify({id:1,data:data,updated_at:new Date().toISOString()})}).then(function(r){if(!r.ok)return j(r);return true})})},
 upload:function(blob,name){return token().then(function(t){var p=Date.now()+"-"+name.replace(/[^a-z0-9._-]/gi,"_");return fetch(c.url+"/storage/v1/object/site-media/"+p,{method:"POST",headers:H(t,{"Content-Type":blob.type||"application/octet-stream","x-upsert":"true"}),body:blob}).then(j).then(function(){return c.url+"/storage/v1/object/public/site-media/"+p})})}
};
G.CLOUD=API;
if(typeof module!=="undefined"&&module.exports)module.exports=API;
})();
