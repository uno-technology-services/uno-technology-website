/* Uno shared chat: the same assistant as the site pages (extracted from app.js lines 366-522), for pages that do not load the site engine. Own code. */
(function(){
"use strict";
if(window.UNO_openChat||document.getElementById("chat-fab"))return;
function boot(){
var C=window.UNO,h=document.documentElement;
if(!C||!C.chatbot)return;
function $(s,r){return (r||document).querySelector(s)}
function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function B(o,raw){ if(o==null)return ""; if(typeof o==="string")return raw?o:esc(o); var a=o.ar||"",e=o.en||"";
  return '<span class="ar">'+(raw?a:esc(a))+'</span><span class="en">'+(raw?e:esc(e))+'</span>'; }
function L(o){ if(typeof o==="string")return o; return (h.lang==="en"?o.en:o.ar)||o.ar||o.en||""; }
function U(p){ return esc(p||""); }
function bi(a,e){return {ar:a,en:e}}
function phoneDigits(p){return (p||"").replace(/[^\d+]/g,"")}
function intl(p){var d=phoneDigits(p);if(d[0]==="+")return d;if(d.indexOf("00")===0)return "+"+d.slice(2);if(d[0]==="0")return "+20"+d.slice(1);return "+"+d}
function contactItems(){return ""}
function vcStart(){}
function norm(s){return String(s||"").toLowerCase().replace(/[\u064B-\u065F\u0670]/g,"").replace(/[\u0623\u0625\u0622]/g,"\u0627").replace(/\u0629/g,"\u0647").replace(/\u0649/g,"\u064A").replace(/[^\w\u0600-\u06FF ]/g," ").replace(/\s+/g," ").trim()}
function score(qn,kws){var s=0,w=qn.split(" ");(kws||"").split(/[,\n\s]+/).forEach(function(k){k=norm(k);if(!k)return;var hit=w.some(function(x){return x===k||(k.length>=3&&x.indexOf(k)>-1)});if(hit)s+=k.length>3?2:1});return s}
function brain(text){
  var qn=norm(text),best=null,bs=0,cands=[];
  function add(sc,r){if(sc>0)cands.push([sc,r])}
  var ch=C.chatbot;
  (ch.faqs||[]).forEach(function(f){add(score(qn,f.kw)?score(qn,f.kw)+0.5:0,{a:f.a,links:f.link?[{t:f.linkText||bi("افتح","Open"),u:f.link}]:[]})});
  C.services.forEach(function(s){add(score(qn,s.kw||""),{a:ch.serviceAnswer,svc:s,links:[{t:bi("الخدمات","Services"),u:"index.html#services"}]})});
  C.blog.posts.forEach(function(p){if(p.published===false)return;add(score(qn,(p.kw||"")+","+p.title.ar+","+p.title.en)*0.9,{a:ch.articleAnswer,links:[{t:p.title,u:"blog-"+p.slug+".html"}]})});
  C.toolCards.forEach(function(t){add(score(qn,t.kw||""),{a:t.botAnswer||ch.toolAnswer,links:[{t:t.t,u:t.link}]})});
  add(score(qn,ch.contactKw||"")?score(qn,ch.contactKw||"")+0.4:0,{a:{ar:ch.contactAnswer.ar,en:ch.contactAnswer.en},contact:true,links:[]});
  add(score(qn,ch.greetKw||"")*0.6,{a:ch.greeting,links:[]});
  cands.sort(function(a,b){return b[0]-a[0]});
  return cands.length?cands[0][1]:{a:ch.fallback,links:[{t:bi("تواصل معنا","Contact us"),u:"index.html#contact"},{t:bi("المدونة","Blog"),u:"blog.html"}]};
}
var chatOpen=false,chatInit=false;
function chatUI(){
  var ch=C.chatbot;
  document.body.insertAdjacentHTML("beforeend",'<button id="chat-fab" type="button" aria-label="Uno chat" aria-expanded="false" aria-controls="chat" aria-haspopup="dialog"><img src="'+U(ch.avatar)+'" alt="Uno"><span class="dot"></span><em class="lbl">'+B({ar:"محتاج مساعدة؟",en:"Need help?"})+'</em></button><div id="chat" role="dialog" aria-modal="true" aria-label="Uno assistant" hidden><div class="ch-h"><img src="'+U(ch.avatar)+'" alt="'+U(L({ar:"أونو",en:"Uno"}))+'"><div><b>'+B(ch.name)+'</b><small>'+B(ch.status)+'</small></div><button type="button" id="ch-call" aria-label="Voice call with Uno" title="'+U(L({ar:"مكالمة صوتية مع أونو",en:"Voice call with Uno"}))+'"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.500 1.500a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/></svg></button><button type="button" id="ch-hcall" aria-label="Call support" title="'+U(L({ar:"اتصال بموظف الدعم",en:"Call a support agent"}))+'"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.500 1.500a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/></svg></button><button type="button" id="ch-x" aria-label="Close">\u2715</button></div><div class="ch-tabs" id="ch-tabs"><button type="button" data-m="ai" class="on"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M12 2l1.8 5.2L19 9l-5.200 1.800L12 16l-1.800-5.200L5 9l5.200-1.800z"/></svg><span>'+B({ar:"مساعد أونو الذكي",en:"Uno AI assistant"})+'</span><i>AI</i></button><button type="button" data-m="live"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 01-11.600 7.100L4 20l1-4.600A8 8 0 1121 12z"/></svg><span>'+B({ar:"محادثة مع الدعم",en:"Live chat with staff"})+'</span><i>LIVE</i></button></div><div class="ch-b" id="ch-b" role="log" aria-live="polite"></div><div class="ch-q" id="ch-q"></div><button type="button" class="ch-sup" id="ch-sup">'+B({ar:"تكلم مع فريق الدعم مباشرة",en:"Talk to support directly"})+'</button><button type="button" class="ch-back" id="ch-back">'+B({ar:"الرجوع لمساعد أونو",en:"Back to Uno assistant"})+'</button><form class="ch-f" id="ch-f"><input id="ch-i" type="text" autocomplete="off" placeholder="'+U(L(ch.placeholder))+'"><button type="button" id="ch-mic" aria-label="Voice note"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg></button><button type="submit" aria-label="Send" id="ch-s" disabled><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M3 20l18-8L3 4v6l11 2-11 2z"/></svg></button></form></div>');
  $("#chat-fab").onclick=function(){openChat()}; $("#ch-x").onclick=function(){closeChat()};$("#ch-call").onclick=function(){vcStart()};$("#ch-hcall").onclick=function(){callStart()};
  $("#ch-f").onsubmit=function(e){e.preventDefault();var i=$("#ch-i"),v=i.value.trim();if(!v)return;i.value="";$("#ch-s").disabled=true;user(v);if(SUP.on){supSend(v)}else ask(v)};$("#ch-sup").onclick=function(){supStart()};$("#ch-mic").onclick=micToggle;$$("#ch-tabs button").forEach(function(x){x.onclick=function(){if(x.dataset.m==="live"){setTab("live");if(!SUP.on)supStart()}else{if(SUP.on)supOff()}}});$("#ch-back").onclick=function(){supOff()};
  $("#ch-i").oninput=function(){$("#ch-s").disabled=!this.value.trim()};document.addEventListener("keydown",function(e){if(e.key==="Escape"&&chatOpen&&!document.body.classList.contains("vc-open"))closeChat()});
}
var HIST=[];
function kbAsk(v,cfg){
  if(!cfg||!window.fetch)return Promise.resolve(null);
  var ctl=window.AbortController?new AbortController():null,t=setTimeout(function(){ctl&&ctl.abort()},4000);
  return fetch(cfg.url+"/rest/v1/rpc/kb_search",{method:"POST",signal:ctl?ctl.signal:undefined,headers:{"Content-Type":"application/json",apikey:cfg.key,Authorization:"Bearer "+cfg.key},body:JSON.stringify({q:v,lim:3})}).then(function(r){return r.ok?r.json():[]}).then(function(a){clearTimeout(t);var x=a&&a[0];if(!x||x.score<0.3)return null;var ans=h.lang==="ar"?(x.answer_ar||x.answer_en):(x.answer_en||x.answer_ar);return ans||null}).catch(function(){clearTimeout(t);return null})
}

var PC=null;
function prodLoad(){var c=window.UNO_CFG;if(PC)return PC;if(!c||!window.fetch)return Promise.resolve([]);
 PC=fetch(c.url+"/rest/v1/products?select=id,name_ar,name_en,price,old_price,stock,is_demo,brand&active=eq.true&limit=500",{headers:{apikey:c.key,Authorization:"Bearer "+c.key}}).then(function(r){return r.ok?r.json():[]}).then(function(a){return Array.isArray(a)?a:[]}).catch(function(){PC=null;return[]});return PC}
function prodAsk(v){
 var n=norm(v);if(!/(متوفر|موجود|متاح|سعر|بكام|كام|عندكم|عندك|price|cost|how much|available|in stock|stock|do you have|have you)/.test(n))return Promise.resolve(null);
 return prodLoad().then(function(ps){ps=(ps||[]).filter(function(p){return !p.is_demo&&Number(p.price)>0});if(!ps.length)return null;
  var stop=/^(هل|ايه|اي|في|فى|عندكم|عندك|متوفر|موجود|متاح|سعر|سعره|بكام|كام|ده|دي|the|a|an|is|are|what|how|much|price|of|do|you|have|available|in|stock|your|for|can|i|get)$/;
  var tk=n.split(" ").filter(function(w){return (w.length>1||/[0-9\u0660-\u0669]/.test(w))&&!stop.test(w)});if(!tk.length)return null;
  var sc=ps.map(function(p){var hay=norm((p.name_ar||"")+" "+(p.name_en||"")+" "+(p.brand||""));var s=0;tk.forEach(function(w){if(hay.indexOf(w)>-1)s++});return{p:p,s:s}}).filter(function(x){return x.s>0}).sort(function(a,b){return b.s-a.s});
  if(!sc.length||sc[0].s<Math.min(tk.length,1))return null;
  var top=sc.filter(function(x){return x.s===sc[0].s}).slice(0,3),en=h.lang==="en";
  function money(x){return Number(x).toLocaleString(en?"en-US":"ar-EG")+" "+(en?"EGP":"ج.م")}
  var lines=top.map(function(x){var p=x.p,nm=en?(p.name_en||p.name_ar):(p.name_ar||p.name_en);
   var st=p.stock>0?(en?"available":"متوفر"):(en?"out of stock":"غير متوفر حاليا");
   var d=p.is_demo?(en?" (demo item, for store testing only, not a real product)":" (منتج تجريبي لاختبار المتجر فقط، مش منتج حقيقي)"):"";
   return "<b>"+esc(nm)+"</b>"+d+"<br>"+(en?"Price: ":"السعر: ")+money(p.price)+(p.old_price?" ("+(en?"was ":"كان ")+money(p.old_price)+")":"")+" - "+st});
  return {a:lines.join("<hr>"),link:true}})
}
function ask(v){
  var cfg=window.UNO_CFG;
  msg("b typing","\u2026");var tp0=$("#ch-b").lastChild;
  return prodAsk(v).then(function(pr){if(pr){tp0.remove();HIST.push({r:"u",t:v},{r:"b",t:pr.a.replace(/<[^>]*>/g," ")});msg("b",pr.a+'<div class="lk"><a href="store2-home.html">'+(h.lang==="en"?"Open the store":"افتح المتجر")+"</a></div>");return null}return kbAsk(v,cfg)}).then(function(a){if(a===null&&!tp0.parentNode)return;tp0.remove();if(a){HIST.push({r:"u",t:v},{r:"b",t:a});msg("b",esc(a).replace(/\n/g,"<br>"));return}ask2(v)});
}
function ask2(v){
  var cfg=window.UNO_CFG;msg("b typing","\u2026");var tp=$("#ch-b").lastChild,done=false;
  function local(){if(done)return;done=true;tp.remove();bot(brain(v))}
  if(!cfg||!window.fetch){return local()}
  var to=setTimeout(local,12000);
  fetch(cfg.url+"/functions/v1/chat",{method:"POST",headers:{"Content-Type":"application/json",apikey:cfg.key,Authorization:"Bearer "+cfg.key},body:JSON.stringify({q:v,lang:h.lang,history:HIST})}).then(function(r){return r.json()}).then(function(j){
    if(done)return;clearTimeout(to);
    if(j&&j.a){done=true;tp.remove();HIST.push({r:"u",t:v},{r:"b",t:j.a});msg("b",esc(j.a).replace(/\n/g,"<br>")+liveCta())}else local()
  }).catch(function(){clearTimeout(to);local()})
}
function hm(){try{return new Date().toLocaleTimeString(h.lang==="en"?"en-GB":"ar-EG",{hour:"2-digit",minute:"2-digit"})}catch(e){return ""}}
var FT=null;function face(k){var im=document.querySelector("#chat .ch-h>img");if(!im||document.querySelector("#chat.human"))return;clearInterval(FT);var P="assets/uno-face-",set=function(n){im.src=P+n+"-256.webp"};if(k==="think")set("thinking");else if(k==="speak"){var i=0,n=0;set("speak-hi");FT=setInterval(function(){i^=1;set(i?"speak-lo":"speak-hi");if(++n>11){clearInterval(FT);set("idle")}},140)}else set("idle")}
function msg(cls,html){var b=$("#ch-b");var wl=b.querySelector(".ch-wel");if(wl)wl.remove();var ty=/typing/.test(cls),sy=/\bsys\b/.test(cls),bot=/(^|\s)b(\s|$)/.test(cls),ag=/\bag\b/.test(cls),w="",tm="";
 if(ty)html='<span class="dots"><i></i><i></i><i></i></span>';
 else if(!sy){if(bot)w=(ag&&AGM)?agWho(AGM):'<span class="who">'+B(ag?{ar:"فريق الدعم",en:"Support team"}:{ar:"مساعد أونو",en:"Uno assistant"})+'</span>';tm='<time>'+hm()+'</time>'}
 try{if(!sy)face(ty?"think":bot?"speak":"idle")}catch(e){}
 b.insertAdjacentHTML("beforeend",'<div class="m '+cls+'">'+w+html+tm+'</div>');b.scrollTo?b.scrollTo({top:b.scrollHeight,behavior:"smooth"}):(b.scrollTop=b.scrollHeight)}
document.addEventListener("click",function(e){var t=e.target.closest&&e.target.closest(".ch-live");if(!t)return;t.disabled=true;user(L({ar:"عايز أكلم حد من الفريق",en:"I want to talk to a person"}));setTimeout(supStart,250)});
function user(t){msg("u",esc(t))}
function bot(r){
  var html=B(r.a,false);
  if(r.svc)html+='<br><b>'+B(r.svc.t)+'</b><ul>'+r.svc.items.slice(0,5).map(function(i){return '<li>'+B(i)+'</li>'}).join("")+'</ul>';
  if(r.contact)html+='<div class="cl">'+contactItems().replace(/class="ci"/g,'class="cic"')+'</div>';
  if(r.links&&r.links.length)html+='<div class="lk">'+r.links.map(function(l){return '<a href="'+U(l.u)+'">'+B(l.t)+'</a>'}).join("")+'</div>';
  msg("b",html+liveCta());
}
function liveCta(){if(SUP.on)return "";return '<button type="button" class="ch-live">'+B({ar:"محتاج تكلم الدعم المباشر؟ اضغط هنا",en:"Need live support? Press here"})+'</button>'}
function quick(){$("#ch-q").innerHTML='<button type="button" class="hum" id="q-hum">'+B({ar:"كلّم حد من الفريق",en:"Talk to a person"})+'</button>'+C.chatbot.quick.map(function(q,i){return '<button type="button" data-i="'+i+'">'+B(q.t)+'</button>'}).join("");$("#q-hum").onclick=function(){user(L({ar:"عايز أكلم حد من الفريق",en:"I want to talk to a person"}));setTimeout(supStart,250)};
  $$("#ch-q button[data-i]").forEach(function(b){b.onclick=function(){var q=C.chatbot.quick[+b.dataset.i];user(L(q.t));setTimeout(function(){bot(brain(q.q))},300)}})}

/* Live human support (visitor side): RPCs guarded by a per-visitor token */
var SUP={on:false,id:null,tok:null,last:0,t:null,seen:{}};
var AGM=null;
function setTab(m){$$("#ch-tabs button").forEach(function(x){x.classList.toggle("on",x.dataset.m===m)})}
function setAgent(a){if(!a||!a.name)return;AGM=a;var hd=$("#chat .ch-h");if(!hd)return;var b=hd.querySelector("b"),im=hd.querySelector("img");if(b)b.textContent=a.name;if(im){if(a.photo)im.src=a.photo;else im.src="data:image/svg+xml;utf8,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#10b981"/><text x="32" y="43" font-size="32" font-family="Arial" font-weight="700" text-anchor="middle" fill="#fff">'+(a.name||"?").trim().charAt(0).toUpperCase().replace(/[<&]/g,"")+"</text></svg>")}}
function resetAgent(){AGM=null;var hd=$("#chat .ch-h");if(!hd)return;var b=hd.querySelector("b"),im=hd.querySelector("img");if(b)b.innerHTML=B(C.chatbot.name);if(im)im.src=U(C.chatbot.avatar)}
function agWho(a){var ini=esc((a.name||"?").trim().charAt(0).toUpperCase());return '<span class="who agw">'+(a.photo?'<img src="'+esc(a.photo)+'" alt="">':'<em>'+ini+'</em>')+'<b>'+esc(a.name)+'</b><small>'+L({ar:"فريق الدعم",en:"Support"})+'</small></span>'}
try{var _s=JSON.parse(localStorage.getItem("uno_sup")||"null");if(_s&&_s.id&&_s.tok){SUP.id=_s.id;SUP.tok=_s.tok}}catch(e){}
function supRpc(fn,body){var c=window.UNO_CFG;if(!c||!window.fetch)return Promise.reject(new Error("offline"));return fetch(c.url+"/rest/v1/rpc/"+fn,{method:"POST",headers:{"Content-Type":"application/json",apikey:c.key,Authorization:"Bearer "+c.key},body:JSON.stringify(body)}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j&&j.message||"error");return j})})}
function supStart(){
  if(SUP.on)return;
  if(SUP.id){supRpc("support_read",{p_id:SUP.id,p_token:SUP.tok,p_after:0}).then(function(r){if(r.status==="open"){supOn(true);r.msgs.forEach(supShow)}else{supForget();supForm()}}).catch(function(){supForget();supForm()});return}
  supForm();
}
function supForget(){SUP.id=null;SUP.tok=null;SUP.last=0;try{localStorage.removeItem("uno_sup")}catch(e){}}
function supForm(){
  msg("b",B({ar:"تمام، هوصلك بفريق الدعم. اكتب اسمك (ورقم موبايلك لو حابب) وابدأ المحادثة.",en:"Sure, I will connect you with the support team. Enter your name (and a phone number if you like) to start."})+'<form class="ch-sf"><input name="n" maxlength="60" required autocomplete="name" placeholder="'+L({ar:"الاسم",en:"Name"})+'"><input name="p" maxlength="30" type="tel" autocomplete="tel" placeholder="'+L({ar:"الموبايل (اختياري)",en:"Phone (optional)"})+'"><button type="submit">'+B({ar:"ابدأ المحادثة",en:"Start chat"})+'</button></form>');
  var f=$("#ch-b").lastChild.querySelector("form");
  f.onsubmit=function(e){e.preventDefault();var n=f.n.value.trim();if(!n)return;f.querySelector("button").disabled=true;
    supRpc("support_open",{p_name:n,p_phone:f.p.value.trim()}).then(function(r){SUP.id=r.id;SUP.tok=r.token;SUP.last=0;try{localStorage.setItem("uno_sup",JSON.stringify({id:r.id,tok:r.token}))}catch(e){}f.closest(".m").remove();supOn();msg("sys wait",'<span class="pulse"></span>'+B({ar:"في انتظار حد من فريق الدعم. اكتب رسالتك ولما حد يرد هيظهر هنا. لو مفيش حد متاح دلوقتي هنرد عليك أول ما نقدر، والمحادثة بتتحفظ، ومساعد أونو موجود في الوقت ده.",en:"Waiting for a support team member. Type your message and the reply will show here. If nobody is available right now we will reply as soon as we can, your chat is saved, and the Uno assistant is still here meanwhile."}))}).catch(function(e){f.querySelector("button").disabled=false;if(e&&/invalid_phone/.test(e.message)){msg("b",B({ar:"رقم الموبايل مش صحيح. اكتب رقم مصري صحيح، مثلا 01012345678، أو سيب الخانة فاضية.",en:"That phone number does not look right. Enter a valid Egyptian number like 01012345678, or leave it empty."}));return}msg("b",B({ar:"مش قادرين نفتح المحادثة دلوقتي. جرّب تاني أو كلمنا واتساب.",en:"We could not open the chat right now. Try again or reach us on WhatsApp."}))})}
}
function supOn(resumed){SUP.on=true;setTab("live");var c=$("#chat");c.classList.add("human");var sm=c.querySelector(".ch-h small");if(sm){sm.dataset.o=sm.innerHTML;sm.textContent=L({ar:"دعم مباشر",en:"Live support"})}$("#ch-i").placeholder=L({ar:"اكتب رسالتك للدعم",en:"Message support"});msg("sys",B(resumed?{ar:"كملنا محادثتك مع فريق الدعم",en:"Resumed your chat with the support team"}:{ar:"دلوقتي بتكلم فريق الدعم (أشخاص حقيقيين)",en:"You are now chatting with the support team (real people)"}));clearInterval(SUP.t);SUP.t=setInterval(supPoll,3000)}
function vbody(b){b=String(b||"");if(b.indexOf("[voice] ")===0){var u=b.slice(8).trim();if(/^https:\/\/[^\s"<>]+$/.test(u))return '<audio controls preload="none" src="'+u+'" style="max-width:100%;height:38px"></audio>'}if(b.indexOf("[callend] answered")===0)return "&#128222; "+(document.documentElement.lang==="en"?"Call ended":"\u0627\u0646\u062a\u0647\u062a \u0627\u0644\u0645\u0643\u0627\u0644\u0645\u0629");if(b.indexOf("[callend] missed")===0)return "&#128222; "+(document.documentElement.lang==="en"?"No agent answered":"\u0644\u0645 \u064a\u0631\u062f \u0623\u062d\u062f");if(b.indexOf("[call]")===0)return "&#128222; "+esc(b);return esc(b).replace(/\n/g,"<br>")}
function supShow(m){if(SUP.seen[m.id])return;SUP.seen[m.id]=1;if(m.sender==="agent"){var w=$("#ch-b .m.wait");if(w)w.remove()}SUP.last=Math.max(SUP.last,m.id);if(m.sender==="agent"){if(m.name)setAgent({name:m.name,photo:m.photo});}
  if(m.sender==="agent")msg("b ag",vbody(m.body));else msg("u",vbody(m.body))}
function supOff(){callEnd(true);clearInterval(SUP.t);SUP.on=false;setTab("ai");resetAgent();$("#chat").classList.remove("human");var sm=$("#chat .ch-h small");if(sm&&sm.dataset.o)sm.innerHTML=sm.dataset.o;$("#ch-i").placeholder=L(C.chatbot.placeholder);msg("sys",B({ar:"رجعت لمساعد أونو الآلي. محادثة الدعم محفوظة وتقدر تكملها من 'كلّم حد من الفريق'.",en:"Back with the Uno assistant (automated). Your support chat is saved; resume it with 'Talk to a person'."}))}
function supRate(id,tk){if(!id||!tk)return;var u="rt"+Date.now();try{msg("sys",'<b>'+B({ar:"قيّم المحادثة",en:"Rate this chat"})+'</b><br><span class="'+u+'" style="font-size:30px;cursor:pointer;letter-spacing:6px;color:#bbb;user-select:none">'+[1,2,3,4,5].map(function(n){return '<span data-n="'+n+'" role="button" aria-label="'+n+'">&#9733;</span>'}).join("")+'</span>');var w=document.querySelector("#ch-b ."+u);if(!w)return;var all=[].slice.call(w.querySelectorAll("[data-n]"));function paint(n){all.forEach(function(x){x.style.color=(+x.dataset.n<=n)?"#F65A00":"#bbb"})}
all.forEach(function(s){s.onmouseenter=function(){paint(+s.dataset.n)};s.onclick=function(){var n=+s.dataset.n;paint(n);w.onmouseleave=null;all.forEach(function(x){x.onmouseenter=null});w.style.pointerEvents="none";w.insertAdjacentHTML("afterend",'<div class="'+u+'t" style="font-size:12px;opacity:.7">...</div>');supRpc("rate_chat",{p_id:id,p_token:tk,p_rating:n,p_comment:null}).then(function(){var t=document.querySelector("#ch-b ."+u+"t");if(t){t.style.opacity="1";t.style.color="#0a8f5a";t.innerHTML=B({ar:"شكرًا على تقييمك!",en:"Thanks for your rating!"})}}).catch(function(){w.style.pointerEvents="";var t=document.querySelector("#ch-b ."+u+"t");if(t){t.style.color="#c0392b";t.innerHTML=B({ar:"التقييم متبعتش. جرّب تاني.",en:"Rating failed. Try again."})}})}});w.onmouseleave=function(){paint(0)}}catch(e){}}
function supPoll(){if(!SUP.on||!SUP.id)return;supRpc("support_read",{p_id:SUP.id,p_token:SUP.tok,p_after:SUP.last}).then(function(r){if(r.agent)setAgent(r.agent);r.msgs.forEach(function(m){if(m.sender==="agent")supShow(m);else{SUP.seen[m.id]=1;SUP.last=Math.max(SUP.last,m.id)}});if(r.status==="closed"){var rid=SUP.id,rtk=SUP.tok;clearInterval(SUP.t);SUP.on=false;setTab("ai");resetAgent();$("#chat").classList.remove("human");supForget();msg("sys",B({ar:"الدعم قفل المحادثة. تقدر تبدأ واحدة جديدة من الزرار تحت.",en:"Support closed this chat. You can start a new one with the button below."}));supRate(rid,rtk)}}).catch(function(){})}
function supSend(v){var mb=$("#ch-b").lastChild;supRpc("support_send",{p_id:SUP.id,p_token:SUP.tok,p_body:v}).then(function(){if(mb&&mb.classList&&mb.classList.contains("u"))mb.classList.add("sent");supPoll()}).catch(function(e){msg("b",B({ar:"الرسالة متبعتتش. جرّب تاني.",en:"Message not sent. Try again."}))})}

/* Voice calls (WebRTC, signaling through Supabase RPC polling, free STUN only) and voice notes */
var CALL=null;
var ICE={iceServers:[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"}]};
function callUI(st){var c=$("#chat");if(!c)return;var o=$("#callov");if(!o){c.insertAdjacentHTML("beforeend",'<div id="callov"><div class="cav"><i></i><img alt=""></div><b id="cn"></b><p id="cs"></p><div class="cbt"><button type="button" id="cm" aria-label="Mute"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg></button><button type="button" id="ce" class="end" aria-label="End"><svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M12 9c-3.500 0-6.700 1.300-9 3.500l1.800 2.400 3-1.500V10.800c1.300-.5 2.800-.8 4.200-.8s2.900.3 4.200.8v1.600l3 1.500 1.800-2.400C18.700 10.300 15.500 9 12 9z"/></svg></button></div></div>');$("#ce").onclick=function(){callEnd(true)};$("#cm").onclick=function(){if(!CALL||!CALL.stream)return;var t=CALL.stream.getAudioTracks()[0];if(t){t.enabled=!t.enabled;this.classList.toggle("off",!t.enabled)}}}
 var im=$("#callov img");if(im)im.src=($("#chat .ch-h img")||{}).src||"";$("#cn").textContent=(AGM&&AGM.name)||B(C.chatbot.name);$("#cs").textContent=st}
function callEnd(notify){if(!CALL)return;var k=CALL;CALL=null;clearInterval(k.t);clearInterval(k.tm);try{k.pc.close()}catch(e){}try{k.stream.getTracks().forEach(function(t){t.stop()})}catch(e){}if(k.audio)k.audio.remove();var o=$("#callov");if(o)o.remove();if(notify&&k.id)supRpc("call_end",{p_id:SUP.id,p_token:SUP.tok,p_call:k.id}).catch(function(){})}
function callStart(){
  if(CALL)return;
  if(!SUP.id||!SUP.on){msg("sys",B({ar:"ابدأ محادثة مع الدعم الأول (تاب محادثة مع الدعم) وبعدها اضغط زر الاتصال.",en:"Start a live chat with support first (Live chat tab), then tap the call button."}));setTab("live");supStart();return}
  if(!navigator.mediaDevices||!window.RTCPeerConnection){msg("sys",B({ar:"المتصفح ده مش بيدعم المكالمات الصوتية.",en:"This browser does not support voice calls."}));return}
  callUI(L({ar:"جاري تشغيل الميكروفون...",en:"Starting microphone..."}));
  navigator.mediaDevices.getUserMedia({audio:true}).then(function(stream){
    var pc=new RTCPeerConnection(ICE);CALL={pc:pc,stream:stream,id:null};stream.getTracks().forEach(function(t){pc.addTrack(t,stream)});
    var au=document.createElement("audio");au.autoplay=true;au.setAttribute("playsinline","");document.body.appendChild(au);CALL.audio=au;pc.ontrack=function(e){au.srcObject=e.streams[0]};
    pc.onconnectionstatechange=function(){if(!CALL)return;if(pc.connectionState==="connected"){var t0=Date.now();callUI(L({ar:"متصل",en:"Connected"}));CALL.tm=setInterval(function(){var s=Math.floor((Date.now()-t0)/1000);$("#cs")&&($("#cs").textContent=("0"+Math.floor(s/60)).slice(-2)+":"+("0"+s%60).slice(-2))},1000)}else if(pc.connectionState==="failed"){callUI(L({ar:"فشل الاتصال بالشبكة",en:"Connection failed"}));setTimeout(function(){callEnd(true)},2500)}};
    return pc.createOffer().then(function(o){return pc.setLocalDescription(o)}).then(function(){return new Promise(function(res){if(pc.iceGatheringState==="complete")return res();var d=false;function f(){if(!d){d=true;res()}}pc.onicegatheringstatechange=function(){if(pc.iceGatheringState==="complete")f()};setTimeout(f,4000)})}).then(function(){return supRpc("call_start",{p_id:SUP.id,p_token:SUP.tok,p_offer:JSON.stringify(pc.localDescription)})}).then(function(id){if(!CALL)return;CALL.id=id;callUI(L({ar:"جاري الاتصال بالدعم...",en:"Calling support..."}));var got=false;CALL.t=setInterval(function(){if(!CALL)return;supRpc("call_poll",{p_id:SUP.id,p_token:SUP.tok,p_call:id}).then(function(r){if(!CALL)return;if(r.status==="active"&&r.answer&&!got){got=true;if(r.name)setAgent({name:r.name,photo:AGM&&AGM.photo});callUI(L({ar:"بيتم التوصيل...",en:"Connecting..."}));pc.setRemoteDescription(JSON.parse(r.answer)).catch(function(){callEnd(true)})}else if(r.status==="ended"){var was=got;callUI(L(was?{ar:"انتهت المكالمة",en:"Call ended"}:{ar:"مفيش رد دلوقتي، جرّب تاني أو اكتب رسالة",en:"No answer right now. Try again or leave a message."}));var k=CALL;setTimeout(function(){if(CALL===k)callEnd(false)},2200)}}).catch(function(){})},1500)})
  }).catch(function(e){callEnd(false);msg("sys",B({ar:"محتاجين إذن الميكروفون عشان المكالمة.",en:"Microphone permission is needed for the call."}))})
}
var REC_AUDIO={audio:{channelCount:1,sampleRate:48000,echoCancellation:true,noiseSuppression:true,autoGainControl:false}};function recOpts(){var o={},m=["audio/webm;codecs=opus","audio/webm","audio/mp4"].filter(function(x){return MediaRecorder.isTypeSupported(x)})[0]||"";if(m)o.mimeType=m;o.audioBitsPerSecond=48000;return o}
var REC=null;
function micToggle(){var b=$("#ch-mic");if(REC){REC.mr.stop();return}
  if(!navigator.mediaDevices||!window.MediaRecorder){msg("sys",B({ar:"التسجيل مش مدعوم في المتصفح ده.",en:"Recording is not supported in this browser."}));return}
  navigator.mediaDevices.getUserMedia(REC_AUDIO).catch(function(){return navigator.mediaDevices.getUserMedia({audio:true})}).then(function(st){var ro=recOpts(),mt=ro.mimeType||"";var mr;try{mr=new MediaRecorder(st,ro)}catch(e){mr=new MediaRecorder(st)}var ch=[],t0=Date.now();REC={mr:mr};b.classList.add("rec");
   mr.ondataavailable=function(e){if(e.data.size)ch.push(e.data)};
   var tm=setTimeout(function(){if(REC)mr.stop()},120000);
   mr.onstop=function(){clearTimeout(tm);st.getTracks().forEach(function(t){t.stop()});REC=null;b.classList.remove("rec");if(Date.now()-t0<700||!ch.length)return;var bl=new Blob(ch,{type:mr.mimeType||mt||"audio/webm"}),ext=/mp4/.test(bl.type)?"m4a":"webm",c=window.UNO_CFG,path="v/"+SUP.id+"/"+Date.now()+"."+ext;
    msg("sys",B({ar:"جاري إرسال الرسالة الصوتية...",en:"Sending voice note..."}));
    fetch(c.url+"/storage/v1/object/support-media/"+path,{method:"POST",headers:{apikey:c.key,Authorization:"Bearer "+c.key,"Content-Type":bl.type.split(";")[0]},body:bl}).then(function(r){if(!r.ok)throw new Error("up");var u=c.url+"/storage/v1/object/public/support-media/"+path;msg("u",vbody("[voice] "+u));return supRpc("support_send",{p_id:SUP.id,p_token:SUP.tok,p_body:"[voice] "+u})}).catch(function(){msg("b",B({ar:"الرسالة الصوتية متبعتتش. جرّب تاني.",en:"Voice note failed. Try again."}))})};
   mr.start()}).catch(function(){msg("sys",B({ar:"محتاجين إذن الميكروفون.",en:"Microphone permission is needed."}))})}

function welcome(){var S=[{ar:"عايز أبدأ مشروع",en:"I want to start a project"},{ar:"أسأل عن منتج في المتجر",en:"Ask about a store product"},{ar:"محتاج عرض سعر كاميرات",en:"I need a CCTV quote"}];
  $("#ch-b").insertAdjacentHTML("beforeend",'<div class="ch-wel"><img src="assets/uno-avatar-256.webp" alt="'+U(L({ar:"أونو",en:"Uno"}))+'"><b>'+B({ar:"أهلاً بيك في أونو",en:"Welcome to Uno"})+'</b><p>'+B({ar:"أنا أونو، مساعدك الذكي. اسألني عن خدماتنا أو منتجات المتجر أو أي مشكلة تقنية.",en:"I'm Uno, your smart assistant. Ask me about our services, store products or any tech problem."})+'</p><div class="cw-sug">'+S.map(function(q,i){return '<button type="button" data-w="'+i+'">'+B(q)+'</button>'}).join("")+'</div><small>'+B({ar:"المساعد متاح ٢٤ ساعة والرد فوري",en:"The assistant is available 24/7 and replies instantly"})+'</small></div>');
  $$("#ch-b .cw-sug button").forEach(function(b){b.onclick=function(){var w=+b.dataset.w,t=L(S[w]);user(t);setTimeout(function(){bot(w===0?{a:{ar:"تمام! املا نموذج طلب المشروع وقولنا فكرتك وفريقنا هيرد عليك. ولو حابب تتكلم مع حد دلوقتي، اضغط على الدعم المباشر تحت.",en:"Great! Fill in the project request form with your idea and our team will reply. If you would rather talk to someone now, use live support below."},links:[{t:bi("نموذج طلب مشروع","Project request form"),u:"index.html#request"}]}:brain(t))},300)}})}
function openChat(greetOnly,topic){
  if(!$("#chat"))return; $("#chat").classList.remove("out");$("#chat").hidden=false; chatOpen=true; $("#chat-fab").setAttribute("aria-expanded","true"); document.body.classList.add("chat-open"); vvFit(); $("#chat-fab").classList.add("hid");
  if(!chatInit){chatInit=true;welcome();quick();}
  if(topic){user(L({ar:"عايز أسأل عن: ",en:"I'd like to ask about: "})+topic);setTimeout(function(){bot(brain(topic))},300)}
  setTimeout(function(){$("#ch-i").focus();[150,400,800].forEach(function(t){setTimeout(vvFit,t)})},50);
}
function vvFit(){var v=window.visualViewport,c=$("#chat");if(!c)return;if(v){c.style.setProperty("--vvh",v.height+"px");if(window.matchMedia("(max-width:820px)").matches){c.style.transform="";c.style.bottom="auto";c.style.top=(v.offsetTop||0)+"px";c.style.height=v.height+"px"}else{c.style.top="";c.style.bottom="";c.style.height=""}var b=$("#ch-b");if(b)b.scrollTop=b.querySelector(".m")?b.scrollHeight:0}}
if(window.visualViewport){visualViewport.addEventListener("resize",function(){if(chatOpen)vvFit()});visualViewport.addEventListener("scroll",function(){if(chatOpen)vvFit()})}
function closeChat(){document.body.classList.remove("chat-open");$("#chat").style.removeProperty("--vvh");$("#chat").style.transform="";["top","bottom","height"].forEach(function(k){$("#chat").style[k]=""});chatOpen=false;$("#chat-fab").setAttribute("aria-expanded","false");$("#chat-fab").classList.remove("hid");try{$("#chat-fab").focus({preventScroll:true})}catch(e){}var _c=$("#chat");_c.classList.add("out");setTimeout(function(){if(!chatOpen){_c.hidden=true;_c.classList.remove("out")}},170)}
window.UNO_openChat=openChat;chatUI();
}
function css(href){if(document.querySelector('link[href^="'+href+'"]'))return;var l=document.createElement("link");l.rel="stylesheet";l.href=href;document.head.appendChild(l)}
css("assets/uno-chat-base.css?v=3");css("assets/chat-r1.css?v=6");
if(window.UNO&&window.UNO.chatbot)boot();
else{var s=document.createElement("script");s.src="assets/content.js?v=20261129c5";s.onload=boot;document.head.appendChild(s)}
})();
