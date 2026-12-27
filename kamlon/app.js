// Car rental system demo. All state lives in `db`; every screen is redrawn from it.
{
const $=(s,r=document)=>r.querySelector(s), KEY='carrental-demo-v4'+(window.BOOK_ONLY?'-book':'');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const peso=n=>(n<0?'−':'')+'₱'+Math.abs(Math.round(n)).toLocaleString('en-US');
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const dt=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const today=()=>iso(new Date());
const add=(s,n)=>{const d=dt(s);d.setDate(d.getDate()+n);return iso(d)};
const diff=(a,b)=>Math.round((dt(b)-dt(a))/864e5);
const nice=s=>dt(s).toLocaleDateString('en-US',{month:'short',day:'numeric'});
const pl=(n,w)=>n+' '+w+(n===1?'':'s');
const uid=()=>Math.random().toString(36).slice(2,9);
const val=id=>$('#'+id)?.value.trim()??'', num=id=>Math.max(0,Number(val(id))||0);

/* ---------- sample data, always placed around today ---------- */
const CATS=['Gas','Car wash','Toll and parking','Maintenance','Tires','Repair','Loan payment','Insurance','Registration','Other'];
const TRIP=['Gas','Toll and parking']; // on a partner's car these come off before the split; other costs are charged to the owner
const COLORS=['#141414','#0a5cff','#0e7c66','#b3261e','#6d3bd1','#a8480b'];
const ONLY=!!window.BOOK_ONLY; // true on the separate page that renters open
const RULES={down:30,self:"Driver's license, Second valid ID",drv:'Valid ID',office:'',gcash:''};
const KAMLON={...RULES,office:'San Vicente, Sto. Tomas, Batangas (near Highland Residences entrance)',gcash:'0900 555 0100',name:'Kamlon Car Rental Services',place:'Sto. Tomas, Batangas',logo:true,color:'#141414',acc:'#d9ae09',tint:'#806100',owners:true};
function seed(){
  const T=today(),D=n=>add(T,n);
  const owners=[{id:'o1',name:'Rodel Magsino',where:'Dubai',share:70},{id:'o2',name:'Liza Dimaano',where:'Lipa City',share:70}];
  const cars=[
   ['vioss','Vios Silver','2022','sedan','#c9ccd1','NKA 1001',1900,0,95,210,38],
   ['viosr','Vios Red','2023','sedan','#b3201f','NKA 1002',1900,0,24,160,80],
   ['xpander','Xpander','2023','mpv','#2c2e33','NKA 1003',2800,0,130,190,46],
   ['avanza','Avanza','2022','mpv','#31564a','NKA 1004',2500,0,75,240,-4],
   ['urvan','Urvan','2021','van','#e6e8ea','NKA 1005',4000,0,180,140,65],
   ['hiace','Hiace','2021','van','#f1f1ee','NKA 1006',4500,0,160,12,100],
   ['mirage','Mirage','2020','hatch','#7f1d2d','NKA 1007',1700,'o1',220,90,70],
   ['innova','Innova','2019','mpv','#8d99a8','NKA 1008',3200,'o2',120,200,44]
  ].map(c=>({id:c[0],name:c[1],year:c[2],type:c[3],color:c[4],plate:c[5],rate:c[6],owner:c[7]||'',driverOnly:c[0]==='hiace',papers:{Registration:D(c[8]),Insurance:D(c[9]),'Next service':D(c[10])}}));
  const R=['Marco Villanueva','Aileen Castillo','Carlo Mendoza','Dennis Aquino','Ella Santos','Francis Ramos','Grace Bautista','Hannah Cruz','Ian Navarro','Joy Fernandez'].map((n,i)=>({name:n,phone:'0900 555 01'+[42,87,13,65,29,71,36,58,94,20][i]}));
  // car, start, days, renter, [driver, gas, unpaid, deposit state, extra]
  const raw=[
   ['xpander',-58,6,0],['xpander',-50,5,1],['xpander',-43,7,2],['xpander',-34,5,0],['xpander',-27,6,3],['xpander',-19,5,4],['xpander',-12,6,0],['xpander',-3,5,5],['xpander',4,3,6],
   ['vioss',-57,4,3],['vioss',-49,6,4],['vioss',-40,4,5],['vioss',-32,5,6],['vioss',-22,6,7],['vioss',-13,4,8],['vioss',-6,4,9,{un:3600}],['vioss',1,4,1],['vioss',7,3,8],
   ['hiace',-59,4,7,{dr:1,gas:4200}],['hiace',-50,5,8,{dr:1,gas:4600}],['hiace',-42,6,9,{dr:1,gas:5200}],['hiace',-32,5,1,{dr:1,gas:4800}],['hiace',-23,5,2,{dr:1,gas:4400}],['hiace',-14,7,3,{dr:1,gas:6100,held:1}],['hiace',-2,4,4,{dr:1,gas:3800}],['hiace',6,4,2,{dr:1}],
   ['viosr',-55,3,6],['viosr',-46,4,5],['viosr',-36,3,9],['viosr',-26,4,8],['viosr',-15,3,6],['viosr',-4,3,7,{late:1}],['viosr',3,3,9],
   ['avanza',-56,5,1],['avanza',-45,6,7],['avanza',-33,5,4],['avanza',-24,6,5],['avanza',-11,5,9,{held:1}],['avanza',-1,4,6],['avanza',5,5,3],
   ['urvan',-52,4,8],['urvan',-38,3,2],['urvan',-21,4,9,{dr:1,gas:3600}],['urvan',-9,4,2,{un:8000}],['urvan',2,4,7],
   ['mirage',-54,3,5],['mirage',-41,4,3],['mirage',-28,3,6],['mirage',-16,4,4],['mirage',0,3,8,{today:1}],['mirage',8,4,5],
   ['innova',-51,4,0],['innova',-37,5,5],['innova',-20,4,1],['innova',-10,4,3],['innova',-2,4,1],['innova',4,4,0]];
  let n=100;
  const bookings=raw.map(([car,s,d,r,o={}])=>{
    const c=cars.find(x=>x.id===car),rate=c.rate+(o.dr?1200:0),total=rate*d,rel=s<0,ret=rel&&s+d<=0&&!o.late,old=s<-30;
    const paid=rel?total-(o.un||0):Math.round(total*.3/100)*100;
    return{id:'b'+(++n),no:'CR-'+n,car,renter:R[r].name,phone:R[r].phone,start:D(s),end:D(s+d),rate,driver:o.dr?1200:0,gas:o.gas||0,addons:car==='hiace'&&s===-23?[{label:'Late return, 3 hours',amt:900}]:[],
      pays:car==='hiace'&&s===-2?[{amt:12800,date:D(-2),how:'Cash'},{amt:10000,date:D(0),how:'GCash'}]:paid?[{amt:paid+(car==='hiace'&&s===-23?900:0),date:D(rel?s:-1-(r+d)%6),how:r%2?'GCash':'Cash'}]:[],dep:{amt:rel||o.today?(c.rate>3000?5000:3000):0,state:ret&&!o.held?'settled':rel||o.today?'held':'none',less:0},released:rel,returned:ret,cancelled:false,paidOut:old&&ret&&!!c.owner};
  });
  bookings.push({id:'b'+(++n),no:'CR-'+n,car:'vioss',renter:'Karen Lopez',phone:'0900 555 0177',start:D(11),end:D(14),rate:1900,driver:0,gas:0,addons:[],pays:[],dep:{amt:3000,state:'none',less:0},released:false,returned:false,cancelled:false,paidOut:false,pending:true,place:'SM Lipa'});
  const last=bookings.at(-1);delete last.place;Object.assign(last,{how:'delivery',addr:'SM Lipa',docs:[{n:"Driver's license",ok:1},{n:'Second valid ID',ok:1}],down:1710,claim:{amt:1710,how:'GCash'}});
  bookings.push({...last,id:'b'+(++n),no:'CR-'+n,car:'viosr',renter:'Miguel Torres',phone:'0900 555 0139',start:D(9),end:D(12),how:'office',addr:'',docs:[{n:"Driver's license",ok:1},{n:'Second valid ID',ok:0}],claim:null,addons:[],pays:[],dep:{...last.dep}});
  const dv=(c,s,addr,amt)=>{const b=bookings.find(b=>b.car===c&&b.start===D(s));b.how='delivery';b.addr=addr;b.addons.push({k:'delivery',label:'Delivery to '+addr,amt,date:b.start})};dv('mirage',0,'Tanauan City',400);dv('vioss',1,'Lipa City',500);dv('urvan',2,'Batangas Pier',900);
  const payouts=owners.map(o=>({owner:o.id,name:o.name,date:D(-29),amt:bookings.filter(b=>b.paidOut&&cars.find(c=>c.id===b.car).owner===o.id).reduce((t,b)=>t+(base(b)-direct(b))*o.share/100,0)})).filter(p=>p.amt);
  const ex=[['hiace',-48,'Loan payment',26500],['hiace',-18,'Loan payment',26500],['hiace',-9,'Repair',18500],['hiace',-37,'Car wash',350],['hiace',-3,'Car wash',350],['viosr',-46,'Loan payment',13800],['viosr',-16,'Loan payment',13800],['vioss',-28,'Maintenance',4200],['vioss',-2,'Car wash',200],['xpander',-31,'Maintenance',3600],['xpander',-13,'Car wash',250],['xpander',0,'Car wash',250],['xpander',-5,'Toll and parking',420],['avanza',-20,'Tires',9600],['avanza',-6,'Car wash',250],['urvan',-12,'Maintenance',5200],['urvan',-4,'Car wash',350],['mirage',-14,'Maintenance',3400],['innova',-10,'Car wash',300],['innova',-3,'Maintenance',4100]];
  return{brand:{...KAMLON},owners,cars,bookings,notes:[],expenses:ex.map(e=>({id:uid(),car:e[0],date:D(e[1]),cat:e[2],amt:e[3],note:'',paidOut:false})),payouts};
}
let db,touched=false,ui;
/* ---------- the rules ---------- */
const car=id=>db.cars.find(c=>c.id===id), bk=id=>db.bookings.find(b=>b.id===id), own=id=>db.owners.find(o=>o.id===id);
const priceOf=(c,drv)=>c.rate+(drv||c.driverOnly?1200:0);
const nights=b=>Math.max(1,diff(b.start,b.end));
const total=b=>nights(b)*b.rate+b.addons.reduce((s,a)=>s+a.amt,0);
const paid=b=>b.pays.reduce((s,p)=>s+p.amt,0);
const bal=b=>b.cancelled?0:total(b)-paid(b);
const direct=b=>nights(b)*b.driver+b.gas;
// a booking only reaches the calendar once its documents and downpayment are in
const docsFor=drv=>(drv?db.brand.drv:db.brand.self).split(',').map(x=>x.trim()).filter(Boolean);
const deliv=b=>b.addons.filter(a=>a.k==='delivery').reduce((s,a)=>s+a.amt,0), base=b=>total(b)-deliv(b); // the delivery fee is not shared with the car's owner
const downOf=t=>Math.round(t*db.brand.down/100);
const need=b=>[(b.docs||[]).some(d=>!d.ok)&&'documents',!b.claim&&paid(b)<(b.down||0)&&'downpayment'].filter(Boolean);
const holds=b=>!!b.pending&&!b.cancelled&&(b.down?!need(b).includes('downpayment'):!need(b).length);
const status=b=>b.cancelled?'Cancelled':b.pending?(holds(b)?'On hold':'Waiting'):b.returned?'Returned':b.released?(b.end<today()?'Late':'Out'):'Reserved';
const last=b=>b.end>b.start?b.end:add(b.start,1);
// a car still out past its due date blocks every day until it is actually back
const busyTo=b=>status(b)==='Late'?add(today(),1):last(b);
const clash=(carId,s,e,skip)=>{const e2=e>s?e:add(s,1);return db.bookings.filter(b=>b.car===carId&&b.id!==skip&&!b.cancelled&&(!b.pending||holds(b))&&b.start<e2&&s<busyTo(b))};
function span(per=ui.per,at=ui.at){
  const T=today();if(at>T)at=T;let a=at,b=at;
  if(per==='week'){a=add(at,-(dt(at).getDay()+6)%7);b=add(a,6)}
  if(per==='month'){a=at.slice(0,8)+'01';const d=dt(a);b=iso(new Date(d.getFullYear(),d.getMonth()+1,0))}
  return{a,b,to:b>T?T:b};
}
function calc(c,a,b){
  const o=own(c.owner),sh=o?o.share/100:0,inr=d=>d>=a&&d<=b;let rent=0,driver=0,gas=0,days=0,dl=0;
  for(const k of db.bookings){if(k.car!==c.id||!k.released||k.cancelled||k.start>b)continue;
    for(let i=0,n=nights(k);i<n;i++)if(inr(add(k.start,i))){rent+=k.rate;driver+=k.driver;days++}
    if(inr(k.start))gas+=k.gas;for(const x of k.addons)if(inr(x.date||k.end)){rent+=x.amt;if(x.k==='delivery')dl+=x.amt}}
  const ex=db.expenses.filter(e=>e.car===c.id&&inr(e.date)),trip=ex.filter(e=>!o||TRIP.includes(e.cat)),charged=ex.filter(e=>o&&!TRIP.includes(e.cat)).reduce((s,e)=>s+e.amt,0);
  const cost=driver+gas+trip.reduce((s,e)=>s+e.amt,0),ownerCut=(rent-dl-cost)*sh;
  return{c,o,rent,driver,gas,trip,charged,cost,ownerCut,days,profit:rent-cost-ownerCut};
}
const calcAll=(a,b)=>db.cars.map(c=>calc(c,a,b));
const profitOn=(a,b)=>calcAll(a,b).reduce((s,x)=>s+x.profit,0);
function ownerDue(o){
  const ids=db.cars.filter(c=>c.owner===o.id).map(c=>c.id),mine=db.bookings.filter(b=>ids.includes(b.car)&&b.released&&!b.cancelled&&!b.paidOut);
  const ready=mine.filter(b=>b.returned&&bal(b)<=0),wait=mine.length-ready.length,ex=db.expenses.filter(e=>ids.includes(e.car)&&!e.paidOut);
  const trip=ex.filter(e=>TRIP.includes(e.cat)).reduce((s,e)=>s+e.amt,0),net=ready.reduce((s,b)=>s+base(b)-direct(b),0)-trip,cut=net*o.share/100,rest=ex.filter(e=>!TRIP.includes(e.cat)),less=rest.reduce((s,e)=>s+e.amt,0);
  return{ready,wait,ex,rest,trip,net,cut,less,due:cut-less};
}
function attention(){
  const T=today(),a=[];
  for(const b of db.bookings){ if(b.cancelled)continue; const c=car(b.car),s=status(b),n=`${c.name}, ${b.renter}`;
    if(b.pending){const w=need(b);a.push(w.length?[.6,'Waiting for '+w.join(' and '),n,'','Follow up',b.id]:[.5,'New booking request',n,'','Review',b.id]);continue}
    if(s==='Late')a.push([0,'Late return',n,`Due back ${nice(b.end)}, ${pl(diff(b.end,T),'day')} late`,'Return',b.id,1]);
    else if(s==='Out'&&b.end===T)a.push([1,'Back today',n,'Check the car, then settle the deposit','Return',b.id]);
    else if(s==='Reserved'&&b.start<=T)a.push([1,b.how==='delivery'?'Deliver today':'Going out today',b.how==='delivery'?n+', '+b.addr:n,`Balance ${peso(bal(b))}`,'Release',b.id]);
    if(b.returned&&bal(b)>0)a.push([2,'Unpaid '+peso(bal(b)),n,`Returned ${nice(b.end)}`,'Collect',b.id,1]);
    if(b.returned&&b.dep.state==='held')a.push([3,'Deposit to settle '+peso(b.dep.amt),n,`Car back ${nice(b.end)}`,'Settle',b.id]);
  }
  for(const c of db.cars)for(const[k,d]of Object.entries(c.papers)){if(!d)continue;const n=diff(T,d);if(n<=30)a.push([n<0?1.5:4,`${k} ${n<0?'overdue':'due '+nice(d)}`,`${c.name} ${c.plate}`,n<0?`${pl(-n,'day')} past ${nice(d)}`:`In ${pl(n,'day')}`,'Update','car:'+c.id,n<0])}
  return a.sort((x,y)=>x[0]-y[0]);
}

try{db=JSON.parse(localStorage.getItem(KEY));touched=!!db}catch{}
if(!db?.cars)db=seed();
ui={view:'home',per:'day',at:today(),note:'',filter:'All',from:-3,form:null,req:null};

const WORDS=[[/\b(loan|amorti[sz]ation|monthly)\b/,'Loan payment'],[/\b(gas|fuel|diesel|gasoline)\b/,'Gas'],[/\bwash/,'Car wash'],[/\b(toll|parking|rfid)\b/,'Toll and parking'],[/\b(tires?|tyres?)\b/,'Tires'],[/\b(oil|service|maintenance|brakes?|battery|tune)\b/,'Maintenance'],[/\b(repair|paint|dent|bumper|dealer|aircon)/,'Repair'],[/\binsurance\b/,'Insurance'],[/\b(registration|lto)\b/,'Registration']];
function parse(text){
  const t=' '+text.toLowerCase().trim()+' ';if(t.length<4)return null;
  const has=w=>new RegExp('(^|[^a-z0-9])'+w.replace(/[^a-z0-9 ]/g,'.')+'([^a-z0-9]|$)').test(t);
  const words=k=>k.name.toLowerCase().split(' '),full=db.cars.filter(k=>has(k.plate.toLowerCase())||words(k).every(has)),some=full.length?full:db.cars.filter(k=>has(words(k)[0]));
  let c=some.length===1?some[0]:null,u=t;for(const k of some)u=u.replace(k.plate.toLowerCase(),' ');
  const m=[...u.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k\b)?/g)].pop(),amt=m?Math.round(+m[1].replace(/,/g,'')*(m[2]?1000:1)):0;
  const live=db.bookings.filter(b=>!b.cancelled&&!b.pending),who=live.filter(b=>b.renter.toLowerCase().split(/\s+/).some(w=>w.length>2&&!['test','renter'].includes(w)&&has(w))&&(!some.length||some.some(k=>k.id===b.car)));if(!c&&some.length>1&&new Set(who.map(b=>b.car)).size===1)c=car(who[0].car);
  const cat=WORDS.find(w=>w[0].test(t))?.[1],date=/\byesterday\b/.test(t)?add(today(),-1):today(),when=date===today()?'today':'yesterday';
  const mine=who.length?who:c?live.filter(b=>b.car===c.id):[],owes=mine.filter(b=>bal(b)>0).sort((a,b)=>b.released-a.released||a.start.localeCompare(b.start))[0];
  if(cat&&amt&&c)return{k:'exp',c,cat,amt,date,say:`<b>Expense</b> ${esc(c.name)}, ${cat}, ${peso(amt)}, ${when}`};
  if(amt&&!who.length&&(cat||some.length>1))return{k:'ask',cs:some.length>1?some:db.cars};
  if(/\b(back|returned)\b/.test(t)){const b=mine.find(b=>b.released&&!b.returned);if(b)return{k:'back',b,say:`<b>Car is back</b> ${esc(car(b.car).name)}, ${esc(b.renter)}`}}
  if(amt&&(who.length||/\b(paid|payment|received|collected|gcash|maya)\b/.test(t))&&owes){const how=/gcash/.test(t)?'GCash':/maya/.test(t)?'Maya':/bank|transfer/.test(t)?'Bank transfer':'Cash',a=Math.min(amt,bal(owes));return{k:'pay',b:owes,amt:a,how,date,say:`<b>Payment</b> ${esc(owes.renter)}, ${esc(car(owes.car).name)}, ${peso(a)}, ${how}`}}
  if(c&&amt)return{k:'exp',c,cat:'Other',amt,date,say:`<b>Expense</b> ${esc(c.name)}, Other, ${peso(amt)}, ${when}`};
  return{k:'note',date,say:'<b>Note</b> Saved to today'};
}
function preview(){const p=parse(ui.note);$('#np').innerHTML=!p?'Type it like a note. The app files it for you.':p.k==='ask'?'Which car? &nbsp;'+p.cs.map(c=>`<button data-addcar="${esc(c.name)}">${esc(c.name)}</button>`).join(''):p.say;$('#nsave').disabled=!p||p.k==='ask'}
function saveNote(){
  const p=parse(ui.note),raw=ui.note.trim();if(!p||p.k==='ask')return;ui.note='';ui.per='day';ui.at=today();
  if(p.k==='exp')change(`${p.cat} ${peso(p.amt)} saved`,()=>db.expenses.push({id:uid(),car:p.c.id,date:p.date,cat:p.cat,amt:p.amt,note:'',paidOut:false,t:Date.now()}));
  else if(p.k==='pay')change(`${peso(p.amt)} payment saved`,()=>p.b.pays.push({amt:p.amt,date:p.date,how:p.how,t:Date.now()}));
  else if(p.k==='back'){change('Car is back',()=>{p.b.returned=true;if(today()>p.b.end)p.b.end=today()});bookSheet(p.b.id)}
  else change('Note saved',()=>(db.notes??=[]).push({id:uid(),date:p.date,text:raw,t:Date.now()}));
}
// everything that happened between two dates, newest first
function activity(a,b){
  const L=[],inr=d=>d>=a&&d<=b;
  for(const k of db.bookings){if(k.cancelled||k.pending)continue;const c=car(k.car).name;
    k.pays.forEach(p=>inr(p.date)&&p.how!=='Deposit'&&L.push({d:p.date,t:p.t||3,h:'Payment',s:`${k.renter}, ${c}, ${p.how}`,v:p.amt,bk:k.id}));
    if(k.released&&inr(k.start))L.push({d:k.start,t:2,h:'Car out',s:`${c}, ${k.renter}`,bk:k.id});
    if(k.returned&&inr(k.end))L.push({d:k.end,t:1,h:'Car back',s:`${c}, ${k.renter}`,bk:k.id})}
  db.expenses.forEach(e=>inr(e.date)&&L.push({d:e.date,t:e.t||2.5,h:e.cat,s:car(e.car).name,v:-e.amt,car:e.car}));
  (db.notes||[]).forEach(n=>inr(n.date)&&L.push({d:n.date,t:n.t,h:'Note',s:n.text}));
  return L.sort((x,y)=>y.d.localeCompare(x.d)||y.t-x.t);
}
function sheetText(a,b){
  const R=[['Date','Type','Details','In','Out']];activity(a,b).reverse().forEach(x=>R.push([x.d,x.h,x.s,x.v>0?x.v:'',x.v<0?-x.v:'']));
  const all=calcAll(a,b),k=f=>Math.round(all.reduce((s,x)=>s+x[f],0));R.push([],['Rental earned','','',k('rent')],['Expenses','','','',k('cost')],["Owners' share",'','','',k('ownerCut')],['Profit','','',k('profit')]);
  return R.map(r=>r.join('\t')).join('\n');
}
/* ---------- drawing ---------- */
const BODY={ // body, front glass, rear glass, wheels, x shift of the tail light, y shift of the lights
 sedan:['M5 42C4 35 6 31 13 29C23 26 33 24.5 44 23.5C55 15 65 11 79 11C95 11 106 16 116 23C126 23.5 136 25 141 28C145 31 145 36 144.500 42C144.400 45 142 46 139 46L10 46C7 46 5.200 45 5 42Z','M51 23.200C59 17 66 14 76 13.800L76 23Z','M79.500 13.800C91 14 100 17.500 108 23L79.500 23Z',[34,116],0,0],
 hatch:['M14 42C13 34 15 30 22 28C30 26 38 25 47 24C56 13 66 9 82 9C104 9 117 11 124 22C131 25 134 30 134 42C134 45 132 46 129 46L19 46C16 46 14 45 14 42Z','M54 23.500C61 15.500 68 12 79 12L79 23Z','M82.500 12C102 12 110 14 117 22.500L82.500 23Z',[40,110],-10.500,-1],
 mpv:['M5 42C4 33 6 28 13 26C21 24 30 23 38 22C49 10 60 6 77 6L118 6.500C130 7 135 12 139 22C144 26 145 32 144.500 42C144.400 45 142 46 139 46L10 46C7 46 5.200 45 5 42Z','M45 21.500C54 12 62 9.200 73 9.200L73 21Z','M76.500 9.200L102 9.400L104 21L76.500 21Z M106 9.500L117 9.600C126 10 129.500 14 132 21L108 21Z',[33,116],0,-3],
 suv:['M5 40C4 30 6 25 14 23C22 21 32 20 41 19.500C51 8 60 4 77 4L116 4.500C129 5 134 10 138 19C143 23 144.500 30 144.500 40C144.400 43 142 44 139 44L10 44C7 44 5.200 43 5 40Z','M48 19C56 9.800 63 7.200 73 7.200L73 19Z','M76.500 7.200L101 7.300L103 19L76.500 19Z M105 7.400L115 7.500C124 8 128 12 130.500 19L107 19Z',[33,115],0,-6],
 van:['M5 42L5 33C5.500 26 9 22 15 19.500C25 7 32 3 46 3L135 3C141 3 144.500 6 144.500 13L144.500 42C144.500 45 142 46 139 46L10 46C7 46 5 45 5 42Z','M21 20C29 9.500 36 6.500 46 6.500L50 6.500L50 20Z','M54 6.500L82 6.500L82 20L54 20Z M85.500 6.500L111 6.500L111 20L85.500 20Z M114.500 6.500L134 6.500C139 6.500 141 8.500 141 12L141 20L114.500 20Z',[30,117],0,0]};
