/* pos-fix v1: labels only (aria-label and tooltip) for icon-only header buttons. No logic. */
(function(){function ar(){var i=document.getElementById("searchInput");if(i&&i.placeholder)return !/[A-Za-z]/.test(i.placeholder);return document.documentElement.lang!=="en"}
function lab(sel,a,e){var n=document.querySelector(sel);if(!n)return;var t=ar()?a:e;n.setAttribute("aria-label",t);n.setAttribute("title",t)}
function run(){var tp=document.getElementById("tourPill");if(tp)tp.setAttribute("data-l",ar()?"ar":"en");lab("#connPill","حالة الاتصال","Connection status");lab("#tourPill","جولة تعريفية","Quick tour");lab("#shiftPill","الوردية","Shift");lab(".cart-close","إغلاق الفاتورة","Close invoice");lab(".mb-info","فتح الفاتورة","Open invoice");lab(".icon-btn[data-id=help]","المساعدة","Help");lab("#rail","فئات الأصناف","Item categories");lab("#searchInput","بحث عن صنف","Search items");document.querySelectorAll("[class*=uno-bot],[id*=unoBot],[id*=uno-bot]").forEach(function(b){if(b.tagName==="BUTTON"&&!b.getAttribute("aria-label")){b.setAttribute("aria-label",ar()?"مساعد أونو":"Uno assistant");b.title=b.getAttribute("aria-label")}})}
var t;new MutationObserver(function(){clearTimeout(t);t=setTimeout(run,200)}).observe(document.documentElement,{childList:true,subtree:true,attributes:false});run()})();
/* v6: tag tiles with their category (pos-live puts "X|Category" in .mono, the till shows only the first letter) */
(function(){var K=[[/network|شبك/i,"net"],[/cctv|camera|كاميرا|مراقبة/i,"cctv"],[/point of sale|نقاط/i,"pos"],[/accessor|إكسسوار|اكسسوار/i,"acc"],[/print|طباع/i,"prn"]];
function tag(){document.querySelectorAll(".tile .mono").forEach(function(m){var t=m.textContent;var i=t.indexOf("|");if(i<0)return;var c=t.slice(i+1),k="";for(var j=0;j<K.length;j++)if(K[j][0].test(c)){k=K[j][1];break}if(k)m.parentNode.setAttribute("data-cat",k);m.textContent=t.slice(0,i)})}
var q;new MutationObserver(function(){clearTimeout(q);q=setTimeout(tag,50)}).observe(document.documentElement,{childList:true,subtree:true});tag()})();

/* v7: the category rail is a one-row scroller on phones; fade its cut edge while
   there is more to scroll, so a half-drawn chip never looks like a broken label */
(function(){
  function fade(){
    var r=document.getElementById('rail'); if(!r) return;
    var max=r.scrollWidth-r.clientWidth, more=max>2;
    var atEnd=Math.abs(r.scrollLeft)>=max-2;
    r.setAttribute('data-more', more&&!atEnd ? '1':'0');
  }
  var t; function q(){clearTimeout(t);t=setTimeout(fade,80)}
  function wire(){var r=document.getElementById('rail');if(!r||r.dataset.fadeWired)return;r.dataset.fadeWired='1';r.addEventListener('scroll',fade,{passive:true});addEventListener('resize',q);fade()}
  new MutationObserver(function(){q();wire()}).observe(document.documentElement,{childList:true,subtree:true});
  addEventListener('load',wire); wire(); q();
})();
