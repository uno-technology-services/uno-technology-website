// minimal Chrome DevTools driver (no deps). Blocks all non-localhost network.
const {spawn}=require('child_process');const http=require('http');
function jget(u){return new Promise((r,j)=>http.get(u,x=>{let b='';x.on('data',d=>b+=d);x.on('end',()=>r(JSON.parse(b)))}).on('error',j))}
async function launch(port=9333,w=1366,h=800){
 const p=spawn('google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--remote-debugging-port='+port,'--user-data-dir=/tmp/m2chrome'+port,'--window-size='+w+','+h,'--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','about:blank'],{stdio:'ignore'});
 let tabs;for(let i=0;i<50;i++){try{tabs=await jget('http://127.0.0.1:'+port+'/json');break}catch(e){await new Promise(r=>setTimeout(r,200))}}
 const t=tabs.find(x=>x.type==='page');const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
 let id=0;const pend={};const logs=[];
 ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}else if(d.method==='Runtime.consoleAPICalled')logs.push(d.params.type+': '+d.params.args.map(a=>a.value||a.description).join(' '));else if(d.method==='Runtime.exceptionThrown')logs.push('EXC: '+(d.params.exceptionDetails.exception&&d.params.exceptionDetails.exception.description||d.params.exceptionDetails.text))};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 await send('Runtime.enable');await send('Page.enable');
 const api={send,logs,
  async goto(u){await send('Page.navigate',{url:u});await new Promise(r=>setTimeout(r,1500))},
  async ev(expr){const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});if(r.result.exceptionDetails)throw new Error(r.result.exceptionDetails.exception&&r.result.exceptionDetails.exception.description||'eval err');return r.result.result.value},
  async wait(expr,ms=8000){const t=Date.now();while(Date.now()-t<ms){try{if(await api.ev(expr))return true}catch(e){}await new Promise(r=>setTimeout(r,100))}throw new Error('timeout: '+expr)},
  async shot(f){const r=await send('Page.captureScreenshot',{format:'png'});require('fs').writeFileSync(f,Buffer.from(r.result.data,'base64'))},
  async key(key,code,mod=0){for(const type of['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key,code:code||key,modifiers:mod,windowsVirtualKeyCode:key.length===1?key.toUpperCase().charCodeAt(0):({F2:113,F4:115,Enter:13,Escape:27}[key]||0)})},
  async type(s){await send('Input.insertText',{text:s})},
  async offline(on){await send('Network.enable');await send('Network.emulateNetworkConditions',{offline:on,latency:0,downloadThroughput:-1,uploadThroughput:-1})},
  close(){try{ws.close()}catch(e){}p.kill()}};
 return api}
module.exports={launch};
module.exports.session=async function(email,pw,hash='',port=9333,w=1366,h=800){
 const b=await launch(port,w,h);await b.goto('http://127.0.0.1:8181/assets/config.js');
 await b.goto('http://127.0.0.1:8181/pos.html');
 const r=await b.ev(`(async()=>{try{await CLOUD.login(${JSON.stringify(email)},${JSON.stringify(pw)});return 'ok'}catch(e){return 'ERR '+e.message}})()`);
 if(r!=='ok')throw new Error(r);
 await b.goto('http://127.0.0.1:8181/pos.html'+hash);
 await b.wait('document.body.style.visibility!=="hidden" && document.querySelector("#grid .tile, #grid *")',15000);
 return b};
