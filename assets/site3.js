/* UNO public site, renderer for the u3 design. app.js hands it a helper bag (C, B, L, U, ...) and it
   returns markup for the shell (header, footer, phone tab bar) and for the pages home, services,
   projects, about and contact. Content still comes from window.UNO (assets/content.js / admin). */
(function(){
"use strict";
function u3rendered(){try{document.dispatchEvent(new CustomEvent("u3:render"))}catch(e){}}

var IC={
 sw:'<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>',
 net:'<circle cx="12" cy="5" r="2.2"/><circle cx="5" cy="19" r="2.2"/><circle cx="19" cy="19" r="2.2"/><path d="M12 7.2v4.3M12 11.5L6.3 17M12 11.5l5.7 5.5"/>',
 cam:'<path d="M3 8.5A2.5 2.5 0 015.5 6h7A2.5 2.5 0 0115 8.5v7a2.5 2.5 0 01-2.5 2.5h-7A2.5 2.5 0 013 15.5zM15 11l6-3.2v8.4L15 13z"/>',
 pc:'<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
 pos:'<rect x="4" y="3" width="16" height="7" rx="1.5"/><path d="M6 10l-1 11h14l-1-11M9 15h6"/>',
 des:'<path d="M12 3a9 9 0 100 18 2.2 2.2 0 002-3 2 2 0 012-2.7h1.2A2.8 2.8 0 0021 12.5 9 9 0 0012 3z"/><circle cx="7.5" cy="11.5" r="1.1"/><circle cx="10.5" cy="7.5" r="1.1"/><circle cx="15.5" cy="7.8" r="1.1"/>',
 prt:'<path d="M7 9V3h10v6M7 17H5a2 2 0 01-2-2v-4a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2h-2"/><rect x="7" y="14" width="10" height="7" rx="1"/>',
 cld:'<path d="M7 18a4.5 4.5 0 01-.6-8.96A6 6 0 0118 8.5 4.8 4.8 0 0117.5 18z"/>',
 chip:'<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3M10 10h4v4h-4z"/>',
 mkt:'<path d="M3 11v2a1 1 0 001 1h2l5 4V6L6 10H4a1 1 0 00-1 1zM15 9a4 4 0 010 6M18 6.5a8 8 0 010 11"/>',
 sup:'<path d="M4 14v-2a8 8 0 0116 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/><path d="M20 20c0 1.5-2 2-5 2"/>',
 tel:'<path d="M5 12a7 7 0 0114 0M8 12a4 4 0 018 0"/><circle cx="12" cy="12" r="1"/><path d="M12 13v8"/>',
 biz:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2M3 13h18"/>',
 arr:'<path d="M5 12h14M13 6l6 6-6 6"/>',
 wa:'<path d="M20 11.5a8 8 0 01-11.8 7L4 20l1.5-4.1A8 8 0 1120 11.5z"/><path d="M9 9c0 3 3 6 6 6l1.2-1.3-2-1-.9.7c-1-.4-2-1.4-2.4-2.4l.7-.9-1-2z"/>',
 ph:'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/>',
 ml:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
 pin:'<path d="M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
 ok:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
 spk:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
 home:'<path d="M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z"/>',
 grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 bag:'<path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 016 0v2"/>',
 tools:'<path d="M14.5 6.5a4 4 0 005 5L21 13l-8 8a2.1 2.1 0 01-3-3l8-8zM14.5 6.5a4 4 0 00-5.5-4l3 3-2 2-3-3a4 4 0 005 5.5"/>',
 more:'<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
 book:'<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19a2 2 0 012-2h13"/>',
 box:'<path d="M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
 shield:'<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
 search:'<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
 moon:'<path d="M20.5 14.5A8.5 8.5 0 119.5 3.5a7 7 0 0011 11z"/>'
};
function svg(k,c){return '<svg class="'+(c||"")+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(IC[k]||IC.info)+'</svg>'}
var SVCI=["sw","net","cam","pc","pos","des","prt","cld","chip","mkt","sup","tel","biz"];
var TOOLI={"💻":"pc","📱":"ph","📹":"cam","💾":"box","📶":"net","🔋":"chip","🛠":"tools","📝":"book"};

function T(){return window.UNO3_H}
var R={pages:{}};

/* ---------- shell ---------- */
var NAV=[
 ["services.html",{ar:"الخدمات",en:"Services"},"services"],
 ["projects.html",{ar:"أعمالنا",en:"Our work"},"projects"],
 ["store2-home.html",{ar:"المتجر",en:"Store"},"store"],
 ["tools.html",{ar:"الأدوات",en:"Tools"},"tools"],
 ["blog.html",{ar:"المدونة",en:"Blog"},"blog"],
 ["about.html",{ar:"من نحن",en:"About"},"about"],
 ["contact.html",{ar:"تواصل معنا",en:"Contact"},"contact"]
];
var PAGEKEY={team:"about",listing:"store",product:"store",cart:"store",checkout:"store",favorites:"store",confirm:"store"};
function navKey(P){return PAGEKEY[P]||P}
R.header=function(H){
  var B=H.B,L=H.L,C=H.C,P=navKey(H.PAGE);
  return '<div class="u3-hdr" role="banner"><div class="u3-w u3-hdr-in">'+
   '<a class="u3-logo" href="index.html" aria-label="'+H.U(L({ar:"أونو للخدمات التكنولوجية، الرئيسية",en:"Uno Technology Services, home"}))+'"><img src="'+H.U(C.images.logoHeader)+'" alt="" width="94" height="38"></a>'+
   '<nav class="u3-nav" aria-label="'+H.U(L({ar:"التنقل الرئيسي",en:"Main"}))+'">'+NAV.map(function(n){return '<a href="'+n[0]+'"'+(P===n[2]?' aria-current="page"':'')+'>'+B(n[1])+'</a>'}).join("")+'</nav>'+
   '<div class="u3-act"><a class="u3-btn" href="contact.html#request">'+B({ar:"ابدأ مشروعك",en:"Start a project"})+'</a>'+
   '<a class="u3-ib u3-acct" href="account.html" id="acct" aria-label="'+H.U(L({ar:"حسابي",en:"My account"}))+'">'+svg("user")+'</a>'+
   '<button class="u3-ib" id="theme" type="button" aria-label="'+H.U(L({ar:"تبديل الوضع الليلي",en:"Toggle dark mode"}))+'">'+svg("moon")+'</button>'+
   '<button class="u3-lang" id="lang" type="button" aria-label="Language / اللغة"><span class="ar">EN</span><span class="en">عربي</span></button></div></div></div>';
};
R.footer=function(H){
  var B=H.B,L=H.L,C=H.C,U=H.U,esc=H.esc,k=C.contact||{},intl=H.intl;
  var ct=[];
  if(k.phone)ct.push('<li><a href="tel:'+U(intl(k.phone))+'" dir="ltr">'+esc(k.phone)+'</a></li>');
  if(k.whatsapp)ct.push('<li><a href="https://wa.me/'+U(intl(k.whatsapp).replace("+",""))+'" target="_blank" rel="noopener">WhatsApp</a></li>');
  if(k.email)ct.push('<li><a href="mailto:'+U(k.email)+'" dir="ltr">'+esc(k.email)+'</a></li>');
  if(k.address&&(k.address.ar||k.address.en))ct.push('<li class="addr">'+B(k.address)+'</li>');
  var sv=(C.services||[]).slice(0,7).map(function(x,i){return '<li><a href="services.html#svc-'+i+'">'+B(x.t)+'</a></li>'}).join("");
  var lk=function(h,t,pol){return '<li><a href="'+h+'"'+(pol?' data-pol="'+pol+'" style="display:none"':'')+'>'+B(t)+'</a></li>'};
  return '<div class="u3-ft" role="contentinfo"><div class="u3-w"><div class="u3-ft-in">'+
   '<div class="u3-ft-brand"><img src="'+U(C.images.logoHeader)+'" alt="'+U(C.site.name.en)+'" width="110" height="44"><p>'+B(C.footer.text)+'</p><div class="u3-soc">'+H.socials("")+'</div></div>'+
   '<div><h4>'+B({ar:"خدماتنا",en:"Services"})+'</h4><ul>'+sv+'<li><a href="services.html">'+B({ar:"كل الخدمات",en:"All services"})+'</a></li></ul></div>'+
   '<div><h4>'+B({ar:"الموقع",en:"Site"})+'</h4><ul>'+
     lk("index.html",{ar:"الرئيسية",en:"Home"})+lk("projects.html",{ar:"أعمالنا",en:"Our work"})+lk("store2-home.html",{ar:"المتجر",en:"Store"})+lk("tools.html",{ar:"الأدوات",en:"Tools"})+lk("blog.html",{ar:"المدونة",en:"Blog"})+lk("about.html",{ar:"من نحن",en:"About"})+lk("team.html",{ar:"فريق القيادة",en:"Leadership"})+lk("account.html",{ar:"حسابي",en:"My account"})+lk("order-tracking.html",{ar:"تتبع الطلب",en:"Track an order"})+lk("privacy.html",{ar:"سياسة الخصوصية",en:"Privacy policy"})+lk("policies.html",{ar:"سياسات المتجر",en:"Store policies"},"policies")+lk("returns.html",{ar:"الاسترجاع",en:"Returns"},"returns")+lk("warranty.html",{ar:"الضمان",en:"Warranty"},"warranty")+
   '</ul></div>'+
   '<div><h4>'+B({ar:"تواصل معنا",en:"Contact"})+'</h4><ul>'+ct.join("")+'<li><a href="contact.html#request">'+B({ar:"أرسل طلبك",en:"Send a request"})+'</a></li></ul></div></div>'+
   '<div class="u3-ft-bar"><span>\u00A9 <span id="yr"></span> '+B(C.site.name)+'</span><button type="button" id="totop">'+B({ar:"للأعلى",en:"Back to top"})+' \u2191</button></div></div></div>';
};
R.tabs=function(H){
  var B=H.B,L=H.L,P=navKey(H.PAGE);
  var T5=[["index.html","home",{ar:"الرئيسية",en:"Home"},"home"],["services.html","grid",{ar:"الخدمات",en:"Services"},"services"],["store2-home.html","bag",{ar:"المتجر",en:"Store"},"store"],["tools.html","tools",{ar:"الأدوات",en:"Tools"},"tools"]];
  var more=[["projects.html","box",{ar:"أعمالنا",en:"Our work"}],["blog.html","book",{ar:"المدونة",en:"Blog"}],["about.html","info",{ar:"من نحن",en:"About"}],["contact.html","ml",{ar:"تواصل معنا",en:"Contact"}],["account.html","user",{ar:"حسابي",en:"My account"}],["order-tracking.html","search",{ar:"تتبع الطلب",en:"Track an order"}],["privacy.html","shield",{ar:"الخصوصية",en:"Privacy"}],["team.html","user",{ar:"فريق القيادة",en:"Leadership"}]];
  var moreOn=(P==="projects"||P==="blog"||P==="about"||P==="contact"||P==="account"||P==="privacy");
  var html='<nav class="u3-tabs" aria-label="'+H.U(L({ar:"التنقل في التطبيق",en:"App navigation"}))+'">'+T5.map(function(t){var on=(P===t[3]||(t[3]==="home"&&H.PAGE==="home"));return '<a href="'+t[0]+'"'+(on?' aria-current="page"':'')+'>'+svg(t[1])+'<span>'+B(t[2])+'</span></a>'}).join("")+
   '<button type="button" id="u3-more"'+(moreOn?' aria-current="page"':'')+' aria-haspopup="dialog">'+svg("more")+'<span>'+B({ar:"المزيد",en:"More"})+'</span></button></nav>'+
   '<div class="u3-sheet" id="u3-sheet" role="dialog" aria-modal="true" aria-label="'+H.U(L({ar:"المزيد",en:"More"}))+'"><div class="u3-sheet-bg" id="u3-sheet-bg"></div><div class="u3-sheet-box"><div class="u3-sheet-grid">'+
   more.map(function(m){return '<a href="'+m[0]+'">'+svg(m[1])+'<span>'+B(m[2])+'</span></a>'}).join("")+'</div></div></div>';
  return html;
};
R.shellInit=function(H){
  document.documentElement.classList.add("u3-anim");
  document.body.insertAdjacentHTML("beforeend",R.tabs(H));
  var sh=document.getElementById("u3-sheet"),mo=document.getElementById("u3-more");
  if(mo){mo.onclick=function(){sh.classList.add("open");document.body.style.overflow="hidden"};
    var cl=function(){sh.classList.remove("open");document.body.style.overflow=""};
    document.getElementById("u3-sheet-bg").onclick=cl;sh.onclick=function(e){if(e.target.closest("a"))cl()};
    document.addEventListener("keydown",function(e){if(e.key==="Escape")cl()})}
};

/* ---------- helpers ---------- */
function head(H,eyebrow,title,sub,more){
  return '<div class="u3-head rv"><div>'+(eyebrow?'<span class="u3-eyebrow">'+H.B(eyebrow)+'</span>':'')+'<h2 class="u3-h2">'+H.B(title)+'</h2>'+(sub?'<p class="u3-lead">'+H.B(sub)+'</p>':'')+'</div>'+(more?'<a class="u3-link" href="'+more[0]+'">'+H.B(more[1])+svg("arr","u3-arr")+'</a>':'')+'</div>';
}
function phero(H,crumb,title,sub,pose){
  return '<div class="u3-phero"><div class="u3-w u3-phero-in"><div><div class="u3-crumb"><a href="index.html">'+H.B({ar:"الرئيسية",en:"Home"})+'</a><span aria-hidden="true">/</span><span>'+H.B(crumb)+'</span></div><h1>'+H.B(title)+'</h1><p>'+H.B(sub)+'</p></div><img class="u3-phero-bot" src="assets/uno-pose-'+(pose||"thumbs")+'.webp" alt="" width="220" height="288"></div></div>';
}
function svcCard(H,s,i,big,link){
  var poseBy={sw:"laptop",pc:"laptop",cam:"shield"};  /* art follows what the card is, never its position */
  var items=(s.items||[]).slice(0,big?4:3).map(function(x){return '<li>'+H.B(x)+'</li>'}).join("");
  return '<a class="u3-svc rv'+(big?' big':'')+'" href="'+link+'"><span class="u3-ico">'+svg(SVCI[i]||"info")+'</span><h3>'+H.B(s.t)+'</h3><ul>'+items+'</ul><span class="u3-link">'+H.B({ar:"التفاصيل",en:"Details"})+svg("arr","u3-arr")+'</span>'+(big&&poseBy[SVCI[i]]?'<img class="u3-pose" src="assets/uno-pose-'+poseBy[SVCI[i]]+'.webp" alt="" loading="lazy" width="150" height="196">':'')+'</a>';
}
function finalCta(H,title,text){
  var k=H.C.contact||{},wa=k.whatsapp?'https://wa.me/'+H.U(H.intl(k.whatsapp).replace("+","")):"";
  return '<section class="u3-sec"><div class="u3-w"><div class="u3-final rv"><div><h2>'+H.B(title)+'</h2><p>'+H.B(text)+'</p><div class="u3-cta"><a class="u3-btn u3-btn--white u3-btn--lg" href="contact.html#request">'+H.B({ar:"ابدأ مشروعك",en:"Start your project"})+'</a>'+(wa?'<a class="u3-btn u3-btn--line u3-btn--lg" href="'+wa+'" target="_blank" rel="noopener">'+svg("wa")+'WhatsApp</a>':'')+'</div></div><img src="assets/uno-pose-thumbs.webp" alt="'+H.U(H.L({ar:"روبوت أونو",en:"Uno robot"}))+'" width="220" height="371" loading="lazy"></div></div></section>';
}
function postCard(H,p){
  var C=H.C,cat=(C.blog.cats.filter(function(c){return c.id===p.cat})[0])||{};
  return '<a class="u3-post rv" href="blog-'+H.U(p.slug)+'.html"><div class="u3-post-img">'+(p.img?'<img src="'+H.U(p.img)+'" alt="" loading="lazy" width="640" height="360">':svg("book"))+'</div><div class="u3-post-b"><small>'+H.B(cat.t||"")+'</small><h3>'+H.B(p.title)+'</h3><p>'+H.B(p.summary)+'</p><span class="u3-link">'+H.B(C.blog.readMore)+svg("arr","u3-arr")+'</span></div></a>';
}
function reveal(H){H.reveal();setTimeout(function(){[].forEach.call(document.querySelectorAll(".rv:not(.in)"),function(e){var r=e.getBoundingClientRect();if(r.top<innerHeight*1.2)e.classList.add("in")})},900);setTimeout(function(){[].forEach.call(document.querySelectorAll(".rv:not(.in)"),function(e){e.classList.add("in")})},4000)}

/* old in-page links from the single-page days */
function legacyRedirect(){
  var hsh=location.hash||"";if(/^#svc-\d+$/.test(hsh)&&H.PAGE==="home"){location.replace("services.html"+hsh);return true}var map={"#services":"services.html","#request":"contact.html#request","#contact":"contact.html","#about":"about.html","#portfolio":"projects.html","#faq":"contact.html#faq","#founder":"team.html"};
  if(/^#project\//.test(hsh)){location.replace("projects.html"+hsh);return true}
  if(map[hsh]){location.replace(map[hsh]);return true}
  return false;
}

/* ---------- HOME ---------- */
R.pages.home=function(H){
  if(legacyRedirect())return;
  var C=H.C,S=C.site,B=H.B,L=H.L,x=C.sections,o="";
  var chip=function(cls,ic,t){return '<span class="u3-chip '+cls+'"><i>'+svg(ic)+'</i>'+B(t)+'</span>'};
  o+='<section class="u3-hero"><div class="u3-w u3-hero-in"><div><span class="u3-eyebrow">'+B({ar:"أونو للخدمات التكنولوجية \u00B7 جمهورية مصر العربية",en:"Uno Technology Services \u00B7 Arab Republic of Egypt"})+'</span><h1>'+B(S.heroTitle,true)+'</h1><p class="u3-sub">'+B(S.heroText)+'</p><div class="u3-cta"><a class="u3-btn u3-btn--lg" href="contact.html#request">'+B(S.heroBtn1)+svg("arr","u3-arr")+'</a><a class="u3-btn u3-btn--ghost u3-btn--lg" href="services.html">'+B(S.heroBtn2)+'</a></div>'+
   '<ul class="u3-trust"><li>'+svg("ok")+B({ar:(C.services||[]).length+" تخصصًا تحت سقف واحد",en:(C.services||[]).length+" specialties under one roof"})+'</li><li>'+svg("ok")+B({ar:"دعم فني وعقود صيانة",en:"Support and maintenance plans"})+'</li><li>'+svg("ok")+B({ar:"عربي وإنجليزي",en:"Arabic and English"})+'</li></ul></div>'+
   '<div class="u3-stage" aria-hidden="false"><i class="u3-ring r2"></i><i class="u3-ring r1"></i><div class="u3-core"></div><div class="u3-bot"><img src="assets/uno-pose-support.webp" alt="'+H.U(L({ar:"أونو، روبوت الشركة",en:"Uno, the company robot"}))+'" width="332" height="560" fetchpriority="high"></div>'+
   chip("c1","cam",{ar:"كاميرات مراقبة",en:"CCTV"})+chip("c2","net",{ar:"شبكات",en:"Networking"})+chip("c3","sw",{ar:"برمجيات",en:"Software"})+chip("c4","pos",{ar:"نقاط بيع",en:"POS"})+'</div></div></section>';

  /* what we do */
  var pick=[0,1,2,3,4,5];
  o+='<section class="u3-sec"><div class="u3-w">'+head(H,{ar:"ماذا نقدم",en:"What we do"},x.services.t,x.services.d,["services.html",{ar:"كل الخدمات",en:"All services"}])+
   '<div class="u3-bento">'+pick.map(function(i,n){var s=C.services[i];if(!s)return"";return svcCard(H,s,i,n===0||n===5,"services.html#svc-"+i)}).join("")+'</div></div></section>';

  /* robot guide */
  o+='<section class="u3-sec u3-sec--alt" style="padding-block:clamp(40px,6vw,72px)"><div class="u3-w"><div class="u3-guide rv"><img src="assets/uno-pose-bulb.webp" alt="" width="190" height="248" loading="lazy"><div><span class="u3-eyebrow">'+B(x.mascot.t)+'</span><h3>'+B({ar:"اسأل أونو أي سؤال تقني",en:"Ask Uno any tech question"})+'</h3><p>'+B({ar:"أونو هو الروبوت اللي بيمثل الشركة. يجاوب عن الخدمات والمتجر والأعطال، وتقدر تكلّم حد من الفريق في أي وقت.",en:"Uno is the robot that represents the company. It answers about services, the store and common faults, and you can reach a person from the team at any time."})+'</p><div class="u3-sugg"><button type="button" data-u3-ask="">'+B({ar:"ابدأ محادثة",en:"Start a chat"})+'</button><button type="button" data-u3-ask="'+H.U(L({ar:"عايز أبدأ مشروع",en:"I want to start a project"}))+'">'+B({ar:"عايز أبدأ مشروع",en:"Start a project"})+'</button><button type="button" data-u3-ask="'+H.U(L({ar:"محتاج عرض سعر كاميرات",en:"I need a CCTV quote"}))+'">'+B({ar:"عرض سعر كاميرات",en:"CCTV quote"})+'</button></div></div></div></div></section>';

  /* tools */
  var tc=(C.toolCards||[]).slice(0,4);
  o+='<section class="u3-sec"><div class="u3-w">'+head(H,{ar:"أدوات مجانية",en:"Free tools"},x.tools.t,x.tools.d,["tools.html",{ar:"كل الأدوات",en:"All tools"}])+
   '<div class="u3-tools">'+tc.map(function(t){return '<a class="u3-tool rv" href="'+H.U(t.link)+'"><span class="u3-ico">'+svg(TOOLI[String(t.icon||"").replace(/\uFE0F/g,"")]||"tools")+'</span><h3>'+B(t.t)+'</h3><p>'+B(t.d)+'</p><span class="u3-link">'+B(t.btn)+svg("arr","u3-arr")+'</span></a>'}).join("")+'</div></div></section>';

  /* store */
  o+='<section class="u3-sec u3-sec--alt"><div class="u3-w"><div class="u3-store rv"><div><span class="u3-eyebrow">'+B({ar:"المتجر الإلكتروني",en:"Online store"})+'</span><h2 class="u3-h2">'+B({ar:"منتجات تقنية بطلب بسيط",en:"Tech products, simple ordering"})+'</h2><p class="u3-lead">'+B({ar:"تصفح المنتجات واطلب بدون ما تعمل حساب. الدفع عند الاستلام وتقدر تتابع طلبك برقمه.",en:"Browse and order without creating an account. Pay on delivery, and follow your order by its number."})+'</p><ul><li><i>'+svg("ok")+'</i>'+B({ar:"اطلب كضيف بدون تسجيل",en:"Order as a guest"})+'</li><li><i>'+svg("ok")+'</i>'+B({ar:"الدفع عند الاستلام",en:"Pay on delivery"})+'</li><li><i>'+svg("ok")+'</i>'+B({ar:"تتبع الطلب برقمه",en:"Track by order number"})+'</li></ul><div class="u3-cta"><a class="u3-btn" href="store2-home.html">'+B({ar:"ادخل المتجر",en:"Open the store"})+svg("arr","u3-arr")+'</a><a class="u3-btn u3-btn--ghost" href="order-tracking.html">'+B({ar:"تتبع طلب",en:"Track an order"})+'</a></div></div><div class="u3-store-art"><img src="assets/uno-pose-thumbs.webp" alt="" width="260" height="438" loading="lazy"></div></div><div class="u3-offers" id="ogrid" hidden></div></div></section>';

  /* how */
  var HW=C.how||{steps:[]};
  o+='<section class="u3-sec" id="how"><div class="u3-w">'+head(H,{ar:"طريقتنا",en:"Our way"},x.how.t||x.how,HW.d)+'<ol class="u3-steps">'+HW.steps.map(function(st,i){return '<li class="u3-step rv"><b class="n u3-nums">'+(i+1)+'</b><h3>'+B(st.t)+'</h3><p>'+B(st.d)+'</p></li>'}).join("")+'</ol></div></section>';

  /* blog */
  var posts=C.blog.posts.filter(function(p){return p.published!==false}).slice(0,3);
  o+='<section class="u3-sec u3-sec--alt"><div class="u3-w">'+head(H,{ar:"المدونة",en:"Blog"},x.blog.t,x.blog.d,["blog.html",C.blog.all])+'<div class="u3-posts">'+posts.map(function(p){return postCard(H,p)}).join("")+'</div></div></section>';

  o+=finalCta(H,x.contact.t,x.contact.d);
  o+='<div class="us-slot" data-uno-slot="home_top"></div>';
  document.getElementById("app").innerHTML=o;u3rendered();
  guideBtns(H);offers(H);reveal(H);
};
function guideBtns(H){[].forEach.call(document.querySelectorAll("[data-u3-ask]"),function(b){b.onclick=function(){var t=b.getAttribute("data-u3-ask");if(window.UNO_openChat)t?window.UNO_openChat(true,t):window.UNO_openChat()}})}
function offers(H){
  var cfg=window.UNO_CFG;if(!cfg||!cfg.url||!window.fetch)return;var h=H.h,B=H.B,esc=H.esc,U=H.U;
  fetch(cfg.url+"/rest/v1/products?select=id,name_ar,name_en,price,old_price,images,is_demo&active=eq.true&old_price=not.is.null&order=created_at.desc&limit=4",{headers:{apikey:cfg.key,Authorization:"Bearer "+cfg.key}}).then(function(r){return r.json()}).then(function(ps){
    ps=(ps||[]).filter(function(p){return p.old_price&&Number(p.old_price)>Number(p.price)});var g=document.getElementById("ogrid");if(!ps.length||!g)return;
    g.innerHTML=ps.map(function(p){var pc=Math.round((1-p.price/p.old_price)*100),nm=h.lang==="en"?(p.name_en||p.name_ar):(p.name_ar||p.name_en),im=(p.images&&p.images[0])||"assets/pimg-acc.svg",cur=h.lang==="en"?"EGP":"ج.م",fm=function(n){return Number(n).toLocaleString("en-US")+" "+cur};
      return '<a class="u3-offer" href="store2-home.html"><em>-'+pc+'%</em><img loading="lazy" alt="'+esc(nm)+'" src="'+U(im)+'" width="240" height="240"><b>'+esc(nm)+'</b><span class="u3-nums">'+fm(p.price)+'<s>'+fm(p.old_price)+'</s></span></a>'}).join("");g.hidden=false}).catch(function(){})}

/* ---------- SERVICES ---------- */
R.pages.services=function(H){
  var C=H.C,B=H.B,x=C.sections,o="";
  o+=phero(H,x.services.t,x.services.t,x.services.d,"wrench");
  o+='<section class="u3-sec" style="padding-top:clamp(28px,4vw,48px)"><div class="u3-w"><div class="u3-filter" role="group" aria-label="'+H.U(H.L({ar:"تصفية الخدمات",en:"Filter services"}))+'"><button class="u3-pill" type="button" data-f="all" aria-pressed="true">'+B(C.serviceAll)+'</button>'+C.serviceCats.map(function(c){return '<button class="u3-pill" type="button" data-f="'+H.U(c.id)+'" aria-pressed="false">'+B(c.t)+'</button>'}).join("")+'</div><div class="u3-svc-grid">'+
   C.services.map(function(s,i){
     var items=(s.items||[]).map(function(t){return '<li>'+B(t)+'</li>'}).join("");
     return '<article class="u3-svc rv" id="svc-'+i+'" data-c="'+H.U(s.cat)+'"><span class="u3-ico">'+svg(SVCI[i]||"info")+'</span><h3>'+B(s.t)+'</h3><ul>'+items+'</ul><a class="u3-link" href="contact.html?svc='+encodeURIComponent(s.t.en)+'#request">'+B({ar:"اطلب هذه الخدمة",en:"Request this service"})+svg("arr","u3-arr")+'</a></article>'}).join("")+'</div></div></section>';
  var HW=C.how||{steps:[]};
  o+='<section class="u3-sec u3-sec--alt" id="how"><div class="u3-w">'+head(H,{ar:"طريقتنا",en:"Our way"},x.how.t||x.how,HW.d)+'<ol class="u3-steps">'+HW.steps.map(function(st,i){return '<li class="u3-step rv"><b class="n u3-nums">'+(i+1)+'</b><h3>'+B(st.t)+'</h3><p>'+B(st.d)+'</p></li>'}).join("")+'</ol></div></section>';
  o+=finalCta(H,x.contact.t,x.contact.d);
  document.getElementById("app").innerHTML=o;u3rendered();
  [].forEach.call(document.querySelectorAll(".u3-pill"),function(p){p.onclick=function(){[].forEach.call(document.querySelectorAll(".u3-pill"),function(y){y.setAttribute("aria-pressed","false")});p.setAttribute("aria-pressed","true");var f=p.dataset.f;[].forEach.call(document.querySelectorAll(".u3-svc-grid .u3-svc"),function(c){c.hidden=!(f==="all"||c.dataset.c===f)})}});
  reveal(H);
  if(location.hash&&/^#svc-\d+$/.test(location.hash)){var e=document.querySelector(location.hash);if(e)setTimeout(function(){e.scrollIntoView({block:"center"});e.style.borderColor="var(--o)"},300)}
  document.title=H.L(x.services.t)+" | "+H.L(C.site.name);
};

/* ---------- PROJECTS ---------- */
R.pages.projects=function(H){
  if(/^#project\//.test(location.hash)){}
  var C=H.C,B=H.B,x=C.sections,o="";H.normPort();
  o+=phero(H,x.portfolio.t,x.portfolio.t,x.portfolio.d,"laptop");
  o+='<section class="u3-sec" style="padding-top:clamp(28px,4vw,48px)"><div class="u3-w"><div class="u3-note">'+svg("info")+'<span>'+B({ar:"الصور المعروضة توضيحية وليست من مشاريع عملاء فعلية. هنضيف صور مشاريعنا الحقيقية قريبًا.",en:"The images shown are illustrative, not from real client projects. Real project photos are coming soon."})+'</span></div><div class="u3-proj">'+
   C.portfolio.map(function(p){return '<a class="u3-pj rv" href="#project/'+H.U(p.slug||"")+'"><div class="u3-pj-img">'+(p.img?'<img src="'+H.U(p.img)+'" alt="'+H.U(H.L(p.t))+'" loading="lazy" width="600" height="450"><em>'+B(C.portfolioSample||{ar:"",en:""})+'</em>':'')+'</div><div class="u3-pj-b"><h3>'+B(p.t)+'</h3>'+(p.d&&(p.d.ar||p.d.en)?'<p>'+B(p.d)+'</p>':'')+'<span class="u3-link">'+B({ar:"التفاصيل",en:"View details"})+svg("arr","u3-arr")+'</span></div></a>'}).join("")+'</div></div></section>';
  o+=finalCta(H,{ar:"عندك مشروع مشابه؟",en:"Have a similar project?"},{ar:"قولنا فكرتك ونرجع لك بالحل المناسب.",en:"Tell us your idea and we will come back with the right solution."});
  document.getElementById("app").innerHTML=o;u3rendered();reveal(H);
  document.title=H.L(x.portfolio.t)+" | "+H.L(C.site.name);
  if(/^#project\//.test(location.hash))H.projRoute();
};

/* ---------- ABOUT ---------- */
function leadership(H,box){
  var C=H.C,B=H.B,esc=H.esc,U=H.U;
  function ini(n){return esc(String(n||"?").trim().charAt(0).toUpperCase())}
  function card(m){var nm=B({ar:m.name_ar||m.name_en,en:m.name_en||m.name_ar}),ti=(m.title_ar||m.title_en)?B({ar:m.title_ar||m.title_en,en:m.title_en||m.title_ar}):"",sp=(m.specialty_ar||m.specialty_en)?B({ar:m.specialty_ar||m.specialty_en,en:m.specialty_en||m.specialty_ar}):"";
    var ph=m.photo_url?'<img src="'+U(m.photo_url)+'" alt="'+esc(m.name_en||m.name_ar)+'" width="240" height="300" loading="lazy" decoding="async">':'<span class="ph" aria-hidden="true">'+ini(m.name_ar||m.name_en)+'</span>';
    return '<article class="rv in">'+ph+'<div class="t"><h4>'+nm+'</h4>'+(ti?'<b>'+ti+'</b>':'')+(sp?'<p>'+sp+'</p>':'')+'</div></article>'}
  function show(list){if(!list||!list.length){box.hidden=true;return}box.innerHTML=list.map(card).join("");box.hidden=false}
  function fb(){var F=C.founder;if(F)show([{name_ar:F.name.ar,name_en:F.name.en,title_ar:F.role.ar,title_en:F.role.en,specialty_ar:F.cap.ar,specialty_en:F.cap.en,photo_url:F.img}])}
  var c=window.UNO_CFG;if(!c||!c.url||!window.fetch){fb();return}
  fetch(c.url+"/rest/v1/rpc/site_team_list",{method:"POST",headers:{"Content-Type":"application/json",apikey:c.key,Authorization:"Bearer "+c.key},body:"{}"}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(j){if(!Array.isArray(j))throw 0;show(j)}).catch(fb);
}
R.pages.about=function(H){
  var C=H.C,B=H.B,S=C.site,x=C.sections,o="";
  o+=phero(H,x.about.t,x.about.t,{ar:"شركة تقنية في جمهورية مصر العربية. نبني ونركّب ونصلّح ونصمّم.",en:"A technology company in Egypt. We build, install, repair and design."},"thumbs");
  o+='<section class="u3-sec"><div class="u3-w"><div class="u3-story"><div class="u3-story-art rv"><img src="assets/uno-pose-laptop.webp" alt="'+H.U(H.L({ar:"روبوت أونو",en:"Uno robot"}))+'" width="340" height="496" loading="lazy"></div><div class="rv"><span class="u3-eyebrow">'+B(x.about.t)+'</span><h2 class="u3-h2">'+B(S.name)+'</h2><p>'+B(S.about1)+'</p><p>'+B(S.about2)+'</p></div></div><div class="u3-why">'+C.why.map(function(w){return '<div class="rv">'+(w.img?'<img src="'+H.U(w.img)+'" alt="" loading="lazy" width="84" height="84">':'')+'<div><b>'+B(w.t)+'</b><span>'+B(w.d)+'</span></div></div>'}).join("")+'</div></div></section>';
  o+='<section class="u3-sec u3-sec--alt"><div class="u3-w">'+head(H,{ar:"الوجه اللطيف للعلامة",en:"The friendly face"},x.mascot.t,x.mascot.d)+'<div class="u3-poses">'+(C.poses||[]).slice(0,6).map(function(p){return '<div class="rv"><img src="'+H.U(p)+'" alt="" loading="lazy" width="120" height="120"></div>'}).join("")+'</div></div></section>';
  o+='<section class="u3-sec" id="leadership"><div class="u3-w">'+head(H,{ar:"الفريق",en:"The team"},x.founder,null)+'<div class="u3-lead" id="u3-lead" hidden></div></div></section>';
  o+='<section class="u3-sec u3-sec--alt u3-ptn" id="ptn" hidden></section>';
  o+=finalCta(H,x.contact.t,x.contact.d);
  document.getElementById("app").innerHTML=o;u3rendered();
  leadership(H,document.getElementById("u3-lead"));H.ptnLoad();reveal(H);
  document.title=H.L(x.about.t)+" | "+H.L(S.name);
};
R.pages.team=function(H){
  var C=H.C,B=H.B,x=C.sections,o="";
  o+=phero(H,x.founder,x.founder,{ar:"الناس اللي بتقود أونو.",en:"The people leading Uno."},"thumbs");
  o+='<section class="u3-sec"><div class="u3-w"><div class="u3-lead" id="u3-lead" hidden></div></div></section>';
  document.getElementById("app").innerHTML=o;u3rendered();leadership(H,document.getElementById("u3-lead"));reveal(H);
  document.title=H.L(x.founder)+" | "+H.L(C.site.name);
};

/* ---------- CONTACT ---------- */
R.pages.contact=function(H){
  var C=H.C,B=H.B,L=H.L,x=C.sections,k=C.contact||{},F=C.form||{},U=H.U,esc=H.esc,intl=H.intl,o="";
  var q=new URLSearchParams(location.search),preSvc=q.get("svc")||"",preMsg=q.get("msg")||"";
  o+=phero(H,x.contact.t,x.contact.t,x.contact.d,"support");
  var ways=[];
  if(k.whatsapp)ways.push('<a class="u3-way wa" href="https://wa.me/'+U(intl(k.whatsapp).replace("+",""))+'" target="_blank" rel="noopener"><i>'+svg("wa")+'</i><span><small>WhatsApp</small><b dir="ltr">'+esc(k.whatsapp)+'</b></span></a>');
  if(k.phone)ways.push('<a class="u3-way" href="tel:'+U(intl(k.phone))+'"><i>'+svg("ph")+'</i><span><small>'+B({ar:"اتصل بنا",en:"Call us"})+'</small><b dir="ltr">'+esc(k.phone)+'</b></span></a>');
  if(k.email)ways.push('<a class="u3-way" href="mailto:'+U(k.email)+'"><i>'+svg("ml")+'</i><span><small>'+B({ar:"البريد الإلكتروني",en:"Email"})+'</small><b dir="ltr">'+esc(k.email)+'</b></span></a>');
  if(k.address&&(k.address.ar||k.address.en))ways.push('<div class="u3-way"><i>'+svg("pin")+'</i><span><small>'+B({ar:"العنوان",en:"Address"})+'</small><b>'+B(k.address)+'</b></span></div>');
  o+='<section class="u3-sec" style="padding-top:clamp(28px,4vw,48px)" id="request"><div class="u3-w u3-contact"><form id="rq" class="u3-form rv" novalidate><h2>'+B(x.request.t||x.request)+'</h2>'+
   '<div class="row"><label class="u3-fld">'+B(F.name)+'<input name="name" required maxlength="80" autocomplete="name"></label><label class="u3-fld">'+B(F.phone)+'<input name="phone" type="tel" required maxlength="30" inputmode="tel" dir="ltr" autocomplete="tel" pattern="[0-9+\\(٠-٩][0-9 +\\-\\(\\)٠-٩]{6,19}"></label></div>'+
   '<label class="u3-fld">'+B(F.service)+'<select name="service">'+C.services.map(function(sv){return '<option value="'+U(sv.t.en)+'" data-ar="'+U(sv.t.ar)+'" data-en="'+U(sv.t.en)+'">'+esc(L(sv.t))+'</option>'}).join("")+'<option value="Other" data-ar="'+U(F.other.ar)+'" data-en="'+U(F.other.en)+'">'+esc(L(F.other))+'</option></select></label>'+
   '<label class="u3-fld">'+B(F.msg)+'<textarea name="msg" rows="4" maxlength="800"></textarea></label>'+
   '<div class="u3-cta" style="margin:0"><button class="u3-btn u3-btn--lg" type="submit">'+B(F.send)+'</button><a class="u3-btn u3-btn--ghost u3-btn--lg" id="rq-wa" target="_blank" rel="noopener" href="#">'+svg("wa")+B(F.wa)+'</a></div><p id="rq-st" class="u3-status" role="status"></p></form>'+
   '<div class="u3-ways rv">'+ways.join("")+'<div class="u3-soc">'+H.socials("")+'</div></div></div></section>';
  o+='<section class="u3-sec u3-sec--alt" id="faq"><div class="u3-w">'+head(H,{ar:"قبل ما تسأل",en:"Before you ask"},x.faq.t||x.faq,null)+'<div class="u3-faq">'+(C.faq||[]).map(function(f){return '<details class="rv"><summary>'+B(f.q)+'</summary><p>'+B(f.a)+'</p></details>'}).join("")+'</div></div></section>';
  document.getElementById("app").innerHTML=o;u3rendered();
  var f=document.getElementById("rq"),cfg=window.UNO_CFG;
  if(preSvc){var sel=f.querySelector("select[name=service]");if(sel)sel.value=preSvc}
  if(preMsg){f.querySelector("textarea").value=preMsg}
  function txt(){var d=new FormData(f);var so=f.querySelector("select[name=service]"),sl=so&&so.selectedOptions[0]?so.selectedOptions[0].textContent:d.get("service");return L(F.wamsg)+" "+sl+(d.get("msg")?"\n"+d.get("msg"):"")+"\n"+(d.get("name")||"")+" "+(d.get("phone")||"")}
  function wa(){var n=intl(k.whatsapp||k.phone).replace("+","");return "https://wa.me/"+n+"?text="+encodeURIComponent(txt())}
  var a=document.getElementById("rq-wa");try{a.href=wa()}catch(e){}a.onclick=function(){a.href=wa()};
  f.onsubmit=function(e){e.preventDefault();var st=document.getElementById("rq-st"),d=new FormData(f);
    if(!d.get("name").trim()||!d.get("phone").trim()){st.textContent=L({ar:"اكتب الاسم ورقم التليفون.",en:"Please enter your name and phone."});return}var ph=d.get("phone").trim();if(/[A-Za-z\u0621-\u064A]/.test(ph)){st.textContent=L({ar:"رقم التليفون لازم أرقام بس، مثلا 01012345678.",en:"That phone number needs to be digits, e.g. 01012345678."});return}
    st.textContent="...";
    fetch(cfg.url+"/rest/v1/requests",{method:"POST",headers:{apikey:cfg.key,"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({name:d.get("name").trim(),phone:d.get("phone").trim(),service:d.get("service"),message:(d.get("msg")||"").trim(),lang:H.h.lang})}).then(function(r){if(!r.ok)throw 0;st.textContent=L(F.ok);f.reset()}).catch(function(){st.textContent=L(F.err)})};
  reveal(H);
  document.title=H.L(x.contact.t)+" | "+H.L(C.site.name);
  if(location.hash==="#request"||location.hash==="#faq"){var t=document.querySelector(location.hash);if(t)setTimeout(function(){t.scrollIntoView()},120)}
};

window.UNO3_R=R;
})();
