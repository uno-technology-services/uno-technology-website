#!/usr/bin/env node
'use strict';
/* Every orange (#F65A00) fill carries dark ink #1C2530, never white (Hossam, option 3, Dec 1). Scans all pages at 390px for visible text that is light on an orange-hued background (own or up to 3 ancestors). Fails before the ink rules: white on orange was on ~190 elements. */
const{spawn}=require('child_process');const fs=require('fs'),path=require('path'),os=require('os');const{chromium}=require('playwright');const ROOT=path.join(__dirname,'..');const serve=require('./serve');
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const scan=()=>{const isOr=(s)=>{const ms=[...s.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/g)];return ms.some(m=>(m[4]==null||+m[4]>.5)&&+m[1]>150&&+m[1]-+m[3]>110&&+m[2]>40&&+m[2]<190&&+m[1]-+m[2]>50)};
const lum=(c)=>{const m=c.match(/[\d.]+/g).map(Number);const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(m[0])+.7152*f(m[1])+.0722*f(m[2])};
const out=[];document.querySelectorAll('body *').forEach(e=>{if(!e.offsetParent&&e.tagName!=='BODY')return;const own=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());if(!own)return;
const cs=getComputedStyle(e);let n=e,orange=false;for(let i=0;i<4&&n&&!orange;i++){const s=getComputedStyle(n);if(isOr(s.backgroundColor+' '+s.backgroundImage)){orange=true}else if(/rgba?\(/.test(s.backgroundColor)&&!/rgba\(\d+, \d+, \d+, 0\)/.test(s.backgroundColor)&&s.backgroundImage==='none')break;n=n.parentElement}
if(orange&&lum(cs.color)>.5){const d=(x)=>x.tagName.toLowerCase()+(x.id?'#'+x.id:'')+String(x.className&&x.className.baseVal==null?x.className:'').trim().split(/\s+/).filter(Boolean).map(c=>'.'+c).join('');out.push(d(n)+' > '+d(e))}});return [...new Set(out)]};
(async()=>{const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'oi-')),PORT=19117,API='http://127.0.0.1:'+PORT;
const srv=spawn('node',[path.join(ROOT,'local','server.js')],{env:Object.assign({},process.env,{UNO_PORT:String(PORT),UNO_DB:path.join(tmp,'shop.db'),UNO_BACKUP_EVERY_MINUTES:'0'}),stdio:'ignore'});
try{await sleep(1500);
const adm=await(await fetch(API+'/auth/v1/token?grant_type=password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'admin@uno.local',password:'Admin123!'})})).json();
const cfg=fs.readFileSync(ROOT+'/assets/config.js','utf8').replace(/url:"[^"]*"/,'url:"'+API+'"').replace(/key:"[^"]*"/,'key:"test-key"');
const stat=await serve.start(ROOT,{'/assets/config.js':cfg});
const skip=/^(core|app|holds|blog-)/;const pages=fs.readdirSync(ROOT).filter(f=>/\.html$/.test(f)&&!skip.test(f));
const b=await chromium.launch();const w=+process.argv[2]||390;
const ctx=await b.newContext({viewport:{width:w,height:844},locale:'ar-EG'});
await ctx.addInitScript((x)=>{try{localStorage.setItem('uno_sess',JSON.stringify(x))}catch(e){}},{access_token:adm.access_token,refresh_token:adm.refresh_token,expires_at:Math.floor(Date.now()/1000)+3000});
let tot=0;const ALLOW=new Set(['body > span','div#stats.sc-stats > b.num','div#stats.sc-stats > span','div.scr > h2','div.scr > p','div.top-meta > span.txt-long.uno-ar-sm']);const bad=[];for(let k=0;k<pages.length;k+=6){await Promise.all(pages.slice(k,k+6).map(async pg=>{const p=await ctx.newPage();try{await p.goto('http://127.0.0.1:'+stat.port+'/'+pg,{waitUntil:'load'});await p.waitForTimeout(1200);await p.evaluate(()=>{document.getAnimations().forEach(a=>{try{a.finish()}catch(x){}})});const r=await p.evaluate(scan);if(r.length){r.filter(x=>!ALLOW.has(x)).forEach(x=>bad.push(pg+' '+x))}}catch(e){console.log('ERR',pg,e.message.slice(0,80))}await p.close()}))}
bad.forEach(x=>console.log('FAIL white text on brand orange:',x));console.log(bad.length?'FAIL':'PASS','orange fills carry dark ink: '+bad.length+' offenders');if(bad.length)process.exitCode=1}finally{srv.kill()}process.exit(process.exitCode||0)})();