let gid=0;
function carSvg(t,col){const[b,w1,w2,wx,tx,ly]=BODY[t]||BODY.sedan,g='g'+(++gid),c=esc(col),wy=t==='suv'?45:46,hx=t==='hatch'?9:0;
 return`<svg viewBox="0 0 149 60" aria-hidden="true"><defs><linearGradient id="${g}" x2="0" y2="1"><stop style="stop-color:color-mix(in srgb,${c} 62%,#fff)"/><stop offset=".42" stop-color="${c}"/><stop offset=".62" style="stop-color:color-mix(in srgb,${c} 86%,#fff)"/><stop offset="1" style="stop-color:color-mix(in srgb,${c} 58%,#000)"/></linearGradient><linearGradient id="${g}w" x2="1" y2="1"><stop stop-color="#5b6b7c"/><stop offset=".5" stop-color="#1d2630"/><stop offset="1" stop-color="#2c3845"/></linearGradient><radialGradient id="${g}s"><stop stop-opacity=".34"/><stop offset="1" stop-opacity="0"/></radialGradient></defs>
 <ellipse cx="75" cy="55.500" rx="73" ry="4.300" fill="url(#${g}s)"/><path d="${b}" fill="url(#${g})" stroke="#000" stroke-opacity=".22" stroke-width=".5"/><path d="${w1} ${w2}" fill="url(#${g}w)"/>
 <path d="M${22+hx} ${33+ly}C${52+hx} ${30.500+ly} ${96+tx} ${30.500+ly} ${132+tx} ${32.500+ly}" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width=".7"/><path d="M${wx[0]+13} 43.500H${wx[1]-13}" stroke="#000" stroke-opacity=".35" stroke-width="1.400"/>
 <path d="M${t==='van'?52:74.800} ${t==='van'?20:22}V42.500M${wx[1]-13} ${24}V34" stroke="#000" stroke-opacity=".22" stroke-width=".6"/><path d="M${t==='van'?43:67} ${29.500+ly/2}h5M${t==='van'?86:94} ${29.500+ly/2}h5" stroke="#000" stroke-opacity=".45" stroke-width="1.100" stroke-linecap="round"/>
 <path d="M${7+hx} ${32.500+ly}C${11+hx} ${30+ly} ${16+hx} ${29+ly} ${22+hx} ${28.800+ly}L${19+hx} ${32+ly}Z" fill="#fffbe8" stroke="#0004" stroke-width=".4"/><path d="M${143.200+tx} ${30+ly}L${135+tx} ${29+ly}L${137+tx} ${32.500+ly}L${144.300+tx} ${34+ly}Z" fill="#e03127"/><path d="M${8+hx} 40.500h9" stroke="#0007" stroke-width="1.600" stroke-linecap="round"/>
 ${wx.map(x=>`<path d="M${x-12.300} 46A12.300 12.300 0 0 1 ${x+12.300} 46Z" fill="#0d0e10"/><circle cx="${x}" cy="${wy}" r="10" fill="#17181a"/><circle cx="${x}" cy="${wy}" r="7" fill="#d5d8dc"/><circle cx="${x}" cy="${wy}" r="6" fill="#2a2c30"/>${[0,72,144,216,288].map(d=>`<path d="M${x-.9} ${wy}L${x-1.500} ${wy-6.300}H${x+1.500}L${x+.9} ${wy}Z" fill="#d5d8dc" transform="rotate(${d} ${x} ${wy})"/>`).join('')}<circle cx="${x}" cy="${wy}" r="1.500" fill="#8b9097"/>`).join('')}</svg>`}
