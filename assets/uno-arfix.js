/* Uno Arabic size floor v1: Arabic text smaller than 12.5px gets a class that lifts it to 12.5px. Runs only in Arabic. */
(function(){
 var AR=/[\u0600-\u06FF]/,q=false,MIN=12.5;
 function pass(){q=false;if(document.documentElement.lang!=="ar")return;
  var els=document.body.querySelectorAll("*"),i,e,t,c,j,s;
  for(i=0;i<els.length;i++){e=els[i];if(e.classList.contains("uno-ar-sm"))continue;if(/^(SCRIPT|STYLE|SVG|PATH)$/i.test(e.tagName)||e.namespaceURI!=="http://www.w3.org/1999/xhtml")continue;
   t="";for(j=0;j<e.childNodes.length;j++){c=e.childNodes[j];if(c.nodeType===3)t+=c.nodeValue}
   if(!t||!AR.test(t))continue;
   s=parseFloat(getComputedStyle(e).fontSize);if(s&&s<MIN)e.classList.add("uno-ar-sm")}}
 function sched(){if(q)return;q=true;setTimeout(pass,250)}
 function start(){pass();new MutationObserver(sched).observe(document.body,{childList:true,subtree:true,characterData:true})}
 if(document.body)start();else document.addEventListener("DOMContentLoaded",start);
})();
