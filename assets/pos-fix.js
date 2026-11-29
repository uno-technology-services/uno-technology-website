/* pos-fix v1: labels only (aria-label and tooltip) for icon-only header buttons. No logic. */
(function(){function ar(){return document.documentElement.lang!=="en"}
function lab(sel,a,e){var n=document.querySelector(sel);if(!n)return;var t=ar()?a:e;n.setAttribute("aria-label",t);n.setAttribute("title",t)}
function run(){lab("#connPill","حالة الاتصال","Connection status");lab("#tourPill","جولة تعريفية","Quick tour");lab("#shiftPill","الوردية","Shift");document.querySelectorAll("[class*=uno-bot],[id*=unoBot],[id*=uno-bot]").forEach(function(b){if(b.tagName==="BUTTON"&&!b.getAttribute("aria-label")){b.setAttribute("aria-label",ar()?"مساعد أونو":"Uno assistant");b.title=b.getAttribute("aria-label")}})}
var t;new MutationObserver(function(){clearTimeout(t);t=setTimeout(run,200)}).observe(document.documentElement,{childList:true,subtree:true,attributes:false});run()})();
