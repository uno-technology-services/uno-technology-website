/* Uno lockdown UI v1: banner for all staff while lockdown is on; owner-only switch with confirm and reason. Server enforces everything (lockdown_set is owner-only). */
(function(){
 var C=window.UNO_CFG;if(!C)return;
 var S={on:false,owner:false},bar=null,btn=null;
 function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
 function rpc(name,body,auth){var p=auth?CLOUD.token():Promise.resolve(C.key);return p.then(function(t){return fetch(C.url+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:C.key,Authorization:"Bearer "+t,"Content-Type":"application/json"},body:JSON.stringify(body||{})}).then(function(r){return r.text().then(function(x){var d=null;try{d=x?JSON.parse(x):null}catch(e){d=x}if(!r.ok)throw new Error(String((d&&(d.message||d.msg))||r.status));return d})})})}
 function css(){if(document.getElementById("lk-css"))return;var s=document.createElement("style");s.id="lk-css";s.textContent="#lk-bar{display:flex;align-items:center;gap:10px;padding:9px 16px;background:#B42318;color:#fff;font-size:13px;font-weight:600;line-height:1.4}#lk-bar i{width:8px;height:8px;border-radius:50%;background:#fff;flex:none;animation:lkp 1.6s ease-in-out infinite}@keyframes lkp{50%{opacity:.35}}#lk-btn{margin-inline-start:8px;min-height:34px;padding:0 12px;border-radius:var(--uno-r-sm,10px);border:1px solid var(--uno-line,#E7E1DC);background:var(--uno-surface,#fff);color:var(--uno-ink,#1C1917);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}#lk-btn.on{background:#B42318;border-color:#B42318;color:#fff}.lk-box h2{margin:0 0 6px}.lk-box textarea{width:100%;min-height:72px;margin:10px 0}.lk-row{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}@media(prefers-reduced-motion:reduce){#lk-bar i{animation:none}}";document.head.appendChild(s)}
 function paint(){
  css();var top=document.querySelector("header.top");if(!top)return;
  if(S.on&&!bar){bar=document.createElement("div");bar.id="lk-bar";bar.setAttribute("role","alert");bar.innerHTML='<i></i><span>وضع الطوارئ شغّال: البيع والطلبات متوقفة للجميع ما عدا المالك / Lockdown is on: sales and orders are paused for everyone except the owner.</span>';top.parentNode.insertBefore(bar,top)}
  if(!S.on&&bar){bar.remove();bar=null}
  if(S.owner&&!btn){btn=document.createElement("button");btn.id="lk-btn";btn.type="button";btn.addEventListener("click",ask);var st=document.getElementById("st");top.insertBefore(btn,st)}
  if(btn){btn.className=S.on?"on":"";btn.textContent=S.on?"إيقاف الطوارئ / End lockdown":"وضع الطوارئ / Lockdown"}
 }
 function ask(){
  var d=document.getElementById("dlg"),b=document.getElementById("dbx");if(!d||!b)return;
  var on=!S.on;
  b.innerHTML='<div class="lk-box"><h2>'+(on?"تشغيل وضع الطوارئ؟ / Turn lockdown on?":"إيقاف وضع الطوارئ؟ / End lockdown?")+'</h2><p class="hint">'+(on?"البيع من الكاشير وطلبات المتجر هتتوقف لكل الفريق ما عدا المالك لحد ما توقفه. / Till sales and store orders stop for everyone except the owner until you end it.":"البيع والطلبات هترجع تشتغل عادي. / Sales and orders resume.")+'</p><textarea id="lk-why" maxlength="300" placeholder="السبب (اختياري) / Reason (optional)"></textarea><p class="dirty" id="lk-er"></p><div class="lk-row"><button type="button" class="sec" id="lk-no">إلغاء / Cancel</button><button type="button" id="lk-ok">'+(on?"تشغيل / Turn on":"إيقاف / End")+'</button></div></div>';
  d.style.display="flex";
  document.getElementById("lk-no").onclick=function(){d.style.display="none";b.innerHTML=""};
  document.getElementById("lk-ok").onclick=function(){var ok=this;ok.disabled=true;rpc("lockdown_set",{p_on:on,p_reason:document.getElementById("lk-why").value||null},true).then(function(){S.on=on;d.style.display="none";b.innerHTML="";paint()}).catch(function(e){ok.disabled=false;document.getElementById("lk-er").textContent=e.message})};
 }
 function poll(){rpc("lockdown_state",{},false).then(function(v){S.on=v===true;paint()}).catch(function(){})}
 var n=0,t=setInterval(function(){
  var rb=document.getElementById("rb");if(!rb||!rb.textContent.trim()){return}
  S.owner=/owner|المالك/i.test(rb.textContent);paint();
  if(++n>=2){clearInterval(t);poll();setInterval(poll,60000)}
 },700);
})();
