/* QA fixes: (2) deep links from the staff app use short names (orders, requests, store); the panel uses its own module ids. Map them, and follow later hash changes (mobile keeps the previous view otherwise). H1: the hash is never put into a selector; it must match a strict id pattern and is compared against each nav item's data-m. A role without the permission has no such nav item, so nothing happens and the dashboard stays. */
(function(){
 var A={orders:"ord",order:"ord",requests:"req",request:"req",store:"prod",products:"prod",returns:"ret"};
 function real(){var h=(location.hash||"").replace(/^#/,"");if(!/^[a-z0-9_-]{1,20}$/i.test(h))return "";return A[h]||h}
 function fix(){var h=(location.hash||"").replace(/^#/,"");if(/^[a-z0-9_-]{1,20}$/i.test(h)&&A[h]&&A[h]!==h){try{history.replaceState(null,"",location.pathname+location.search+"#"+A[h])}catch(e){}}}
 fix();
 window.addEventListener("hashchange",function(){
  fix();var id=real();if(!id)return;
  var items=document.querySelectorAll("#nav .ni");
  for(var i=0;i<items.length;i++){var b=items[i];if(b.dataset.m===id){if(!b.classList.contains("on"))b.click();break}}
 });
})();
