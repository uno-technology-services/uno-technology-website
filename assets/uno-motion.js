/* Uno motion v1: count-up on dashboard numbers. The final value is always the exact original text. Respects prefers-reduced-motion. */
(function(){
 if(matchMedia("(prefers-reduced-motion:reduce)").matches)return;
 var SEL=".kpi b,.hr b",SEEN={},DIG={"٠":0,"١":1,"٢":2,"٣":3,"٤":4,"٥":5,"٦":6,"٧":7,"٨":8,"٩":9};
 function parse(t){var m=t.match(/^(\D*?)(\d[\d,]*)(\.\d+)?(\D*)$/);if(!m)return null;var dec=m[3]?m[3].length-1:0;var n=parseFloat(m[2].replace(/,/g,"")+(m[3]||""));if(!isFinite(n)||n<=0)return null;return{pre:m[1],n:n,dec:dec,suf:m[4],comma:m[2].indexOf(",")>-1}}
 function fmt(p,v){var s=v.toFixed(p.dec);if(p.comma){var a=s.split(".");a[0]=a[0].replace(/\B(?=(\d{3})+(?!\d))/g,",");s=a.join(".")}return p.pre+s+p.suf}
 function run(el){
  if(el.__cnt)return;var key=(el.parentNode&&el.parentNode.className||"")+"|"+(el.previousElementSibling?el.previousElementSibling.textContent:"")+"|"+el.textContent;if(SEEN[key])return;SEEN[key]=1;
  var node=null;for(var i=0;i<el.childNodes.length;i++)if(el.childNodes[i].nodeType===3&&el.childNodes[i].nodeValue.trim()){node=el.childNodes[i];break}
  if(!node)return;var orig=node.nodeValue,p=parse(orig.trim());if(!p)return;
  var lead=orig.match(/^\s*/)[0],trail=orig.match(/\s*$/)[0];
  var t0=null,dur=650;el.__cnt="running";
  function step(ts){if(t0===null)t0=ts;var k=Math.min(1,(ts-t0)/dur),e=1-Math.pow(1-k,3);
   node.nodeValue=k<1?lead+fmt(p,p.n*e)+trail:orig;
   if(k<1)requestAnimationFrame(step);else{el.__cnt=el.textContent}}
  requestAnimationFrame(step);
 }
 function scan(root){(root.querySelectorAll?root.querySelectorAll(SEL):[]).forEach(run)}
 var q=false;
 new MutationObserver(function(ms){if(q)return;q=true;requestAnimationFrame(function(){q=false;var m=document.getElementById("main");if(m)scan(m)})}).observe(document.documentElement,{childList:true,subtree:true});
})();
