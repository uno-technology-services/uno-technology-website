// M2 cashier E2E. Run: m2/run.sh m2/test.js   (fresh local db, headless Chrome, localhost only)
const {session}=require('./cdp');
let pass=0,fail=0;const fails=[];
function ok(name,cond,info){if(cond){pass++;console.log('  ok   '+name)}else{fail++;fails.push(name);console.log('  FAIL '+name+(info!==undefined?'  -> '+JSON.stringify(info):''))}}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const b=await session('cashier@uno.local','Cashier123!');
 const ev=b.ev;const E=(x)=>b.ev(x);
 const click=(sel)=>E(`(()=>{const n=document.querySelector(${JSON.stringify(sel)});if(!n)return 'nf';n.click();return 'ok'})()`);
 const tot=()=>E('cartTotals().total'); const lines=()=>E('JSON.stringify(state.cart.lines.map(l=>[l.productId,l.qty,l.discount]))').then(JSON.parse);
 const toastTxt=()=>E('[...document.querySelectorAll(".toasts > *")].map(x=>x.textContent).join("|")');
 const scan=async(c)=>{await E(`handleScan(${JSON.stringify(c)})`);await sleep(50)};
 const fresh=async()=>{await E('wedge.lastCode="";state.cart=emptyCart();state.selected=null;closeSheet();renderAll();1')};

 console.log('A. shift gate');
 await E('addProduct("p-milk")'); ok('no sale before shift open',(await lines()).length===0);
 await E('openSheet("open-shift")');await sleep(100);
 await E('(()=>{const i=document.getElementById("floatInput");i.value="100";return 1})()');
 await click('[data-act="shift-open"]');await sleep(800);
 ok('shift opened via sheet',await E('!!(state.shift&&state.shift.status==="open")'));
 ok('opening float 100.00',await E('state.shift.openingFloat')===10000,await E('state.shift&&state.shift.openingFloat'));

 console.log('B. search + barcode');
 await fresh();
 await scan('6221000000042'); ok('barcode adds milk',JSON.stringify(await lines())==='[["p-milk",1,0]]',await lines());
 await scan('6221000000042'); ok('double read within 600ms ignored (bounce)',(await lines())[0][1]===1);
 await E('wedge.lastAt=-1e9');await scan('6221000000042'); ok('re-scan later increments',(await lines())[0][1]===2);
 await scan('0000000000000'); ok('unknown code opens miss sheet',await E('state.ui.sheet==="scan"')); await E('closeSheet()');
 await fresh();
 // typed search then Enter
 await E('(()=>{const s=document.getElementById("searchInput");s.focus();s.value="سكر";s.dispatchEvent(new Event("input"));return 1})()');await sleep(300);
 ok('search filters grid',await E('document.querySelectorAll("#grid .tile").length')===1,await E('document.querySelectorAll("#grid .tile").length'));
 await b.key('Enter');await sleep(150);
 ok('Enter in search adds the filtered item',JSON.stringify(await lines())==='[["p-sugar",1,0]]',await lines());
 await fresh();
 // scanner into focused search box: digits then Enter immediately (no debounce wait)
 await E('(()=>{const s=document.getElementById("searchInput");s.focus();s.value="6221000000042";s.dispatchEvent(new Event("input"));return 1})()');
 await b.key('Enter');await sleep(400);
 ok('scanner into search box + immediate Enter adds the scanned item only',JSON.stringify(await lines())==='[["p-milk",1,0]]',await lines());
 await E('document.getElementById("searchInput").value="";state.query="";renderGrid();1');

 console.log('C. cart math');
 await fresh();
 await E('addProduct("p-milk",3)'); ok('3 x 42.00 = 126.00',await tot()===12600,await tot());
 await E('addProduct("p-biscuit",2)'); ok('+ 2 x 12.00 = 150.00',await tot()===15000,await tot());
 ok('tax inclusive 14% (150 -> 18.42)',await E('cartTotals().tax')===1842,await E('cartTotals().tax'));
 await E('changeQty(state.cart.lines[1].id,1)'); ok('qty + works',(await lines())[1][1]===3);
 await E('changeQty(state.cart.lines[1].id,-1)');await E('changeQty(state.cart.lines[1].id,-1)');await E('changeQty(state.cart.lines[1].id,-1)');
 await sleep(200);
 ok('cashier removing a line needs the manager gate',await E('state.ui.sheet')==='gate'&&(await lines()).length===2,[await E('state.ui.sheet'),await lines()]);
 for(const k of['1','2','3','4'])await E(`gateKey("${k}")`);await sleep(600);
 ok('manager PIN approves the line removal',(await lines()).length===1,await lines());
 await E('addProduct("p-milk",500)'); ok('cannot add more than stock (100)',(await lines())[0][1]<=100,await lines());
 await fresh();

 console.log('D. weight / unit');
 await E('addProduct("p-cheese")'); const l0=await lines();
 ok('default weighted add is a sane amount (<=1kg)',l0.length===1&&l0[0][1]<=1000&&l0[0][1]>0,l0);
 await fresh();
 await E('addProduct("p-cheese",750)'); ok('750g cheese = 180.00',await tot()===18000,await tot());
 await E('addProduct("p-cheese",730,{exact:true})');await sleep(50);
 await fresh();
 await scan('2100730200102'.slice(0,12)+'0'); // placeholder, replaced below
 await fresh();
 const ean=(d12)=>{let s=0;for(let i=0;i<12;i++)s+=(+d12[i])*(i%2?3:1);return d12+((10-s%10)%10)};
 await scan(ean('210073002001')); ok('scale label 730g of cheese (code 02001->2001 tolerant)',(await lines()).length===1&&(await lines())[0][1]===730,await lines());
 await E('wedge.lastCode=""');
 await scan(ean('210073002001').slice(0,12)+'1'); ok('scale label with bad check digit rejected',(await lines())[0][1]===730,await lines());
 await fresh();
 await scan(ean('210005002002')); ok('50g tomato label = 1.25',await tot()===125,await tot());
 await fresh();
 await E('addProduct("p-cheese",30000)'); ok('weight beyond stock (25kg) blocked',(await lines()).length===0||(await lines())[0][1]<=25000,await lines());
 await fresh();

 console.log('E. discounts');
 await E('addProduct("p-oil",2)'); // 130.00
 await E('state.selected=null;openDiscount()');
 await E('state.ui.disc.target="invoice";state.ui.disc.kind="pct";state.ui.disc.value="5";applyDiscount()');await sleep(200);
 ok('5% invoice discount applied (130 -> 123.50)',await tot()===12350,await tot());
 await E('state.cart.invoiceDiscount=0;state.cart.invoiceDiscountKind="amount";1');
 await E('openDiscount();state.ui.disc.target="invoice";state.ui.disc.kind="pct";state.ui.disc.value="30";applyDiscount();1');await sleep(300);
 ok('30% over cap opens manager gate (not applied yet)',await E('state.ui.sheet')==='gate'&&await tot()===13000,await E('state.ui.sheet'));
 for(const k of['9','9','9','9'])await E(`gateKey("${k}")`);await sleep(500);
 ok('wrong PIN rejected, discount still not applied',await tot()===13000&&await E('state.ui.sheet')==='gate');
 for(const k of['1','2','3','4'])await E(`gateKey("${k}")`);await sleep(600);
 ok('right manager PIN applies the discount',await tot()===9100,await tot());
 ok('manager token kept for the sale',!!(await E('state.ui.lastManagerToken||state.cart.managerToken')));
 // pay it: token must travel
 await E('openPayment()');await sleep(100);await E('state.ui.paidInput="91";1');
 await E('commitSale(false)');await sleep(1200);
 ok('over-cap discounted sale saved with manager approval',await E('!!(state.lastReceipt&&state.lastReceipt.id&&state.lastReceipt.total===9100)'),await E('state.ui.payError'));
 await E('closeSuccess()');await fresh();

 console.log('F. line discount');
 await E('addProduct("p-rice",2)'); // 76
 await E('state.selected=state.cart.lines[0].id;openDiscount();state.ui.disc.target="line";state.ui.disc.kind="amount";state.ui.disc.value="3";applyDiscount()');await sleep(200);
 ok('line discount 3.00 on 76.00 = 73.00',await tot()===7300,await tot());
 await E('state.selected=state.cart.lines[0].id;openDiscount();state.ui.disc.target="line";state.ui.disc.kind="amount";state.ui.disc.value="500";applyDiscount()');await sleep(100);
 ok('discount bigger than the line rejected',await tot()===7300);
 await E('closeSheet()');await fresh();

 console.log('G. hold / take');
 await E('addProduct("p-milk",2);addProduct("p-soap",1)');const before=await tot();
 await E('holdCart()');await sleep(900);
 ok('hold clears the cart',(await lines()).length===0,await lines());
 await E("loadHolds().then(()=>1)");
 ok('hold stored on server and listed',await E('state.held.some(h=>h.lines.length===2)'),await E('state.held.length'));
 await E('resumeHeld(state.held.find(h=>h.lines.length===2).id);1');await sleep(900);
 ok('take restores lines and total',(await lines()).length===2&&await tot()===before,[await lines(),await tot(),before]);
 ok('taken hold is gone from the server list',!(await E('loadHolds().then(()=>state.held.some(h=>h.lines.length===2))')));
 await fresh();

 console.log('H. customers + payment');
 await E('setCustomer("c-ahmed")');ok('customer attached',await E('state.cart.customerId')==='c-ahmed');
 await E('addProduct("p-milk",1)'); // 42
 await E('openPayment()');await sleep(80);
 await E('state.ui.paidInput="100";1');
 ok('change on cash 100 vs 42 = 58',await E('payState().change')===5800,await E('payState().change'));
 await E('state.ui.paidInput="20";1');
 ok('underpay: remaining 22',await E('payState().remaining')===2200);
 await E('commitSale(false)');await sleep(600);
 ok('underpay without credit does not save',await E('state.cart.lines.length')===1,await E('state.ui.payError'));
 // split cash + card
 await E('state.ui.paidInput="20";state.ui.payMethod="cash";addSplit();state.ui.paidInput="22";state.ui.payMethod="card";1');
 await E('commitSale(false)');await sleep(1200);
 ok('split cash 20 + card 22 saved',await E('!!state.lastReceipt&&state.lastReceipt.payments.length===2'),await E('state.ui.payError'));
 const inv=await E('JSON.stringify(state.lastReceipt)').then(JSON.parse);
 ok('invoice has server number',/^INV-\d+/.test(inv.number),inv.number);
 ok('invoice total 42.00 and change 0',inv.total===4200&&!inv.change_due,[inv.total,inv.change_due]);
 ok('stock decreased locally',await E('state.products.find(p=>p.id==="p-milk").stock')<100);
 await E('closeSuccess();1');await fresh();
 // credit
 await E('setCustomer("c-ahmed");addProduct("p-oil",1)'); // 65
 await E('openPayment();state.ui.paidInput="";1');await E('state.ui.payMethod="credit";1');
 await E('commitSale(true)');await sleep(1200);
 ok('cashier has no credit permission: refused, nothing saved',await E('state.cart.lines.length')===1&&/الآجل/.test(await E('state.ui.payError')||''),await E('state.ui.payError'));
 await E('closeSheet();1');
 await E('closeSuccess();1');await fresh();
 await E('setCustomer("c-sara");addProduct("p-oil",1)');await E('openPayment();1');await E('commitSale(true)');await sleep(900);
 ok('credit refused for customer without limit (server error shown, nothing saved)',await E('state.cart.lines.length')===1,await E('state.ui.payError'));
 await E('closeSheet();1');await fresh();
 await E('addProduct("p-oil",1)');await E('openPayment();1');await E('commitSale(true)');await sleep(900);
 ok('credit without customer refused',await E('state.cart.lines.length')===1,await E('state.ui.payError'));
 await E('closeSheet();1');await fresh();

 console.log('I. keyboard');
 await b.key('F2');await sleep(100);ok('F2 on empty cart shows empty toast, no sheet',await E('state.ui.sheet')===null);
 await E('addProduct("p-milk")');await b.key('F2');await sleep(100);ok('F2 opens payment',await E('state.ui.sheet')==='pay');
 await b.key('Escape');await sleep(100);ok('Esc closes',await E('state.ui.sheet')===null);
 await b.key('F4');await sleep(100);ok('F4 customer sheet',await E('state.ui.sheet')==='customer');await b.key('Escape');
 await b.key('F9');await sleep(200);ok('F9 no-sale drawer does not throw',!b.logs.some(l=>/drawerOpenNoSale/.test(l)),b.logs.slice(-2));
 await E('state.ui.sheet&&closeSheet();1');
 await E('state.selected=state.cart.lines[0].id;1');await b.key('+','Equal');await sleep(80);ok('+ key increments',(await lines())[0][1]===2,await lines());
 await b.key('-','Minus');await sleep(80);ok('- key decrements',(await lines())[0][1]===1);
 await b.key('Delete','Delete');await sleep(200);ok('Delete removes selected line (or asks manager)',(await lines()).length===0||await E('state.ui.sheet')==='gate',await lines());
 await E('state.ui.sheet&&(state.ui.sheet==="gate"?gateCancel():closeSheet());1');await fresh();

 console.log('J. language');
 await E('setLang("en")');await sleep(200);
 ok('English => ltr',await E('document.documentElement.dir')==='ltr');
 await E('setLang("ar")');await sleep(200);
 ok('Arabic => rtl, latin digits in money',await E('document.documentElement.dir')==='rtl'&&/^[0-9.,]+$/.test(await E('money(123456)')));

 console.log('K. manager session (credit, cap)');
 const m=await session('manager@uno.local','Manager123!','',9334);
 const M=(x)=>m.ev(x);
 await M('unoRpc("shift_open",{opening_float:1000}).then(()=>1)');await sleep(300);
 await M('setCustomer("c-ahmed");addProduct("p-oil",1);openPayment();1');await M('state.ui.payMethod="credit";1');
 await M('commitSale(true);1');await sleep(1200);
 ok('manager credit sale 65.00 saved',await M('!!state.lastReceipt&&state.lastReceipt.credit_amount===6500'),await M('state.ui.payError'));
 ok('customer balance 65.00',await M('state.customers.find(c=>c.id==="c-ahmed").balance')===6500);
 await M('closeSuccess();state.cart=emptyCart();renderAll();addProduct("p-oil",3);setCustomer("c-ahmed");openPayment();state.ui.payMethod="credit";1');await M('commitSale(true);1');await sleep(1200);
 ok('credit above limit (5000) refused? 195 more is fine, so balance 260',await M('state.customers.find(c=>c.id==="c-ahmed").balance')===26000,await M('state.ui.payError'));
 await M('closeSheet();closeSuccess();state.cart=emptyCart();renderAll();addProduct("p-oil",1);openDiscount();state.ui.disc.target="invoice";state.ui.disc.kind="pct";state.ui.disc.value="30";applyDiscount();1');await sleep(300);
 ok('manager over the server cap still needs the PIN (server only waives it for admin/owner)',await M('state.ui.sheet')==='gate',await M('state.ui.sheet'));
 for(const k of['1','2','3','4'])await M(`gateKey("${k}")`);await sleep(600);
 ok('manager PIN applies 30% (65.00 -> 45.50)',await M('cartTotals().total')===4550,await M('cartTotals().total'));
 m.close();
 console.log('\nRESULT '+pass+' passed, '+fail+' failed');if(fail)console.log('FAILED: '+fails.join(' | '));
 console.log('console errors:',b.logs.filter(l=>/EXC|error/i.test(l)).slice(0,8));
 b.close();process.exit(fail?1:0)})().catch(e=>{console.error('HARNESS',e);process.exit(2)});
