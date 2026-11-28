/* Round 8a: split "AR / EN" card labels onto two lines (labels only: KPI tiles, dashboard cards, chart titles). Text-only elements; nothing else is touched. */
(function(){
 var SEL=".kpi>span,.ov .card>span,.ch>h3,.ch>b:first-child,.ch>h2";
 function fix(root){[].forEach.call((root||document).querySelectorAll(SEL),function(e){
  if(e.dataset.r8||e.children.length)return;var t=e.textContent,i=t.indexOf(" / ");e.dataset.r8="1";
  if(i<1||t.length>90)return;
  e.innerHTML="";var a=document.createElement("span"),b=document.createElement("span");a.className="r8a";b.className="r8e";a.textContent=t.slice(0,i);b.textContent=t.slice(i+3);e.appendChild(a);e.appendChild(b)})}
 function btn(){[].forEach.call(document.querySelectorAll("#main .tb>button:not(.dg):not(.sec):not(.alt),#main .tb>.btn:not(.dg):not(.sec)"),function(b){var t=(b.textContent||"").trim();if(/^(حذف|Delete)/.test(t))b.classList.add("dg");else if(/^(إخفاء|Hide)/.test(t))b.classList.add("sec")})}
 var tm,mo=new MutationObserver(function(){clearTimeout(tm);tm=setTimeout(function(){fix();btn()},60)});
 function start(){var m=document.getElementById("main")||document.body;mo.observe(m,{childList:true,subtree:true});fix();btn()}
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start);else start();
})();
