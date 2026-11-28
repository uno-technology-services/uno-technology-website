/* After sign-in, send people to the app that fits their permissions: till-only users to the till, users with no control-panel modules to the staff app. Everyone else stays. Permissions themselves are enforced by the database. */
(function(){
 if(/[?&]stay=1/.test(location.search))return;
 var n=0,seen=0,t=setInterval(function(){
  n++;if(n>900){clearInterval(t);return}
  var rb=document.getElementById("rb");if(!rb||!rb.textContent.trim()){seen=0;return}
  if(++seen<6)return;clearInterval(t);
  var ids=[].map.call(document.querySelectorAll("#nav .ni"),function(b){return b.dataset.m});
  if(!ids.length)location.replace("app.html");
  else if(ids.every(function(i){return i==="pos"}))location.replace("pos.html");
 },500);
})();
