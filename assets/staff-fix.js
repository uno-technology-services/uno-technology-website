/* staff-fix v1: adds the Uno mark to the header and a static robot tip in empty states. No logic or network. */
(function(){
 var ar=function(){return document.documentElement.lang!=="en"};
 function fix(){
  var top=document.querySelector(".top");
  if(top&&!top.querySelector(".sfx-mark")){var i=document.createElement("img");i.className="sfx-mark";i.alt="";i.src="assets/logo-circle.png";top.insertBefore(i,top.firstChild)}
  document.querySelectorAll(".emp").forEach(function(e){
   if(e.querySelector(".sfx-tip")||e.closest("#cov"))return;
   var d=document.createElement("div");d.className="sfx-tip";
   d.innerHTML='<img src="assets/robot-uno-3d.webp" alt=""><span><b>'+(ar()?"مساعد أونو":"Uno assistant")+"</b>"+(ar()?"عند وصول محادثة جديدة ستظهر هنا.":"New conversations will show up here.")+"</span>";
   e.appendChild(d)});
 }
 var t=0;new MutationObserver(function(){clearTimeout(t);t=setTimeout(fix,60)}).observe(document.documentElement,{childList:true,subtree:true});
 fix();
})();