const thumb=c=>`<span class="car">${carSvg(c.type,c.color)}</span>`;
const pill=b=>{const s=status(b);return`<span class="pill ${s==='Late'?'b':s==='Out'?'a':''}">${s}</span>`};
const MON=d=>dt(d).toLocaleDateString('en-US',{month:'long'}),short=n=>Math.abs(n)>=1000?(n/1000).toFixed(Math.abs(n)>=10000?0:1).replace(/\.0$/,'')+'k':String(Math.round(n));
function label(){const{a,b}=span(),T=today(),w=span('week',T);
  if(ui.per==='day')return a===T?'Today, '+nice(a):a===add(T,-1)?'Yesterday, '+nice(a):dt(a).toLocaleDateString('en-US',{weekday:'long',month:'short',day:'numeric'});
  if(ui.per==='week')return(a===w.a?'This week, ':'Week of ')+(a===w.a?nice(a)+' to '+nice(b):nice(a));
  return a.slice(0,7)===T.slice(0,7)?'This month, '+MON(a):MON(a)+' '+a.slice(0,4)}
const period=(bare)=>`<div class="per"><div class="seg" role="group" aria-label="Period">${['day','week','month'].map(p=>`<button data-per="${p}" aria-pressed="${ui.per===p}">${p[0].toUpperCase()+p.slice(1)}</button>`).join('')}</div><button class="ic" data-step="-1" aria-label="Previous ${ui.per}">‹</button><button class="ic" data-step="1" aria-label="Next ${ui.per}" ${span().b>=today()?'disabled':''}>›</button>${bare?'':`<p>${label()}</p>`}</div>`;
function chart(){
  const w=ui.per==='month'?span():span('week'),T=today(),cur=span(),D=[];for(let d=w.a;d<=w.b;d=add(d,1))D.push({d,v:d>T?null:profitOn(d,d)});
  const up=Math.max(1,...D.map(x=>x.v||0)),dn=Math.max(0,...D.map(x=>-(x.v||0))),lim=Math.min(dn,up*1.2),R=up+lim,z=lim/R*88,mo=ui.per==='month';
  return`<div class="ch ${mo?'mo':''}" role="group" aria-label="Profit each day">${D.map(x=>{const on=x.v!==null&&(ui.per!=='day'||x.d===cur.a),n=x.v===null?0:x.v>=0?x.v/R*88:Math.min(-x.v,lim)/R*88,day=dt(x.d).getDate();return`<button data-day="${x.d}" class="${on?'on':''}" ${x.v===null?'disabled':''} aria-label="${nice(x.d)}, ${x.v===null?'not yet':peso(x.v)}"><div class="pl">${x.v===null?'':`<i class="${x.v<0?'ng':''}" style="${x.v>=0?`bottom:${z}%;height:max(3px,${n}%)`:`top:${100-z}%;height:max(3px,${n}%)`}"></i>${mo?'':`<em style="bottom:calc(${x.v>=0?z+n:z}% + 4px)">${short(x.v)}</em>`}`}</div><span>${mo?(day%7===1?day:''):dt(x.d).toLocaleDateString('en-US',{weekday:'short'})}</span></button>`}).join('')}</div>`;
}

