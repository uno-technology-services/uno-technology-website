// M2 test helper: static server for the till on 127.0.0.1:8181, config.js points at local backend. LOCAL ONLY.
const http=require('http'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');const port=+process.env.M2_PORT||8181;
const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2','.ttf':'font/ttf'};
http.createServer((q,s)=>{let u=decodeURIComponent(q.url.split('?')[0]);if(u==='/')u='/pos.html';
 if(u==='/assets/config.js'){s.writeHead(200,{'Content-Type':'text/javascript'});return s.end('window.UNO_CFG={url:"http://127.0.0.1:'+(process.env.UNO_PORT||8787)+'",key:"local"};window.UNO_FILL=function(d,s){Object.keys(s).forEach(function(k){if(!(k in d))d[k]=s[k]})};')}
 const f=path.join(root,u);if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){s.writeHead(404);return s.end('nf')}
 s.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(s)}).listen(port,'127.0.0.1');
