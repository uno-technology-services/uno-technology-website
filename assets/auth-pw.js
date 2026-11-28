/* Set / reset password pages. Uses the single-use link token from the email, never stores it, and never says whether an email exists. */
(function(){
 var C=window.UNO_CFG,mode=document.body.dataset.mode,$=function(s){return document.querySelector(s)};
 var L="ar";try{var s=localStorage.getItem("uno_adm_lang");L=s==="en"?"en":s==="ar"?"ar":((navigator.language||"ar").slice(0,2)==="en"?"en":"ar")}catch(e){}
 var R=document.documentElement;R.lang=L;R.dir=L==="en"?"ltr":"rtl";
 var T={
  ar:{brand:"أونو للخدمات التكنولوجية",setT:"عيّن كلمة المرور",setS:"اختر كلمة مرور جديدة لحسابك.",newp:"كلمة المرور الجديدة",conf:"تأكيد كلمة المرور",save:"حفظ كلمة المرور",short:"كلمة المرور لازم تكون ١٠ أحرف على الأقل.",digits:"استخدم حروفًا مع الأرقام.",mism:"كلمتا المرور غير متطابقتين.",fail:"الرابط انتهى أو استُخدم قبل كده. اطلب رابطًا جديدًا.",done:"تم حفظ كلمة المرور.",go:"تسجيل الدخول",resT:"استعادة كلمة المرور",resS:"اكتب بريدك الإلكتروني وهنبعتلك رابط لتعيين كلمة مرور جديدة.",email:"البريد الإلكتروني",send:"أرسل الرابط",sent:"لو البريد ده مسجّل عندنا، هيوصله رابط خلال دقائق. راجع الوارد والرسائل غير المرغوبة.",back:"رجوع لتسجيل الدخول",bad:"رابط غير صالح أو منتهي.",ask:"اطلب رابطًا جديدًا",wait:"استنى شوية وجرّب تاني.",net:"مشكلة في الاتصال. جرّب تاني."},
  en:{brand:"Uno Technology Services",setT:"Set your password",setS:"Choose a new password for your account.",newp:"New password",conf:"Confirm password",save:"Save password",short:"Password must be at least 10 characters.",digits:"Use letters along with numbers.",mism:"The two passwords do not match.",fail:"This link has expired or was already used. Request a new one.",done:"Your password is saved.",go:"Sign in",resT:"Reset your password",resS:"Enter your email and we will send a link to set a new password.",email:"Email",send:"Send link",sent:"If this email is registered, a link will arrive within minutes. Check your inbox and spam.",back:"Back to sign in",bad:"This link is not valid or has expired.",ask:"Request a new link",wait:"Please wait a moment and try again.",net:"Connection problem. Try again."}
 }[L];
 var h=new URLSearchParams((location.hash||"").replace(/^#/,"")),tok=h.get("access_token"),typ=h.get("type"),err=h.get("error_code")||h.get("error");
 var q=new URLSearchParams(location.search),to=q.get("to");to=({"admin.html":1,"staff.html":1,"account.html":1})[to]?to:"account.html";
 if(location.hash)try{history.replaceState(null,"",location.pathname+location.search)}catch(e){}
 function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
 function card(title,sub,body){$("#app").innerHTML='<img class="bot" src="assets/uno-bot-support.webp" alt=""><div class="card"><img class="lg" src="assets/logo-circle.png" alt="'+esc(T.brand)+'"><div class="br">'+esc(T.brand)+'</div><h1>'+esc(title)+'</h1>'+(sub?'<p class="sub">'+esc(sub)+'</p>':'')+body+'</div>'}
 function msg(t,ok){var m=$("#m");m.textContent=t;m.className="m "+(ok?"ok":"er");m.hidden=false}
 function setForm(){
  card(T.setT,T.setS,'<form id="f" novalidate><label>'+esc(T.newp)+'<input id="p1" type="password" autocomplete="new-password" minlength="10" required></label><label>'+esc(T.conf)+'<input id="p2" type="password" autocomplete="new-password" required></label><div id="m" class="m" hidden role="alert"></div><button class="go" type="submit">'+esc(T.save)+'</button></form>');
  $("#f").onsubmit=function(e){e.preventDefault();var a=$("#p1").value,b=$("#p2").value;
   if(a.length<10)return msg(T.short);if(/^\d+$/.test(a)||!/\d/.test(a)&&/^[^\d]+$/.test(a)&&false)return msg(T.digits);if(a!==b)return msg(T.mism);
   var btn=e.target.querySelector(".go");btn.disabled=true;
   fetch(C.url+"/auth/v1/user",{method:"PUT",headers:{apikey:C.key,Authorization:"Bearer "+tok,"Content-Type":"application/json"},body:JSON.stringify({password:a})}).then(function(r){
    if(!r.ok){btn.disabled=false;return msg(T.fail)}
    tok=null;card(T.done,"",'<a class="go" href="'+to+'">'+esc(T.go)+'</a>')}).catch(function(){btn.disabled=false;msg(T.net)})}}
 function reqForm(){
  card(T.resT,T.resS,'<form id="f" novalidate><label>'+esc(T.email)+'<input id="em" type="email" autocomplete="email" dir="ltr" required></label><div id="m" class="m" hidden role="alert"></div><button class="go" type="submit">'+esc(T.send)+'</button></form><a class="bk" href="'+to+'">'+esc(T.back)+'</a>');
  $("#f").onsubmit=function(e){e.preventDefault();var em=$("#em").value.trim();if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em))return msg(T.bad);
   var btn=e.target.querySelector(".go");btn.disabled=true;setTimeout(function(){btn.disabled=false},60000);
   var red=location.origin+location.pathname.replace(/[^/]*$/,"")+"set-password.html"+(to!=="account.html"?"?to="+encodeURIComponent(to):"");
   fetch(C.url+"/auth/v1/recover?redirect_to="+encodeURIComponent(red),{method:"POST",headers:{apikey:C.key,"Content-Type":"application/json"},body:JSON.stringify({email:em})}).then(function(r){msg(r.status===429?T.wait:T.sent,r.status!==429)}).catch(function(){msg(T.net)})}}
 if(tok&&(typ==="invite"||typ==="recovery"||typ==="magiclink"||typ==="signup"))setForm();
 else if(mode==="reset"&&!err)reqForm();
 else card(T.bad,"",'<a class="go" href="reset-password.html'+(to!=="account.html"?"?to="+encodeURIComponent(to):"")+'">'+esc(T.ask)+'</a>');
})();