function board(list=db.cars,priv){
  const T=today(),s=add(T,priv?0:ui.from),D=[...Array(14)].map((_,i)=>add(s,i));
  return`<section class="card"><div class="hd"><h2>${priv?'Next 14 days':'Schedule'}</h2>${priv?'':`<span class="sp"></span><button class="ic" data-shift="-7" aria-label="Earlier">‹</button><button class="btn t td" data-shift="0">Today</button><button class="ic" data-shift="7" aria-label="Later">›</button>`}</div>
  <div class="bd"><span></span><div class="days">${D.map(d=>`<span class="${d===T?'now':''}">${dt(d).toLocaleDateString('en-US',{weekday:'narrow'})}<br>${dt(d).getDate()}</span>`).join('')}</div>
  ${list.map(c=>`<div class="nm">${esc(c.name)}</div><div class="lane">${priv?'':D.map(d=>`<button data-new="${c.id}|${d}" aria-label="Book ${esc(c.name)} on ${nice(d)}" ${d<T?'disabled':''}></button>`).join('')}${db.bookings.filter(b=>b.car===c.id&&!b.cancelled&&(!b.pending||!priv&&holds(b))&&b.start<=D[13]&&busyTo(b)>s).map(b=>{const a=Math.max(0,diff(s,b.start)),z=Math.min(14,diff(s,busyTo(b))),st=status(b);if(priv)return`<span class="bk ${st==='Reserved'?'rs':st==='Returned'?'dn':''}" style="left:calc(${a/14*100}% + 2px);width:calc(${(z-a)/14*100}% - 4px)">${st==='Late'?'Out':st}</span>`;return`<button class="bk ${{Reserved:'rs',Returned:'dn',Late:'lt','On hold':'ho'}[st]||''}" style="left:calc(${a/14*100}% + 2px);width:calc(${(z-a)/14*100}% - 4px)" data-bk="${b.id}" aria-label="${esc(b.renter)}, ${st}">${esc(b.renter.split(' ')[0])}</button>`}).join('')}</div>`).join('')}</div>
  ${priv?'':'<p class="m" style="margin-top:12px">Tap a free day to book it. Striped means on hold.</p>'}</section>`;
}
const VIEWS={
home(){
  if(!db.cars.length)return empty('Add your first car','Once a car is in, you can take bookings and see its profit.','<button class="btn" data-act="carform">Add a car</button>');
  const{a,to}=span(),st=calcAll(a,to).sort((x,y)=>y.profit-x.profit),sum=k=>st.reduce((s,x)=>s+x[k],0),top=st[0],busy=[...st].sort((x,y)=>y.rent-x.rent)[0],mx=Math.max(1,...st.map(x=>x.rent)),at=attention(),act=activity(a,to),P=sum('profit'),day=ui.per==='day';
  const out=st.filter(x=>x.days).length,say=!sum('rent')?'No cars were out.':day?`${pl(out,'car')} on the road.`:busy.c!==top.c?`${esc(busy.c.name)} earned the most rental, but ${esc(top.c.name)} left the most profit.`:`${esc(top.c.name)} earned the most rental and left the most profit.`;
  const cats={};st.forEach(x=>{if(x.driver)cats['Driver pay']=(cats['Driver pay']||0)+x.driver;if(x.gas)cats.Gas=(cats.Gas||0)+x.gas;x.trip.forEach(e=>cats[e.cat]=(cats[e.cat]||0)+e.amt)});
  const ow=db.owners.map(o=>[o,st.filter(x=>x.o===o).reduce((s,x)=>s+x.ownerCut,0)]).filter(x=>x[1]),ch=sum('charged'),show=ui.all?at:at.slice(0,4),acts=ui.allact?act:act.slice(0,5);
  return`<div class="ask"><input id="note" autocomplete="off" enterkeyhint="done" aria-label="Type a note" placeholder="Hiace gas 3500" value="${esc(ui.note)}"><button class="btn" id="nsave" data-act="note" disabled>Save</button><div id="np" aria-live="polite"></div></div>
  <section class="hero"><div>${period(1)}<p class="pf">Profit <span>${label()}</span></p><div class="big ${P<0?'neg':''}">${peso(P)}</div><p class="say">${say}</p>
   <div class="facts"><span><b>${peso(sum('rent'))}</b><small>Rental</small></span><span><b>${peso(sum('cost'))}</b><small>Expenses</small></span>${db.brand.owners?`<span><b>${peso(sum('ownerCut'))}</b><small>Owners' share</small></span>`:''}</div></div>${chart()}</section>
  <div class="two"><section class="card"><div class="hd"><h2>How it adds up</h2></div><div class="sum" id="adds"><div><span>Rental</span><span>${peso(sum('rent'))}</span></div>${Object.entries(cats).sort((x,y)=>y[1]-x[1]).map(([k,v])=>`<div><span>${esc(k)}</span><span>${peso(-v)}</span></div>`).join('')}${ow.map(([o,v])=>`<div><span>${esc(o.name)}'s ${o.share}%</span><span>${peso(-v)}</span></div>`).join('')}<div class="tt"><span>Profit</span><span class="${P<0?'neg':''}">${peso(P)}</span></div></div>${ch?`<p class="m">${peso(ch)} more in repairs and upkeep is charged to the car owners.</p>`:''}<button class="more" data-act="sheet">Copy to my spreadsheet</button></section>
  <section class="card"><div class="hd"><h2>${day?(a===today()?"Today's activity":'Activity'):'Activity'}</h2></div>${acts.map(x=>`<${x.bk||x.car?'button':'div'} class="li" ${x.bk?`data-bk="${x.bk}"`:x.car?`data-car="${x.car}"`:''}><div><b style="font-weight:500">${esc(x.h)}</b><br><small>${esc(x.s)}${day?'':', '+nice(x.d)}</small></div>${x.v?`<b class="${x.v<0?'':''}" style="font-weight:500">${x.v>0?'+':''}${peso(x.v)}</b>`:''}</${x.bk||x.car?'button':'div'}>`).join('')||'<p class="m">Nothing recorded yet.</p>'}${act.length>5?`<button class="more" data-act="allact">${ui.allact?'Show less':`Show all ${act.length}`}</button>`:''}</section></div>
  <div class="two"><section class="card"><div class="hd"><h2>To do</h2></div>${at.length?show.map(a=>`<button class="li" ${a[5].startsWith('car:')?`data-car="${a[5].slice(4)}"`:`data-bk="${a[5]}"`}><div><b class="${a[6]?'neg':''}">${esc(a[1])}</b><br><small>${esc(a[2])}</small></div><span class="go">${a[4]}</span></button>`).join('')+(at.length>4?`<button class="more" data-act="all">${ui.all?'Show less':`Show all ${at.length}`}</button>`:''):'<p class="m">All clear.</p>'}</section>
  <section class="card" id="percar"><div class="hd"><h2>Profit per car</h2></div>
  ${st.map(x=>`<button class="li" data-car="${x.c.id}">${thumb(x.c)}<div><div class="row"><span>${esc(x.c.name)}</span><b class="sp ${x.profit<0?'neg':''}">${peso(x.profit)}</b></div>${x.rent?`<div class="bar" style="width:${Math.max(4,x.rent/mx*100)}%"><i style="width:${Math.max(0,Math.min(100,x.profit/x.rent*100))}%"></i></div>`:''}<small>${x.rent?`from ${peso(x.rent)} rental`:'No rental'}</small></div></button>`).join('')}</section></div>
  ${board()}
  <p class="m" style="margin-top:44px">Demo. Names and figures are samples.</p>`;
},
bookings(){
  const F=['All','On hold','Waiting','Out','Reserved','Late','Unpaid','Returned','Cancelled'],ok=b=>ui.filter==='All'?!b.cancelled:ui.filter==='Unpaid'?b.released&&bal(b)>0:status(b)===ui.filter;
  const q=(ui.q||'').toLowerCase(),ls=db.bookings.filter(ok).filter(b=>!q||(b.renter+b.no+b.phone+car(b.car).name).toLowerCase().includes(q)).sort((a,b)=>b.start.localeCompare(a.start));
  return`<div class="pt"><h1>Bookings</h1><button class="btn t sp" data-go="book">Renter page</button><button class="btn" data-act="new">New</button></div>
  <input id="q" type="search" placeholder="Search renter, car or number" aria-label="Search bookings" value="${esc(ui.q||'')}" >
  <div class="chips">${F.map(f=>`<button data-filter="${f}" aria-pressed="${ui.filter===f}">${f}</button>`).join('')}</div>
  <section class="card" id="bl">${ls.length?ls.map(b=>`<button class="li" data-bk="${b.id}">${thumb(car(b.car))}<div><b>${esc(b.renter)}</b><br><small>${esc(car(b.car).name)}, ${nice(b.start)} to ${nice(b.end)}</small></div><div class="r">${pill(b)}<br><small class="${b.released&&bal(b)>0?'neg':''}">${b.pending&&!b.cancelled?peso(total(b)):bal(b)>0&&!b.cancelled?peso(bal(b))+' left':b.cancelled?'':'Paid'}</small></div></button>`).join(''):'<p class="m" style="padding:20px 0;text-align:center">No bookings here.</p>'}</section>`;
},
cars(){
  return`<div class="pt"><h1>Cars</h1><button class="btn sp" data-act="carform">Add a car</button></div><div style="margin-bottom:26px">${period()}</div>
  ${db.cars.length?`<div class="cars">${db.cars.map(c=>{const{a,to}=span(),x=calc(c,a,to),out=db.bookings.find(b=>b.car===c.id&&b.released&&!b.returned&&!b.cancelled);return`<button class="card" data-car="${c.id}">${carSvg(c.type,c.color)}<div class="row"><h2>${esc(c.name)}</h2><span class="pill sp ${out?(status(out)==='Late'?'b':'a'):''}">${out?(status(out)==='Late'?'Late':'Out until '+nice(out.end)):'In garage'}</span></div><div class="row" style="margin-top:2px"><span class="${x.profit<0?'neg':''}" style="font-size:17px">${peso(x.profit)} profit</span><small class="sp">${pl(x.days,'day')} booked</small></div></button>`}).join('')}</div>`:empty('No cars yet','Add the first one to start taking bookings.','')}`;
},
expenses(){
  const{a,to}=span(),ls=db.expenses.filter(e=>e.date>=a&&e.date<=to).sort((a,b)=>b.date.localeCompare(a.date)),by={};ls.forEach(e=>by[e.cat]=(by[e.cat]||0)+e.amt);
  const c=Object.entries(by).sort((a,b)=>b[1]-a[1]),mx=c[0]?.[1]||1;
  return`<div class="pt"><h1>Expenses</h1><button class="btn sp" data-act="exp" ${db.cars.length?'':'disabled'}>Add expense</button></div><div style="margin-bottom:26px">${period()}</div>
  <div class="two" style="margin-top:0"><section class="card"><small>Total car expenses</small><div class="n" style="font-size:44px;margin:2px 0 20px">${peso(ls.reduce((s,e)=>s+e.amt,0))}</div>${c.map(([k,v])=>`<div style="padding:8px 0"><div class="row"><span>${k}</span><b class="sp">${peso(v)}</b></div><div class="bar"><i style="width:${v/mx*100}%"></i></div></div>`).join('')}<p class="m" style="margin-top:12px">Driver pay and gas set on a booking are counted on Home.</p></section>
  <section class="card"><h2 style="margin-bottom:8px">Recent</h2>${ls.map(e=>`<div class="li">${thumb(car(e.car))}<div><b>${esc(e.cat)}</b><br><small>${esc(car(e.car).name)}, ${nice(e.date)}${e.note?', '+esc(e.note):''}${car(e.car).owner?'. Charged to owner':''}</small></div><b>${peso(e.amt)}</b><button class="btn t" data-delexp="${e.id}" aria-label="Delete ${esc(e.cat)} ${peso(e.amt)}">✕</button></div>`).join('')||'<p class="m">Nothing recorded for this time.</p>'}</section></div>`;
},
owners(){
  return`<div class="pt"><h1>Owners</h1><button class="btn sp" data-act="owner">Add an owner</button></div>
  
  ${db.owners.length?`<div class="two" style="margin-top:0">${db.owners.map(o=>{const d=ownerDue(o),cs=db.cars.filter(c=>c.owner===o.id);return`<section class="card"><div class="row"><div><h2>${esc(o.name)}</h2><small>${esc(o.where)}${o.where?', ':''}${o.share}% share</small></div></div>
   <div class="row" style="margin:14px 0 6px">${cs.map(c=>`<div style="flex:0 1 130px">${carSvg(c.type,c.color)}<small>${esc(c.name)}</small></div>`).join('')||'<small>No cars linked yet. Choose this owner when you add or edit a car.</small>'}</div>
   <div class="sum" style="margin-top:12px"><div><span>${pl(d.ready.length,'finished booking')}, after driver and gas</span><b>${peso(d.net)}</b></div><div><span>Owner's ${o.share}%</span><b>${peso(d.cut)}</b></div><div><span>Car costs you paid</span><b>${peso(-d.less)}</b></div><div class="tt"><span>To pay</span><span class="${d.due<0?'neg':''}">${peso(d.due)}</span></div></div>
   ${d.wait?`<p class="m">${pl(d.wait,'more booking')} will count once returned and fully paid.</p>`:''}
   <button class="btn t" style="padding:0;margin-top:8px" data-oview="${o.id}">See what this owner sees</button><div class="acts"><button class="btn q" data-stmt="${o.id}">View statement</button><button class="btn" data-payout="${o.id}" ${d.due>0?'':'disabled'}>Mark as paid</button></div></section>`}).join('')}</div>`:empty('No partner owners yet','Add someone who lends you a car, then link the car to them.','')}
  ${db.payouts.length?`<section class="card" style="margin-top:16px"><h2>Paid out</h2>${db.payouts.map(p=>`<div class="li"><div><b>${esc(p.name)}</b><br><small>${nice(p.date)}</small></div><b>${peso(p.amt)}</b></div>`).join('')}</section>`:''}`;
},
book(){ // what a renter sees: only free cars and prices, never other renters
  if(ui.sent){const b=bk(ui.sent);if(b)return`<div style="text-align:center;padding:40px 0"><div style="max-width:380px;margin:auto">${carSvg(car(b.car).type,car(b.car).color)}</div><h1 class="lead" style="margin:20px auto 12px">Request sent</h1><p class="m" style="font-size:18px">${esc(car(b.car).name)}, ${nice(b.start)} to ${nice(b.end)}. ${esc(db.brand.name)} will check your documents and downpayment, then confirm. The car is held for you until then.</p><div class="acts" style="max-width:420px;margin:28px auto 0">${ONLY?'':'<button class="btn" data-act="seereq">See it in the app</button>'}<button class="btn q" data-act="again">Book another</button></div>${ONLY?'<p class="m" style="margin-top:28px">Sample page. Nothing was sent.</p>':''}</div>`}
  const r=ui.req,foot=ONLY?'<p class="m" style="margin-top:44px">Sample page. Requests are not sent yet.</p>':'',n=r.end?diff(r.start,r.end):0;
  if(r.step===2&&n>0)return`<p class="st3">Step 2 of 4</p><h1 class="lead" style="margin-top:4px">Choose your car</h1><div class="row" style="margin:12px 0 34px;flex-wrap:wrap;gap:4px 14px"><span style="font-size:18px">${nice(r.start)} to ${nice(r.end)}, ${pl(n,'day')}, ${r.drv?'with driver':'self-drive'}</span><button class="btn t" style="padding:0" data-act="redate">Change</button></div><div id="offers">${offers()}</div>${foot}`;
  const c=car(r.car);if(r.step>2&&n>0&&c)return(r.step===3?stepDetails:stepDocs)(r,c,n)+foot;
  const f=n?free(r.start,r.end).length:0,o=n&&!f?nextOpen(r.start,n,1):'';
  return`<p class="st3">Step 1 of 4</p><h1 class="lead" style="margin-top:4px">When do you need a car?</h1>${calendar()}
  <div class="two3" role="group" aria-label="Driver"><button data-drv="0" aria-pressed="${!r.drv}">Self-drive</button><button data-drv="1" aria-pressed="${r.drv}">With driver</button></div>
  <p style="margin-bottom:14px;font-size:17px;min-height:26px" aria-live="polite">${!r.start?'<span class="m" style="font-size:17px">Tap your pickup date.</span>':!r.end?`Pickup ${nice(r.start)}. <span class="m" style="font-size:17px">Now tap your return date.</span>`:f?`${nice(r.start)} to ${nice(r.end)}, ${pl(n,'day')}`:`<span class="neg">No cars are free for all of those days.</span>`}</p>
  ${n&&!f?(o?`<button class="btn q big3" data-open="${o}">Try ${nice(o)} to ${nice(add(o,n))}</button>`:''):`<button class="btn big3" data-act="tocars" ${f?'':'disabled'}>${f?`See ${pl(f,'available car')}`:'See available cars'}</button>`}${foot}`;
},
ownerview(){ // what a partner owner sees: only their cars, their share, no renter details
  const o=own(ui.oid),cs=db.cars.filter(c=>c.owner===o.id),ids=cs.map(c=>c.id),d=ownerDue(o),cut=b=>(base(b)-direct(b))*o.share/100;
  const bs=db.bookings.filter(b=>ids.includes(b.car)&&!b.cancelled&&!b.pending),up=bs.filter(b=>!b.returned),got=db.payouts.filter(p=>p.owner===o.id||p.name===o.name);
  const L=[...up].sort((a,b)=>a.start.localeCompare(b.start)).concat(bs.filter(b=>b.returned&&!b.paidOut).sort((a,b)=>b.start.localeCompare(a.start)));
  return`<section class="hero" style="padding-top:16px"><div><p style="font-size:17px">${esc(o.name)}, your next payout</p><div class="big2">${peso(d.due)}</div><p class="say">Your ${o.share}% from ${pl(d.ready.length,'finished booking')}${d.less?`, less ${peso(d.less)} in car costs`:''}.</p>
   <div class="facts"><span><b>${peso(up.reduce((t,b)=>t+cut(b),0))}</b><small>Expected next</small></span><span><b>${peso(got.reduce((t,p)=>t+p.amt,0))}</b><small>Paid to you</small></span><span><b>${cs.length}</b><small>${cs.length===1?'Car':'Cars'}</small></span></div></div>
   <div class="row" style="justify-content:center;gap:20px">${cs.map(c=>`<div style="flex:0 1 240px;text-align:center">${carSvg(c.type,c.color)}<b style="font-weight:600">${esc(c.name)}</b><br><small>${pl(calc(c,add(today(),-59),today()).days,'day')} booked in 60 days</small></div>`).join('')||'<p class="m">No cars linked yet.</p>'}</div></section>
  ${cs.length?board(cs,1):''}
  <div class="two"><section class="card"><h2 style="margin-bottom:6px">Bookings</h2>${L.map(b=>`<div class="li"><div><b style="font-weight:500">${esc(car(b.car).name)}</b><br><small>${nice(b.start)} to ${nice(b.end)}</small></div><div class="r"><b>${peso(cut(b))}</b><br><small>${{Late:'Out',Returned:bal(b)>0?'Waiting for payment':'Finished'}[status(b)]||status(b)}</small></div></div>`).join('')||'<p class="m">No bookings yet.</p>'}</section>
  <section class="card"><h2 style="margin-bottom:6px">Car costs</h2>${d.rest.map(e=>`<div class="li"><div><b style="font-weight:500">${esc(e.cat)}</b><br><small>${esc(car(e.car).name)}, ${nice(e.date)}</small></div><b>${peso(-e.amt)}</b></div>`).join('')||'<p class="m">No costs to take off.</p>'}
  <h2 style="margin:44px 0 6px">Paid to you</h2>${got.map(p=>`<div class="li"><div>${nice(p.date)}</div><b>${peso(p.amt)}</b></div>`).join('')||'<p class="m">No payouts yet.</p>'}</section></div>
  <p class="m" style="margin-top:44px">Amounts are your share after driver and gas. Renter details stay private.</p>`;
},
setup(){
  return`<div class="pt"><h1>Setup</h1></div><div class="two" style="margin-top:0"><section class="card"><h2 style="margin-bottom:14px">This business</h2><label for="bname">Business name</label><input id="bname" value="${esc(db.brand.name)}" maxlength="50"><p class="m" style="margin-top:18px;font-weight:500">Color</p><div class="cols">${COLORS.map((c,i)=>`<button style="background:${c};color:${c}" data-color="${c}" aria-pressed="${db.brand.color===c}" aria-label="Color ${i+1}"></button>`).join('')}</div>
  <label class="sw" style="margin-top:16px" for="sown">Uses partner owners<input type="checkbox" id="sown" ${db.brand.owners?'checked':''}></label><p class="m">Turn this off for a client who owns every car.</p></section>
  <section class="card"><h2 style="margin-bottom:14px">Booking rules</h2><div class="f"><label>Downpayment, %<input id="s_down" inputmode="numeric" value="${esc(db.brand.down)}"></label><label>GCash number<input id="s_gcash" value="${esc(db.brand.gcash)}"></label><label class="w">Documents for self-drive<input id="s_self" value="${esc(db.brand.self)}"></label><label class="w">Documents with driver<input id="s_drv" value="${esc(db.brand.drv)}"></label><label class="w">Office for pickup<input id="s_office" value="${esc(db.brand.office)}"></label></div><p class="m" style="margin-top:12px">Separate documents with commas. A booking goes on the calendar only when these are complete.</p></section>
  <section class="card"><h2 style="margin-bottom:8px">Start another business</h2><p class="m">Clears the cars, bookings and owners so you can set up a new client from zero. The sample data can always be brought back.</p><div class="acts"><button class="btn q" data-act="blank">Start blank</button><button class="btn q" data-act="reset">Bring back sample</button></div><p class="m" style="margin-top:20px">This demo saves only on this phone or computer. The real version would have a login and share data between devices.</p></section></div>`;
}};
const nextOpen=(from,n,min)=>{for(let i=0;i<90;i++){const s=add(from,i);if(db.cars.filter(c=>!clash(c.id,s,add(s,n)).length).length>=min)return s}return''};
const defReq=()=>({step:1,start:'',end:'',mon:today().slice(0,8)+'01',drv:false,name:'',phone:'',how:'office',addr:'',docs:{},rec:'',car:''});
const free=(s,e)=>db.cars.filter(c=>!clash(c.id,s,e).length&&(ui.req.drv||!c.driverOnly));
function calendar(){ // tap a pickup day, then a return day; days with every car out are crossed off
  const r=ui.req,m=dt(r.mon),T=today(),len=new Date(m.getFullYear(),m.getMonth()+1,0).getDate(),lead=m.getDay(),this0=r.mon.slice(0,7)<=T.slice(0,7);
  return`<div class="cal"><div class="hd"><h2>${m.toLocaleDateString('en-US',{month:'long',year:'numeric'})}</h2><span class="sp"></span><button class="ic" data-mon="-1" aria-label="Previous month" ${this0?'disabled style="opacity:.25"':''}>‹</button><button class="ic" data-mon="1" aria-label="Next month">›</button></div>
  <div class="g">${'SMTWTFS'.split('').map(x=>`<span>${x}</span>`).join('')}${'<i></i>'.repeat(lead)}${[...Array(len)].map((_,i)=>{const d=add(r.mon,i),past=d<T,full=!past&&!free(d,add(d,1)).length,ret=r.start&&!r.end&&d>r.start,c=d===r.start?'a'+(r.end?' rg':''):d===r.end?'z':r.end&&d>r.start&&d<r.end?'mid':'';return`<button data-cal="${d}" class="${c} ${full&&!c?'fu':''}" ${past||full&&!ret&&!c?'disabled':''} aria-label="${nice(d)}${full?', fully booked':''}${c?', selected':''}">${i+1}</button>`}).join('')}</div></div>`;
}
function offers(){
  const r=ui.req;if(!(r.start&&r.end&&r.end>r.start&&r.start>=today()))return'<p class="neg">Choose a pickup date from today and a return date after it.</p>';
  const n=diff(r.start,r.end),f=free(r.start,r.end).sort((a,b)=>a.rate-b.rate);
  return f.length?`<div class="cars">${f.map(c=>{const p=priceOf(c,r.drv);return`<div class="offer">${carSvg(c.type,c.color)}<div class="row"><h2>${esc(c.name)}</h2><b class="sp" style="font-size:19px;font-weight:600">${peso(p*n)}</b></div><div class="row"><small>${{sedan:'Sedan',hatch:'Hatchback',mpv:'MPV',suv:'SUV',van:'Van'}[c.type]} ${esc(c.year)}${c.driverOnly?', with driver only':''}</small><small class="sp">${pl(n,'day')} at ${peso(p)}</small></div><button class="btn q" data-req="${c.id}">Request this car</button></div>`}).join('')}</div>`:(o=>`<p style="font-size:18px">No cars are free on these dates.</p>${o?`<button class="btn q" style="margin-top:14px" data-open="${o}">Try ${nice(o)} to ${nice(add(o,n))}</button>`:''}`)(nextOpen(r.start,n,1));
}
const reqTotal=(r,c,n)=>n*priceOf(c,r.drv), reqDocs=(r,c)=>docsFor(r.drv||c.driverOnly);
const reqHead=(r,c,n,k,t)=>`<div class="form3"><p class="st3">Step ${k} of 4</p><h1 class="lead" style="margin-top:4px;font-size:clamp(34px,6vw,48px)">${t}</h1><div class="row" style="margin-top:18px"><span style="width:112px;flex:none">${carSvg(c.type,c.color)}</span><div><b style="font-weight:600;font-size:18px">${esc(c.name)}</b><br><small>${nice(r.start)} to ${nice(r.end)}<br>${r.drv||c.driverOnly?'With driver':'Self-drive'}</small></div><button class="btn t sp" style="padding:0;flex:none" data-act="${k===3?'recar':'redetail'}">Change</button></div>`;
function stepDetails(r,c,n){
  return reqHead(r,c,n,3,'Your details')+`<h2>How will you get the car?</h2><div class="two3" style="margin:0" role="group" aria-label="Pickup or delivery"><button data-how="office" aria-pressed="${r.how==='office'}">Pick up at office</button><button data-how="delivery" aria-pressed="${r.how==='delivery'}">Deliver to me</button></div>
  ${r.how==='office'?`<p class="m" style="margin-top:14px">${esc(db.brand.office||'The office address will be sent to you.')}</p>`:`<div class="f" style="margin-top:14px"><label class="w">Delivery address<input id="r_addr" autocomplete="off" placeholder="House, street, city" value="${esc(r.addr)}"></label></div><p class="m" style="margin-top:10px">Delivery has an extra charge based on your location. ${esc(db.brand.name)} will confirm it with you.</p>`}
  <h2>Who is renting?</h2><div class="f"><label class="w">Your name<input id="r_name" autocomplete="off" value="${esc(r.name)}"></label><label class="w">Mobile<input id="r_phone" inputmode="tel" autocomplete="off" placeholder="0900 000 0000" value="${esc(r.phone)}"></label></div>
  <p class="neg" id="r_err" role="alert" style="margin-top:10px"></p><button class="btn big3" style="margin-top:14px" data-act="todocs">Continue</button></div>`;
}
function stepDocs(r,c,n){
  const t=reqTotal(r,c,n),d=downOf(t),ds=reqDocs(r,c),all=ds.every(x=>r.docs[x])&&(!d||r.rec),up=(k,l,v,sub='')=>`<label class="up ${v?'ok':''}"><i class="tick" style="font-style:normal">✓</i><span>${esc(l)}<small>${v?esc(v):sub}</small></span><b>${v?'Replace':'Add photo'}</b><input type="file" accept="image/*,.pdf" data-up="${esc(k)}" aria-label="Add ${esc(l)}"></label>`;
  return reqHead(r,c,n,4,'Documents and downpayment')+`<h2>Your documents</h2>${ds.map(x=>up('d:'+x,x,r.docs[x])).join('')}
  ${d?`<h2>Your downpayment</h2><div class="pay3"><small>${db.brand.down}% of ${peso(t)}</small><div class="n">${peso(d)}</div><p>Send by GCash to <b style="font-weight:600">${esc(db.brand.gcash||'the number you will receive')}</b></p><small>Sample number. Please don't send money.</small></div><div style="margin-top:12px">${up('rec','GCash receipt',r.rec,'A screenshot is fine')}</div>`:''}
  <div class="sum" style="margin:22px 0 6px"><div><span>Rental, ${pl(n,'day')}</span><span>${peso(t)}</span></div><div><span>Downpayment now</span><span>${peso(-d)}</span></div>${r.how==='delivery'?'<div><span>Delivery</span><span class="m">To be confirmed</span></div>':''}<div class="tt"><span>Balance${r.how==='delivery'?', plus delivery':' on pickup'}</span><span>${peso(t-d)}</span></div></div>
  <p class="m">A refundable ${peso(c.rate>3000?5000:3000)} security deposit is also collected when you get the car.</p>
  <button class="btn big3" style="margin-top:20px" data-act="sendreq" ${all?'':'disabled'}>Send request</button><p class="m" style="margin-top:14px">Once you send this, the car is held for you on these dates. It is booked when ${esc(db.brand.name)} confirms.</p>
  <div class="note a" style="margin-top:26px"><b>This is a sample page.</b> Please don't add real IDs. Photos are not saved or sent.<br><button class="btn t" style="padding:0;margin-top:4px" data-act="samples">Use sample files</button></div></div>`;
}
const empty=(h,p,b)=>`<section class="card empty">${carSvg('sedan','#b9bdc5')}<h2>${h}</h2><p class="m" style="margin:6px 0 16px">${p}</p>${b}</section>`;
const IC={home:'M4 11L12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z',bookings:'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 11h16M8 3.500v4M16 3.500v4',cars:'M4 16v-3l2-5a2 2 0 0 1 2-1h8a2 2 0 0 1 2 1l2 5v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4.500 12.500h15M6 17v2M18 17v2',expenses:'M6 3.500h12v17l-3-2-3 2-3-2-3 2zM9 8.500h6M9 12.500h6',owners:'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3 20c0-3.500 2.500-5.500 6-5.500s6 2 6 5.500M16 5a3 3 0 0 1 0 6M17.500 15c2.200.6 3.500 2.300 3.500 5'};
function mark(){const b=db.brand,l=$('#logo');$('#bn').textContent=b.name||'Your business';$('#bs').textContent=b.place||'';l.className=b.logo?'im':'';l.textContent=b.logo?'':(b.name.trim()[0]||'C').toUpperCase()}
function draw(){
  const b=db.brand;const st=document.documentElement.style;st.setProperty('--brand',b.color);st.setProperty('--acc',b.acc||b.color);st.setProperty('--tint',b.tint||b.color);st.setProperty('--onacc',b.acc?'#141414':'#fff');mark();
  
  if(ONLY)ui.view='book';
  if(ui.view==='owners'&&!b.owners||!VIEWS[ui.view]||ui.view==='ownerview'&&!own(ui.oid))ui.view='home';
  if(!ui.req?.mon)ui.req=defReq();
  document.body.className=['book','ownerview'].includes(ui.view)?'pub'+(ONLY?' only':''):'';
  $('#nav').innerHTML=['home','bookings','cars','expenses','owners'].filter(v=>v!=='owners'||b.owners).map(v=>`<button data-go="${v}" ${ui.view===v?'aria-current="page"':''}><svg viewBox="0 0 24 24"><path d="${IC[v]}"/></svg>${v[0].toUpperCase()+v.slice(1)}</button>`).join('');
  $('#main').innerHTML=VIEWS[ui.view]();if($('#note'))preview();
}
const hashOf=()=>ui.view==='ownerview'?'owner-'+ui.oid:ui.view;
function go(v,oid){ui.view=v;if(oid)ui.oid=oid;if(v==='book')ui.sent='';draw();scrollTo(0,0);try{if(location.hash.slice(1)!==hashOf())location.hash=hashOf()}catch{}}
function route(){if(ONLY)return;const x=location.hash.slice(1);if(!x||x===hashOf())return;if(x.startsWith('owner-')&&own(x.slice(6))){ui.view='ownerview';ui.oid=x.slice(6)}else if(VIEWS[x]&&x!=='ownerview')ui.view=x;else return;close();draw();scrollTo(0,0)}
addEventListener('hashchange',route);
const save=()=>{touched=true;try{localStorage.setItem(KEY,JSON.stringify(db))}catch{}};
let tt,undo;
function toast(msg,prev){const t=$('#toast');undo=prev;t.innerHTML=`<span>${esc(msg)}</span>${prev?'<button data-act="undo">Undo</button>':'<span style="width:12px"></span>'}`;try{t.hidePopover()}catch{}t.showPopover();clearTimeout(tt);tt=setTimeout(()=>{try{t.hidePopover()}catch{}},6000)}
function change(msg,fn,keep){const prev=JSON.stringify(db);fn();save();draw();if(!keep)close();toast(msg,prev)}

/* ---------- sheets ---------- */
const dlg=$('#dlg');
function sheet(title,html){dlg.innerHTML=`<div class="sh"><div class="top"><h2 tabindex="-1" autofocus style="outline:0">${esc(title)}</h2><button class="x" data-act="close" aria-label="Close">✕</button></div>${html}</div>`;if(!dlg.open)dlg.showModal();dlg.scrollTop=0}
function close(){ui.form=null;if(dlg.open)dlg.close()}
dlg.addEventListener('close',()=>{ui.form=null});
dlg.addEventListener('click',e=>{if(e.target===dlg)close()});
const carOpts=s=>db.cars.map(c=>`<option value="${c.id}" ${c.id===s?'selected':''}>${esc(c.name)} ${esc(c.year)}</option>`).join('');

function bookForm(carId,start,keep){
  const c=car(carId)||db.cars[0],f=keep||{f_car:c.id,f_start:start||today(),f_end:add(start||today(),3),f_name:'',f_phone:'',f_drv:false,f_rate:c.rate,f_gas:'',f_dep:c.rate>3000?5000:3000,f_paid:''};
  if(!keep)ui.fhow='office';
  sheet('New booking',`<div class="f"><label class="w">Car<select id="f_car">${carOpts(f.f_car)}</select></label><label>Pickup<input type="date" id="f_start" value="${f.f_start}"></label><label>Return<input type="date" id="f_end" value="${f.f_end}"></label></div><div id="f_chk"></div>
  <div class="f"><label>Renter's name<input id="f_name" autocomplete="off" value="${esc(f.f_name)}"></label><label>Mobile<input id="f_phone" inputmode="tel" autocomplete="off" placeholder="0900 000 0000" value="${esc(f.f_phone)}"></label><label class="sw w" for="f_drv">With driver<input type="checkbox" id="f_drv" ${f.f_drv?'checked':''}></label>
  <label>Rate a day<input id="f_rate" inputmode="numeric" value="${esc(f.f_rate)}"></label><label>Gas you pay<input id="f_gas" inputmode="numeric" placeholder="0" value="${esc(f.f_gas)}"></label><label>Security deposit<input id="f_dep" inputmode="numeric" value="${esc(f.f_dep)}"></label><label>Downpayment received<input id="f_paid" inputmode="numeric" placeholder="0" value="${esc(f.f_paid)}"></label></div>
  <div class="two3" style="margin:16px 0 0;max-width:none" role="group" aria-label="Pickup or delivery"><button data-fhow="office" aria-pressed="${ui.fhow==='office'}">Office pickup</button><button data-fhow="delivery" aria-pressed="${ui.fhow==='delivery'}">Delivery</button></div><div class="f" id="f_dl" style="margin-top:14px" ${ui.fhow==='delivery'?'':'hidden'}><label>Deliver to<input id="f_addr" autocomplete="off" value="${esc(f.f_addr||'')}"></label><label>Delivery fee<input id="f_fee" inputmode="numeric" placeholder="0" value="${esc(f.f_fee||'')}"></label></div>
  <label class="sw" for="f_docs" style="margin-top:12px"><span>Documents received<small id="f_dn" style="display:block"></small></span><input type="checkbox" id="f_docs" ${f.f_docs?'checked':''}></label>
  <div class="note sum" id="f_sum"></div><button class="btn" style="width:100%" id="f_ok" data-act="savebk">Save booking</button><p class="m neg" id="f_err" role="alert" style="margin-top:8px"></p>`);
  ui.form='book';if(!keep)onCar();checkForm();
}
function checkForm(){
  const c=car(val('f_car')),s=val('f_start'),e=val('f_end'),ok=s&&e&&e>s;let h='';
  const x=ok?clash(c.id,s,e):[];
  if(!ok)h='<div class="note b"><b>Return date must be after pickup.</b></div>';
  else if(x.length){const free=db.cars.filter(k=>k.id!==c.id&&!clash(k.id,s,e).length).sort((a,b)=>Math.abs(a.rate-c.rate)-Math.abs(b.rate-c.rate)).slice(0,3);
    h=`<div class="note b" role="alert"><b class="neg">${esc(c.name)} is ${x.every(b=>b.pending)?'on hold':'already booked'}</b><br>${x.map(b=>`${esc(b.renter)}, ${nice(b.start)} to ${nice(b.end)}${status(b)==='Late'?' (not back yet)':b.pending?' (on hold, downpayment sent)':''}`).join('<br>')}<br>${free.length?'<span style="display:block;margin-top:10px">Free on these dates:</span>'+free.map(k=>`<button class="chip" data-pick="${k.id}">${esc(k.name)}, ${peso(k.rate)}</button>`).join(''):'No other car is free on these dates.'}</div>`}
  else h=`<div class="note a"><b>${esc(c.name)} is free</b> for these dates.</div>`;
  $('#f_chk').innerHTML=h;
  const n=ok?diff(s,e):0,r=num('f_rate'),fee=ui.fhow==='delivery'?num('f_fee'):0,t=n*r,p=num('f_paid'),dn=downOf(t),docs=$('#f_docs').checked,w=[!docs&&'documents',p<dn&&'the downpayment'].filter(Boolean);
  $('#f_dn').textContent=docsFor($('#f_drv').checked).join(', ');
  $('#f_sum').innerHTML=`<div><span>${pl(n,'day')} at ${peso(r)}</span><span>${peso(t)}</span></div>${fee?`<div><span>Delivery</span><span>${peso(fee)}</span></div>`:''}<div><span>Downpayment, ${peso(dn)} needed</span><span>${peso(-p)}</span></div><div class="tt"><span>Balance</span><span>${peso(t+fee-p)}</span></div>${w.length&&ok&&!x.length?`<p class="m" style="margin-top:8px">Still needs ${w.join(' and ')}, ${p>=dn&&dn?'so the car will be on hold until then.':'so this will be saved as waiting. The car stays open to others.'}</p>`:''}`;
  $('#f_ok').disabled=!ok||x.length>0;$('#f_ok').textContent=!w.length?'Book on the calendar':p>=dn&&dn?'Hold the car':'Save as waiting';
}
function saveBooking(){
  const er=!val('f_name')?"Enter the renter's name.":!num('f_rate')?'Enter the rate a day.':ui.fhow==='delivery'&&!val('f_addr')?'Enter where to deliver the car.':num('f_paid')>num('f_rate')*diff(val('f_start'),val('f_end'))+(ui.fhow==='delivery'?num('f_fee'):0)?'The downpayment is more than the total.':'';
  if(er){$('#f_err').textContent=er;return}
  const n=Math.max(100,...db.bookings.map(b=>+b.no.slice(3)))+1,drv=$('#f_drv').checked;
  const b={id:'b'+uid(),no:'CR-'+n,car:val('f_car'),renter:val('f_name'),phone:val('f_phone'),start:val('f_start'),end:val('f_end'),rate:num('f_rate'),driver:drv?1200:0,gas:num('f_gas'),how:ui.fhow,addr:ui.fhow==='delivery'?val('f_addr'):'',docs:docsFor(drv).map(n=>({n,ok:$('#f_docs').checked?1:0})),down:downOf(num('f_rate')*diff(val('f_start'),val('f_end'))),addons:ui.fhow==='delivery'&&num('f_fee')?[{k:'delivery',label:'Delivery to '+val('f_addr'),amt:num('f_fee'),date:val('f_start')}]:[],pays:num('f_paid')?[{amt:num('f_paid'),date:today(),how:'Cash'}]:[],dep:{amt:num('f_dep'),state:'none',less:0},released:false,returned:false,cancelled:false,paidOut:false};
  if(clash(b.car,b.start,b.end).length)return checkForm();
  b.pending=need(b).length>0;change(b.pending?`${holds(b)?'On hold. ':'Saved. '}Waiting for ${need(b).join(' and ')}`:`${car(b.car).name} booked for ${b.renter}`,()=>db.bookings.push(b));
}
function bookSheet(id){
  const b=bk(id),c=car(b.car),s=status(b),l=bal(b),live=!b.cancelled&&!b.returned&&!b.pending,ask=b.pending&&!b.cancelled;ui.form=null;
  sheet(b.no,`<div class="row">${`<div style="width:120px;flex:none">${carSvg(c.type,c.color)}</div>`}<div><h3 style="font-size:19px">${esc(b.renter)}</h3><small>${esc(b.phone)}</small><br>${pill(b)}</div></div>
  <div class="sum" style="margin:18px 0"><div><span>${esc(c.name)}, ${nice(b.start)} to ${nice(b.end)}</span></div><div><span>${pl(nights(b),'day')} at ${peso(b.rate)}${b.driver?', with driver':''}</span><span>${peso(nights(b)*b.rate)}</span></div>${b.addons.map(a=>`<div><span>${esc(a.label)}</span><span>${peso(a.amt)}</span></div>`).join('')}${b.pays.map(p=>`<div><span>Paid ${nice(p.date)}, ${esc(p.how)}</span><span>${peso(-p.amt)}</span></div>`).join('')}<div class="tt"><span>${l<0?'To refund':'Balance'}</span><span class="${l>0&&b.released?'neg':''}">${peso(Math.abs(l))}</span></div></div>
  <div class="row" style="align-items:start;margin-bottom:8px"><span style="flex:none">${b.how==='delivery'?'Deliver to':'Pickup'}</span><b class="sp r" style="font-weight:500">${b.how==='delivery'?esc(b.addr):'At the office'}</b></div><div class="row"><span>Security deposit</span><b class="sp">${b.dep.amt?peso(b.dep.amt)+(b.dep.state==='held'?', held':b.dep.state==='settled'?(b.dep.less?`, ${peso(b.dep.less)} deducted`:', returned'):', due at handover'):'None'}</b></div>
  ${ask?`${holds(b)?'<div class="note a"><b>This car is on hold.</b> The downpayment was sent, so no one else can book it on these dates.</div>':''}<h3 style="margin-top:22px">${need(b).length?'Still needed to confirm':'Check before you confirm'}</h3><div style="margin-top:6px">${(b.docs||[]).map((d,i)=>`<button class="up ${d.ok?'ok':''}" data-doc="${id}|${i}"><i class="tick" style="font-style:normal">✓</i><span>${esc(d.n)}</span><b>${d.ok?'Received':'Mark received'}</b></button>`).join('')}${b.down?`<button class="up ${need(b).includes('downpayment')?'':'ok'}" data-dp="${id}" ${need(b).includes('downpayment')?'':'disabled'}><i class="tick" style="font-style:normal">✓</i><span>Downpayment, ${peso(b.down)}<small>${b.claim?b.claim.own?'':'GCash receipt attached':paid(b)>=b.down?'Paid':paid(b)?peso(paid(b))+' paid so far':''}</small></span><b>${need(b).includes('downpayment')?'Mark received':'Received'}</b></button>`:''}</div>
  ${b.how==='delivery'&&!deliv(b)?`<div class="f" style="margin-top:16px"><label class="w">Delivery fee to ${esc(b.addr)}<input id="q_fee" inputmode="numeric" placeholder="0"></label></div>`:''}
  <div class="acts"><button class="btn" data-accept="${id}" ${need(b).length?'disabled':''}>Confirm booking</button>${need(b).length?`<button class="btn q" data-nudge="${id}">Copy follow-up</button>`:''}<button class="btn r" data-decline="${id}">Decline</button></div>${clash(b.car,b.start,b.end,id).length?`<p class="neg" style="margin-top:12px">${esc(clash(b.car,b.start,b.end,id)[0].renter)} already has this car on these dates.</p>`:''}`:''}
  ${live&&!b.released?`<div class="acts"><button class="btn" data-rel="${id}">Release car</button><button class="btn r" data-cancel="${id}">Cancel booking</button></div>`:''}
  ${live&&b.released?`<div class="acts"><button class="btn" data-ret="${id}">Car is back</button></div>`:''}
  ${l>0&&!ask?`<div class="note"><b>Collect payment</b><div class="f" style="margin-top:8px"><label>Amount<input id="p_amt" inputmode="numeric" value="${l}"></label><label>Paid by<select id="p_how"><option>GCash</option><option>Cash</option><option>Bank transfer</option><option>Maya</option></select></label></div><button class="btn" data-pay="${id}">Record payment</button> <button class="btn t" data-remind="${id}">Copy reminder</button></div>`:''}
  ${b.returned&&b.dep.state==='held'?`<div class="note a"><b>Settle the security deposit</b><div class="f" style="margin-top:8px"><label>Deduct<input id="d_less" inputmode="numeric" placeholder="0"></label><label>Reason<input id="d_why" placeholder="Scratch, gas, late"></label></div><button class="btn" data-settle="${id}">Settle deposit</button></div>`:''}
  ${live?`<details><summary>Extend the rental</summary><div><div class="f"><label class="w">New return date<input type="date" id="x_end" value="${add(b.end<today()?today():b.end,1)}"></label></div><p class="neg" id="x_err" role="alert"></p><button class="btn q" data-ext="${id}">Extend</button></div></details>`:''}
  ${!b.cancelled&&!ask?`<details><summary>Add a charge</summary><div><div class="f"><label>What for<input id="a_lab" placeholder="Late return, car wash"></label><label>Amount<input id="a_amt" inputmode="numeric" placeholder="0"></label></div><button class="btn q" data-addon="${id}">Add charge</button></div></details>`:''}`);
}
function carSheet(id){
  const c=car(id),{a,to}=span(),x=calc(c,a,to),o=x.o,cat={};if(x.driver)cat['Driver pay']=x.driver;if(x.gas)cat.Gas=x.gas;x.trip.forEach(e=>cat[e.cat]=(cat[e.cat]||0)+e.amt);
  sheet(`${c.name} ${c.year}`,`<div style="max-width:320px;margin:auto">${carSvg(c.type,c.color)}</div><p class="m" style="text-align:center">${esc(c.plate)}${o?', owned by '+esc(o.name):''}</p><div class="sum" style="margin:18px 0"><div><span class="m">${label()}, ${pl(x.days,'day')} rented</span></div><div><span>Rental</span><span>${peso(x.rent)}</span></div>${Object.entries(cat).map(([k,v])=>`<div><span>${esc(k)}</span><span>${peso(-v)}</span></div>`).join('')}${o?`<div><span>${esc(o.name)}'s ${o.share}%</span><span>${peso(-x.ownerCut)}</span></div>`:''}<div class="tt"><span>Profit</span><span class="${x.profit<0?'neg':''}">${peso(x.profit)}</span></div></div>${x.charged?`<p class="m">${peso(x.charged)} of car costs is charged to the owner's statement.</p>`:''}
  <h3 style="margin-top:18px">Papers and maintenance</h3><div class="f" style="margin-top:8px">${Object.entries(c.papers).map(([k,d])=>`<label>${k} due<input type="date" data-paper="${id}|${k}" id="pp_${k.replace(/\W/g,'')}" value="${d}">${d&&d<today()?'<span class="neg">Overdue</span>':''}</label>`).join('')}<label>Rate a day<input id="c_rate" inputmode="numeric" value="${c.rate}" data-rate="${id}"></label>${db.brand.owners?`<label class="w">Owner<select id="c_own" data-own="${id}"><option value="">My own car</option>${db.owners.map(k=>`<option value="${k.id}" ${k.id===c.owner?'selected':''}>${esc(k.name)}</option>`).join('')}</select></label>`:''}</div>
  <div class="acts"><button class="btn" data-new="${id}|${today()}">Book this car</button><button class="btn q" data-expfor="${id}">Add expense</button></div>`);
}
const carForm=()=>sheet('Add a car',`<div class="f"><label>Model<input id="n_name" placeholder="Vios"></label><label>Year<input id="n_year" inputmode="numeric" placeholder="2022"></label><label>Type<select id="n_type"><option value="sedan">Sedan</option><option value="hatch">Hatchback</option><option value="mpv">MPV</option><option value="suv">SUV</option><option value="van">Van</option></select></label><label>Color<select id="n_col"><option value="#e9eaec">White</option><option value="#c8ccd2">Silver</option><option value="#2b2d31">Black</option><option value="#b3261e">Red</option><option value="#2f4a6d">Blue</option></select></label><label>Plate<input id="n_plate" autocomplete="off"></label><label>Rate a day<input id="n_rate" inputmode="numeric" placeholder="2000"></label>${db.brand.owners?`<label class="w">Owner<select id="n_own"><option value="">My own car</option>${db.owners.map(o=>`<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select></label>`:''}</div><p class="neg" id="n_err" role="alert"></p><button class="btn" style="width:100%;margin-top:16px" data-act="savecar">Save car</button>`);
const expForm=id=>sheet('Add expense',`<div class="f"><label class="w">Car<select id="e_car">${carOpts(id)}</select></label><label>Type<select id="e_cat">${CATS.map(c=>`<option>${c}</option>`).join('')}</select></label><label>Amount<input id="e_amt" inputmode="numeric" placeholder="0"></label><label>Date<input type="date" id="e_date" value="${today()}"></label><label>Note<input id="e_note" placeholder="Optional"></label></div><p class="neg" id="e_err" role="alert"></p><button class="btn" style="width:100%;margin-top:16px" data-act="saveexp">Save expense</button>`);
const ownForm=()=>sheet('Add an owner',`<div class="f"><label class="w">Name<input id="o_name" autocomplete="off"></label><label>Where they are<input id="o_where" placeholder="Dubai"></label><label>Their share, %<input id="o_share" inputmode="numeric" value="70"></label></div><p class="neg" id="o_err" role="alert"></p><button class="btn" style="width:100%;margin-top:16px" data-act="saveown">Save owner</button>`);
function statement(id){
  const o=own(id),d=ownerDue(o),L=[`${db.brand.name}`,`Owner statement for ${o.name}`,`As of ${nice(today())}, ${dt(today()).getFullYear()}`,''];
  d.ready.forEach(b=>L.push(`${car(b.car).name}, ${nice(b.start)} to ${nice(b.end)}: ${peso(base(b))}${direct(b)?` less driver and gas ${peso(direct(b))}`:''}`));
  if(d.trip)L.push(`Gas and tolls: ${peso(-d.trip)}`);L.push('',`Net rental: ${peso(d.net)}`,`Your ${o.share}% share: ${peso(d.cut)}`);if(d.rest.length){L.push('','Car costs paid for you:');d.rest.forEach(e=>L.push(`${car(e.car).name}, ${e.cat}, ${nice(e.date)}: ${peso(e.amt)}`))}
  L.push('',`Total to you: ${peso(d.due)}`);
  textSheet('Owner statement',L.join('\n'));
}
function textSheet(t,s,btn='Copy for Messenger or Viber'){sheet(t,`<textarea id="txt" readonly aria-label="${esc(t)}">${esc(s)}</textarea><button class="btn" style="width:100%;margin-top:14px" data-act="copy">${btn}</button>`)}

/* ---------- actions ---------- */
const keepReq=()=>{for(const k of['name','phone','addr'])if($('#r_'+k))ui.req[k]=val('r_'+k)};
const ACT={
 recar(){keepReq();ui.req.step=2;draw();scrollTo(0,0)},
 redetail(){ui.req.step=3;draw();scrollTo(0,0)},
 samples(){const r=ui.req;reqDocs(r,car(r.car)).forEach(x=>r.docs[x]='Sample file');r.rec='Sample receipt';const y=scrollY;draw();scrollTo(0,y)},
 todocs(){keepReq();const r=ui.req,e=r.how==='delivery'&&!r.addr?'Enter the delivery address.':!r.name||r.phone.replace(/\D/g,'').length<7?'Enter your name and mobile number.':'';if(e){$('#r_err').textContent=e;return}r.step=4;draw();scrollTo(0,0)},
 tocars(){ui.req.step=2;draw();scrollTo(0,0)},
 redate(){ui.req.step=1;draw();scrollTo(0,0)},
 note:saveNote,
 allact(){ui.allact=!ui.allact;draw()},
 sheet(){const{a,to}=span();textSheet('For your spreadsheet',sheetText(a,to),'Copy, then paste into your spreadsheet')},
 back(){go(ui.view==='ownerview'?'owners':'bookings')},
 seereq(){ui.filter='On hold';ui.q='';go('bookings')},
 again(){ui.sent='';ui.req=defReq();draw();scrollTo(0,0)},
 sendreq(){const r=ui.req,c=car(r.car),n=diff(r.start,r.end),t=reqTotal(r,c,n),d=downOf(t),drv=r.drv||c.driverOnly;if(!free(r.start,r.end).includes(c)){r.step=2;draw();return toast('That car was just reserved. Please choose another')}
  const no=Math.max(100,...db.bookings.map(b=>+b.no.slice(3)))+1,b={id:'b'+uid(),no:'CR-'+no,car:c.id,renter:r.name,phone:r.phone,how:r.how,addr:r.how==='delivery'?r.addr:'',docs:reqDocs(r,c).map(n=>({n,ok:1})),down:d,claim:d?{amt:d,how:'GCash'}:null,start:r.start,end:r.end,rate:priceOf(c,r.drv),driver:drv?1200:0,gas:0,addons:[],pays:[],dep:{amt:c.rate>3000?5000:3000,state:'none',less:0},released:false,returned:false,cancelled:false,paidOut:false,pending:true};
  db.bookings.push(b);save();ui.sent=b.id;ui.req=defReq();close();draw();scrollTo(0,0)},
 all(){ui.all=!ui.all;draw()},
 new:()=>db.cars.length?bookForm():carForm(),close,carform:carForm,exp:()=>expForm(),owner:ownForm,savebk:saveBooking,
 undo(){if(!undo)return;db=JSON.parse(undo);undo=null;save();close();draw();toast('Undone')},
 savecar(){if(!val('n_name')||!num('n_rate')){$('#n_err').textContent='Enter the model and the rate a day.';return}const c={id:'c'+uid(),name:val('n_name'),year:val('n_year'),type:val('n_type'),color:val('n_col'),plate:val('n_plate')||'No plate yet',rate:num('n_rate'),owner:val('n_own'),papers:{Registration:'',Insurance:'','Next service':''}};change(c.name+' added',()=>db.cars.push(c))},
 saveexp(){if(!num('e_amt')||!val('e_date')){$('#e_err').textContent='Enter the amount and the date.';return}const e={id:uid(),car:val('e_car'),date:val('e_date'),cat:val('e_cat'),amt:num('e_amt'),note:val('e_note'),paidOut:false};change(`${e.cat} ${peso(e.amt)} added to ${car(e.car).name}`,()=>db.expenses.push(e))},
 saveown(){const s=num('o_share');if(!val('o_name')||s<1||s>100){$('#o_err').textContent='Enter a name and a share from 1 to 100.';return}const o={id:'o'+uid(),name:val('o_name'),where:val('o_where'),share:s};change(o.name+' added',()=>db.owners.push(o))},
 blank(){change('Cleared for a new client',()=>{db={brand:{...RULES,name:'New Car Rental',place:'',color:'#0a5cff',owners:db.brand.owners},owners:[],cars:[],bookings:[],expenses:[],notes:[],payouts:[]}})},
 reset(){change('Sample data is back',()=>{db=seed()})},
 copy(){const t=$('#txt');navigator.clipboard?.writeText(t.value).then(()=>toast('Copied'),()=>{t.focus();t.select();toast('Press and hold to copy')})}
};
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;const d=b.dataset;
  if(d.act)ACT[d.act]();
  else if(d.go)go(d.go);
  else if(d.oview)go('ownerview',d.oview);
  else if(d.req){ui.req.car=d.req;ui.req.docs={};ui.req.step=3;draw();scrollTo(0,0)}
  else if(d.how){keepReq();ui.req.how=d.how;const y=scrollY;draw();scrollTo(0,y)}
  else if(d.fhow){ui.fhow=d.fhow;document.querySelectorAll('[data-fhow]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.fhow===d.fhow));$('#f_dl').hidden=d.fhow!=='delivery';checkForm()}
  else if(d.doc){const[i,k]=d.doc.split('|'),x=bk(i);change(x.docs[k].ok?'Marked as missing':x.docs[k].n+' received',()=>{x.docs[k].ok=x.docs[k].ok?0:1},1);bookSheet(i)}
  else if(d.dp){const x=bk(d.dp),k=clash(x.car,x.start,x.end,x.id);if(k.length)return toast(`${car(x.car).name} is already ${k[0].pending?'on hold for':'booked by'} ${k[0].renter} on those dates`);change('Downpayment in. Car on hold',()=>{x.claim={amt:x.down-paid(x),how:'GCash',own:1}},1);bookSheet(d.dp)}
  else if(d.nudge){const x=bk(d.nudge),w=need(x),ms=x.docs.filter(k=>!k.ok).map(k=>k.n);textSheet('Follow-up message',`Hi ${x.renter}, thank you for choosing ${db.brand.name}. To book the ${car(x.car).name} for ${nice(x.start)} to ${nice(x.end)}, I still need:\n${ms.map(m=>'- '+m).join('\n')}${ms.length&&w.includes('downpayment')?'\n':''}${w.includes('downpayment')?`- Downpayment of ${peso(x.down-paid(x))}`:''}\n\nYour dates will be booked once these are complete. Thank you!`)}
  else if(d.open){const r=ui.req,n=diff(r.start,r.end);r.start=d.open;r.end=add(d.open,n);r.mon=d.open.slice(0,8)+'01';draw()}
  else if(d.cal){const r=ui.req;if(!r.start||r.end||d.cal<=r.start){r.start=d.cal;r.end=''}else r.end=d.cal;draw();$(`[data-cal="${d.cal}"]`)?.focus({preventScroll:true})}
  else if(d.mon){const r=ui.req,m=dt(r.mon);r.mon=iso(new Date(m.getFullYear(),m.getMonth()+ +d.mon,1));draw()}
  else if(d.drv){ui.req.drv=d.drv==='1';draw()}
  else if(d.accept){const x=bk(d.accept),k=clash(x.car,x.start,x.end,x.id),fee=num('q_fee');if(k.length)return toast(`${car(x.car).name} is already ${k[0].pending?'on hold for':'booked by'} ${k[0].renter} on those dates`);if(need(x).length)return;
    change('Booked on the calendar',()=>{x.pending=false;if(x.how==='delivery'&&fee)x.addons.push({k:'delivery',label:'Delivery to '+x.addr,amt:fee,date:x.start});if(x.claim){x.pays.push({amt:x.claim.amt,date:today(),how:x.claim.how});x.claim=null}},1);
    textSheet('Confirmation for the renter',`Hi ${x.renter}, your booking with ${db.brand.name} is confirmed.\n\n${car(x.car).name}, ${nice(x.start)} to ${nice(x.end)}\n${x.how==='delivery'?`Delivery to ${x.addr}${deliv(x)?`: ${peso(deliv(x))}`:''}`:`Pickup at our office: ${db.brand.office||'address to follow'}`}\nTotal: ${peso(total(x))}\nPaid: ${peso(paid(x))}\nBalance: ${peso(bal(x))}\nRefundable security deposit: ${peso(x.dep.amt)}\n\nThank you!`)}
  else if(d.decline)change((bk(d.decline).claim?.amt||paid(bk(d.decline)))?`Declined. Return the ${peso(bk(d.decline).claim?.amt||paid(bk(d.decline)))} downpayment`:'Request declined',()=>{bk(d.decline).cancelled=true});
  else if(d.per){ui.per=d.per;ui.allact=false;draw()}
  else if(d.step){const{a,b}=span();ui.at=+d.step<0?add(a,-1):add(b,1);if(ui.at>today())ui.at=today();draw()}
  else if(d.day){ui.per='day';ui.at=d.day;draw()}
  else if(d.addcar){const w=d.addcar.split(' ')[0],r=new RegExp('\\b'+w+'\\b','i');ui.note=r.test(ui.note)?ui.note.replace(r,d.addcar):d.addcar+' '+ui.note;$('#note').value=ui.note;preview();$('#note').focus()}
  else if(d.shift!==undefined){ui.from=+d.shift?ui.from+ +d.shift:-3;draw()}
  else if(d.filter){ui.filter=d.filter;draw()}
  else if(d.new){const[c,s]=d.new.split('|');bookForm(c,s)}
  else if(d.bk)bookSheet(d.bk);
  else if(d.car)carSheet(d.car);
  else if(d.pick){$('#f_car').value=d.pick;onCar();checkForm()}
  else if(d.rel){const x=bk(d.rel),o=db.bookings.find(k=>k.car===x.car&&k.id!==x.id&&k.released&&!k.returned&&!k.cancelled);if(o)return toast(`${car(x.car).name} isn't back from ${o.renter} yet`);change('Car released',()=>{x.released=true;if(x.start>today())x.start=today();if(x.dep.amt)x.dep.state='held'},1);bookSheet(d.rel)}
  else if(d.ret){change('Car is back',()=>{const x=bk(d.ret);x.returned=true;if(today()>x.end)x.end=today()},1);bookSheet(d.ret)}
  else if(d.cancel){const x=bk(d.cancel),p=paid(x);change('Booking cancelled'+(p?`. ${peso(p)} was paid`:''),()=>{x.cancelled=true})}
  else if(d.pay){const x=bk(d.pay),a=Math.min(num('p_amt'),bal(x)),h=val('p_how');if(a>0){change(peso(a)+' recorded',()=>x.pays.push({amt:a,date:today(),how:h}),1);bookSheet(d.pay)}}
  else if(d.settle){const x=bk(d.settle),l=Math.min(num('d_less'),x.dep.amt),w=val('d_why');change(l?`${peso(x.dep.amt-l)} to give back`:'Deposit returned',()=>{x.dep.state='settled';x.dep.less=l;if(l){x.addons.push({label:w||'Deducted from deposit',amt:l,date:today()});x.pays.push({amt:l,date:today(),how:'Deposit'})}},1);bookSheet(d.settle)}
  else if(d.ext){const x=bk(d.ext),n=val('x_end');if(!(n>x.end)){$('#x_err').textContent='Choose a date after '+nice(x.end)+'.';return}const k=clash(x.car,x.start,n,x.id);if(k.length){$('#x_err').textContent=`Can't extend. ${k[0].renter} ${k[0].pending?'has a hold on':'has'} this car from ${nice(k[0].start)}.`;return}const g=diff(x.end,n);change(`Extended ${pl(g,'day')}, ${peso(g*x.rate)} added`,()=>{x.end=n},1);bookSheet(d.ext)}
  else if(d.addon){const a=num('a_amt'),l=val('a_lab');if(a){change(peso(a)+' charge added',()=>bk(d.addon).addons.push({label:l||'Extra charge',amt:a,date:today()}),1);bookSheet(d.addon)}}
  else if(d.remind){const x=bk(d.remind);textSheet('Payment reminder',`Hi ${x.renter}, this is a friendly reminder from ${db.brand.name}. Your balance for the ${car(x.car).name} (${nice(x.start)} to ${nice(x.end)}) is ${peso(bal(x))}. You can pay by GCash, Maya, bank transfer or cash. Thank you!`)}
  else if(d.delexp)change('Expense deleted',()=>{db.expenses=db.expenses.filter(x=>x.id!==d.delexp)});
  else if(d.expfor)expForm(d.expfor);
  else if(d.stmt)statement(d.stmt);
  else if(d.payout){const o=own(d.payout),q=ownerDue(o);change(`${peso(q.due)} marked as paid`,()=>{q.ready.forEach(x=>x.paidOut=true);q.ex.forEach(x=>x.paidOut=true);db.payouts.unshift({owner:o.id,name:o.name,amt:q.due,date:today()})})}
  else if(d.color){const b=db.brand;b.color=d.color;delete b.acc;delete b.tint;if(b.logo&&d.color===KAMLON.color){b.acc=KAMLON.acc;b.tint=KAMLON.tint}save();draw()}
});
function onCar(){const c=car(val('f_car')),d=$('#f_drv');if(c.driverOnly)d.checked=true;else if(d.disabled)d.checked=false;d.disabled=!!c.driverOnly;$('#f_rate').value=priceOf(c,d.checked);$('#f_dep').value=c.rate>3000?5000:3000}
document.addEventListener('input',e=>{const t=e.target;
  if(t.id==='bname'){db.brand.name=t.value;save();mark()}
  if(t.id==='note'){ui.note=t.value;preview()}
  if(t.id.startsWith('s_')){const k=t.id.slice(2);db.brand[k]=k==='down'?Math.min(100,Math.max(0,Number(t.value)||0)):t.value;save()}
  if(t.id==='q'){ui.q=t.value;const p=t.selectionStart;draw();const n=$('#q');n.focus();n.setSelectionRange(p,p)}
  if(t.id.startsWith('r_')){if($('#r_err'))$('#r_err').textContent='';const r=ui.req,k=t.id.slice(2);r[k]=t.type==='checkbox'?t.checked:t.value;if(k==='start'&&t.value&&r.end<=t.value){r.end=add(t.value,3);$('#r_end').value=r.end}}
  if(ui.form==='book'&&t.id.startsWith('f_')){if(t.id==='f_car'||t.id==='f_drv')onCar();if(t.id==='f_start'&&t.value&&val('f_end')<=t.value)$('#f_end').value=add(t.value,1);checkForm()}
});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='note'){e.preventDefault();saveNote()}});
document.addEventListener('change',e=>{const t=e.target,d=t.dataset;
  if(d.up){const n=t.files[0]?.name;if(n){if(d.up==='rec')ui.req.rec=n;else ui.req.docs[d.up.slice(2)]=n;const y=scrollY;draw();scrollTo(0,y)}return}
  if(t.id==='sown'){db.brand.owners=t.checked;save();draw();$('#sown').focus()}
  if(d.paper){const[c,k]=d.paper.split('|');change(k+' date saved',()=>{car(c).papers[k]=t.value},1)}
  if(d.rate&&num(t.id))change('Rate saved',()=>{car(d.rate).rate=num(t.id)},1);
  if(d.own!==undefined)change('Owner saved',()=>{car(d.own).owner=t.value},1),carSheet(d.own);
});
// keep the open screen and a half-typed booking when a new version of the page loads
const snap=()=>{const f={};if(ui.form==='book')for(const i of dlg.querySelectorAll('[id^=f_]'))if('value'in i&&i.tagName!=='BUTTON')f[i.id]=i.type==='checkbox'?i.checked:i.value;return{ui:{...ui},f}};
const start=s=>{if(s?.ui)ui={...ui,...s.ui};else route();const f=s?.f;ui.form=null;draw();if(f?.f_car&&car(f.f_car))bookForm(f.f_car,f.f_start,f)};
const hot=window.claude?.hot;hot?.snapshot?.(snap);if(hot?.ready)hot.ready(start);else start(hot?.data);
}
