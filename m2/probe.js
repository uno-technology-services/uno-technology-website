const {session}=require('./cdp');(async()=>{const b=await session('cashier@uno.local','Cashier123!');
await b.ev('unoRpc("shift_open",{opening_float:1000}).then(()=>1)');
await b.ev('addProduct("p-milk",2);addProduct("p-soap",1);1');
await b.ev('holdCart();1');await new Promise(r=>setTimeout(r,1000));
console.log(await b.ev('JSON.stringify(state.held)'), await b.ev('JSON.stringify(state.cart)'));
console.log(b.logs.join('|'));b.close()})()
