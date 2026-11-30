// M2 part 2: first-shift entry, receipt/print/ESC-POS, pos2 handoff, draft restore, offline queue + replay
const {session}=require('./cdp');
let pass=0,fail=0;const fails=[];
function ok(n,c,i){if(c){pass++;console.log('  ok   '+n)}else{fail++;fails.push(n);console.log('  FAIL '+n+(i!==undefined?'  -> '+JSON.stringify(i):''))}}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const b=await session('cashier@uno.local','Cashier123!');const E=b.ev;
 const lines=()=>E('JSON.stringify(state.cart.lines.map(l=>[l.productId,l.qty]))').then(JSON.parse);
 console.log('L. first shift');
 await sleep(600);
 ok('no shift: open-shift sheet appears by itself',await E('state.ui.sheet')==='open-shift',await E('state.ui.sheet'));
 await E('closeSheet();1');
 await E('document.getElementById("shiftPill").click();1');await sleep(150);
 ok('shift pill with no shift opens the open-shift sheet',await E('state.ui.sheet')==='open-shift');
 await E('document.getElementById("floatInput").value="50";1');
 await E('document.querySelector("[data-act=shift-open]").click();1');await sleep(900);
 ok('first shift opens from the till',await E('state.shift&&state.shift.status==="open"&&state.shift.openingFloat===5000'),await E('state.shift'));

 console.log('M. sale, receipt, print, ESC/POS');
 await E('addProduct("p-milk",2);addProduct("p-cheese",750,{exact:true});1');
 ok('total 84 + 180 = 264.00',await E('cartTotals().total')===26400);
 await E('openPayment();state.ui.paidInput="300";1');await E('commitSale(false);1');await sleep(1200);
 const inv=await E('JSON.stringify(state.lastReceipt)').then(JSON.parse);
 ok('sale saved, change 36.00',inv&&inv.total===26400&&inv.change_due===3600,[inv&&inv.total,inv&&inv.change_due]);
 await E('closeSuccess();openSheet("receipt");1');await sleep(300);
 await b.shot('/tmp/m2-receipt.png');
 const bg=await E('getComputedStyle(document.querySelector(".rc-preview")).backgroundColor');
 ok('receipt preview background is light',(bg.match(/\d+/g)||[]).slice(0,3).every(n=>+n>200),bg);
 ok('totals visible without scrolling the sheet',await E('(()=>{const t=[...document.querySelectorAll(".rc-preview *")].find(x=>/الإجمالي|Total/.test(x.textContent)&&x.children.length===0);if(!t)return "nf";const r=t.getBoundingClientRect();return r.bottom<=innerHeight})()'),await E('innerHeight'));
 // print goes through printDoc into a frame
 await E('(()=>{window.__doc="";const o=UnoReceipt.printDoc;UnoReceipt.printDoc=function(){const r=o.apply(this,arguments);window.__doc+=r;return r};1})()');
 await E('printReceipt();1');await sleep(700);
 ok('print builds the standalone UnoReceipt document with local Alexandria',await E('/<!doctype html>/i.test(window.__doc)&&/alexandria/i.test(window.__doc)&&window.__doc.includes(state.lastReceipt.number)'));
 console.log('   urls:',JSON.stringify(await E('(window.__doc.match(/https?:[^"\'\\s)<]+/g)||[]).slice(0,5)')));
 await E('window.__doc="";reprintLast();1');await sleep(700);
 ok('reprint carries the duplicate marker (copy 2)',await E('/DUPLICATE|نسخة مكررة/.test(window.__doc)&&/2/.test(window.__doc)'));
 const eb=await E('JSON.stringify(Array.from(escposBytes(state.lastReceipt)))').then(JSON.parse);
 ok('ESC/POS bytes built (init + cut)',eb[0]===0x1b&&eb[1]===0x40&&eb.length>100,eb.length);
 const dec=await E('JSON.stringify(UnoEscPos.decode(Uint8Array.from(escposBytes(state.lastReceipt,2))))').then(JSON.parse);
 ok('ESC/POS has a cut command',dec.cuts>=1,dec);
 await E('closeSheet();1');

 console.log('N. pos2 handoff + draft restore');
 await E('state.cart=emptyCart();renderAll();addProduct("p-oil",2);addProduct("p-cheese",500,{exact:true});setCustomer("c-ahmed");1');
 await E('writePayHandoff();1');
 const h=await E('localStorage.getItem("uno_pos_pay")').then(JSON.parse);
 ok('handoff v1 shape, EGP and kg',h.v===1&&h.lines.length===2&&h.lines[0].unit_price===65&&h.lines[0].qty===2&&h.lines[1].measured===true&&h.lines[1].qty===0.5&&h.lines[1].unit_price===240&&h.customer_id==='c-ahmed'&&h.lines[0].warehouse_id==='wh-1',h);
 await b.goto('http://127.0.0.1:8181/pos.html');await b.wait('document.body.style.visibility!=="hidden"&&typeof state!=="undefined"&&state.shift',15000);await sleep(800);
 ok('open cart restored after reload (power cut)',JSON.stringify(await lines())==='[["p-oil",2],["p-cheese",500]]',await lines());
 ok('customer restored too',await E('state.cart.customerId')==='c-ahmed');

 console.log('O. offline queue + replay');
 const stockBefore=await E('state.products.find(p=>p.id==="p-sugar").stock');
 await E('state.cart=emptyCart();renderAll();1');
 await b.offline(true);await E('Object.defineProperty(navigator,"onLine",{get:()=>false,configurable:true});window.dispatchEvent(new Event("offline"));1');await sleep(300);
 await E('addProduct("p-sugar",2);1');await E('openPayment();state.ui.paidInput="100";1');
 await E('commitSale(false);1');await sleep(1500);
 ok('offline cash sale accepted and queued',await E('UNO_OFFLINE.queue().length')===1,await E('state.ui.payError'));
 ok('offline receipt has a temporary number',/^OFF-/.test(await E('state.lastReceipt&&state.lastReceipt.number')||''),await E('state.lastReceipt&&state.lastReceipt.number'));
 ok('offline change correct (100 - 64 = 36)',await E('state.lastReceipt.change_due')===3600,await E('state.lastReceipt.change_due'));
 ok('outbox pill visible',await E('document.getElementById("outboxPill").style.display')!=='none');
 await E('closeSuccess();state.cart=emptyCart();renderAll();addProduct("p-sugar",1);setCustomer("c-ahmed");openPayment();state.ui.payMethod="card";state.ui.paidInput="32";1');
 await E('commitSale(false);1');await sleep(500);
 ok('offline card sale refused',await E('UNO_OFFLINE.queue().length')===1&&!!(await E('state.ui.payError')),await E('state.ui.payError'));
 await E('closeSheet();state.cart=emptyCart();renderAll();1');
 await b.goto('http://127.0.0.1:8181/pos.html');await b.wait('document.body.style.visibility!=="hidden"&&typeof state!=="undefined"',15000);await sleep(800);
 ok('till restarts OFFLINE from the saved catalog with the open shift',await E('state.products.length>10&&!!state.shift&&state.online===false'),await E('state.online'));
 ok('queue survives a reload while offline',await E('UNO_OFFLINE.queue().length')===1,await E('UNO_OFFLINE.queue().length'));
 await b.offline(false);await E('Object.defineProperty(navigator,"onLine",{get:()=>true,configurable:true});window.dispatchEvent(new Event("online"));1');await sleep(2500);
 ok('replay sent the sale, queue empty',await E('UNO_OFFLINE.queue().length')===0,await E('JSON.stringify(UNO_OFFLINE.queue())'));
 await E('UNO_OFFLINE.flush().then(()=>1)');await sleep(500);
 const n=await E('(async()=>{const t=await CLOUD.token();const r=await fetch(UNO_CFG.url+"/rest/v1/core_sales_docs?shift_id=eq."+state.shift.id+"&kind=eq.invoice&select=id,number,total",{headers:{apikey:"local",Authorization:"Bearer "+t}});return JSON.stringify(await r.json())})()').then(JSON.parse);
 ok('exactly one server invoice of 64.00 for the offline sale (no duplicate)',n.filter(x=>x.total===64).length===1,n);
 console.log('\nRESULT '+pass+' passed, '+fail+' failed');if(fail)console.log('FAILED: '+fails.join(' | '));
 console.log('console errors:',b.logs.filter(l=>/EXC/i.test(l)).slice(0,6));
 b.close();process.exit(fail?1:0)})().catch(e=>{console.error('HARNESS',e);process.exit(2)});
