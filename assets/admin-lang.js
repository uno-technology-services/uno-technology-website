/* Admin language: one language at a time (default Arabic). Existing "Arabic / English" labels are reduced to the chosen side; nothing else changes. */
(function(){
 var K="uno_adm_lang",L="ar";try{L=localStorage.getItem(K)==="en"?"en":"ar"}catch(e){}
 window.UNO_LANG=L;
 var R=document.documentElement;R.setAttribute("lang",L);R.setAttribute("dir",L==="en"?"ltr":"rtl");R.setAttribute("data-l",L);
 var st=document.createElement("style");st.textContent="html[data-l=ar] #nav .n .e{display:none!important}html[data-l=en] #nav .n .a{display:none!important}html[data-l=en] #nav .n .e{font-size:inherit;opacity:1;color:inherit}";document.head.appendChild(st);
 var AR=/[\u0600-\u06FF]/,LAT=/[A-Za-z]/,BRAND={ar:"أونو للخدمات التكنولوجية",en:"Uno Technology Services"};
 function pick(t){
  if(t.length>400||t.indexOf(" / ")<0)return t;
  var i=t.indexOf(" / "),a=t.slice(0,i),b=t.slice(i+3);
  if(b.indexOf(" / ")>-1){var r=t.replace(/([\u0600-\u06FF][^\/·|]*?) \/ ([A-Za-z][^\/·|\u0600-\u06FF]*)/g,function(m,x,y){return L==="en"?y:x+y.match(/\s*$/)[0]});return r===t?t:r}
  var aA=AR.test(a),bA=AR.test(b);
  if(aA&&!bA&&LAT.test(b))return (L==="en"?b:a);
  if(!aA&&bA&&LAT.test(a))return (L==="en"?a:b);
  return t}
 function node(n){var v=n.nodeValue;if(!v||v.indexOf(" / ")<0)return;var lead=v.match(/^\s*/)[0],trail=v.match(/\s*$/)[0],c=v.trim(),r=pick(c);if(r!==c)n.nodeValue=lead+r+trail}
 function attrs(e){["placeholder","title","aria-label","alt"].forEach(function(a){var v=e.getAttribute&&e.getAttribute(a);if(v&&v.indexOf(" / ")>-1){var r=pick(v);if(r!==v)e.setAttribute(a,r)}})}
 function walk(root){
  if(!root)return;
  if(root.nodeType===3){node(root);return}
  if(root.nodeType!==1)return;
  var tg=root.tagName;if(tg==="SCRIPT"||tg==="STYLE"||tg==="TEXTAREA")return;
  attrs(root);
  var w=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{acceptNode:function(x){if(x.nodeType===1&&(x.tagName==="SCRIPT"||x.tagName==="STYLE"||x.tagName==="TEXTAREA"))return NodeFilter.FILTER_REJECT;return NodeFilter.FILTER_ACCEPT}}),x;
  while((x=w.nextNode())){if(x.nodeType===3)node(x);else attrs(x)}}
 function brand(){var b=document.querySelector("#sb .sbh b");if(b&&b.textContent!==BRAND[L])b.textContent=BRAND[L];
  var t=BRAND[L]+(L==="en"?" | Admin":" | لوحة التحكم");if(document.title!==t)document.title=t}
 function toggle(){var h=document.querySelector("header.top");if(!h||document.getElementById("lgt"))return;
  var b=document.createElement("button");b.id="lgt";b.type="button";b.textContent=L==="en"?"العربية":"English";b.setAttribute("aria-label",L==="en"?"العربية":"English");
  b.style.cssText="min-height:44px;min-width:44px;padding:0 12px;border-radius:12px;border:1px solid var(--ln,#ddd);background:transparent;color:inherit;font:inherit;font-weight:700;cursor:pointer;margin-inline-start:8px";
  b.onclick=function(){try{localStorage.setItem(K,L==="en"?"ar":"en")}catch(e){}location.reload()};
  var rb=document.getElementById("rb");h.insertBefore(b,rb||null)}
 var mo=new MutationObserver(function(ms){mo.disconnect();try{ms.forEach(function(m){if(m.type==="characterData")node(m.target);else[].forEach.call(m.addedNodes,walk)});brand();toggle()}catch(e){}go()});
 function go(){mo.observe(document.documentElement,{childList:true,subtree:true,characterData:true})}
 function start(){walk(document.body);brand();toggle();go()}
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start);else start();
})();
