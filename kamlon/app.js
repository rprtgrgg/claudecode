// Car rental system demo. All state lives in `db`; every screen is redrawn from it.
{
const $=(s,r=document)=>r.querySelector(s), KEY='carrental-demo-v14'+(window.BOOK_ONLY?'-book':'');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const peso=n=>(n<0?'−':'')+'₱'+Math.abs(Math.round(n)).toLocaleString('en-US');
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const dt=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const today=()=>iso(new Date());
const add=(s,n)=>{const d=dt(s);d.setDate(d.getDate()+n);return iso(d)};
const diff=(a,b)=>Math.round((dt(b)-dt(a))/864e5);
const nice=s=>dt(s).toLocaleDateString('en-US',{month:'short',day:'numeric'});
const pl=(n,w)=>n+' '+w+(n===1?'':'s');
const p2=n=>String(n).padStart(2,'0'), hm=x=>p2(x.getHours())+':'+p2(x.getMinutes());
const at=(d,t='00:00')=>{const x=dt(d),[h,m]=t.split(':');x.setHours(+h,+m);return x.getTime()};
const plus=(d,t,h)=>{const x=dt(d),[a,m]=t.split(':');x.setHours(+a+h,+m);return{d:iso(x),t:hm(x)}};
const clock=t=>{const[h,m]=t.split(':');return(h%12||12)+(m==='00'?'':':'+m)+(h<12?' AM':' PM')};
const hrsTxt=h=>h+' hours'+(h>24?` (${h/24} days)`:''), durTxt=h=>{const d=Math.floor(h/24),k=Math.floor(h%24);return[d&&pl(d,'day'),k&&pl(k,'hour'),h%1&&'30 minutes'].filter(Boolean).join(' ')};
const nextHalf=()=>{const x=new Date(Math.ceil(Date.now()/18e5)*18e5);return{d:iso(x),t:hm(x)}};
const wday=d=>dt(d).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
const timeOpts=v=>[...Array(48)].map((_,i)=>p2(i>>1)+':'+(i%2?'30':'00')).map(t=>`<option value="${t}" ${t===v?'selected':''}>${clock(t)}</option>`).join('');
const HRS=[12,...[...Array(30)].map((_,i)=>(i+1)*24)]; // lengths she rents out: 12 hours, 24 hours, then whole days
const hourOpts=(v,a=12)=>HRS.filter(h=>h>=a).map(h=>`<option value="${h}" ${h===+v?'selected':''}>${hrsTxt(h)}</option>`).join('');
const uid=()=>Math.random().toString(36).slice(2,9);
const val=id=>$('#'+id)?.value.trim()??'', num=id=>Math.max(0,Number(val(id))||0);

/* ---------- sample data, always placed around today ---------- */
const CATS=['Gas','Car wash','Toll and parking','Maintenance','Tires','Repair','Loan payment','Insurance','Registration','Other'];
const TRIP=['Gas','Toll and parking']; // on a partner's car these come off before the split; other costs are charged to the owner
const COLORS=['#141414','#0a5cff','#0e7c66','#b3261e','#6d3bd1','#a8480b'];
const ONLY=!!window.BOOK_ONLY; // true on the separate page that renters open
const LIVE=window.LIVE||null; // set on a page that is connected to a real sheet; without it this is the demo
const RULES={down:50,driver:1500,dep:1500,late:300,lateMax:6,self:"Driver's license, Second valid ID",drv:'Valid ID',office:'',gcash:'',phone:'',phone2:'',viber:'',fb:'',email:''};
const KAMLON={...RULES,office:'San Vicente, Sto. Tomas, Batangas (near Highland Residences entrance)',gcash:'0966 273 5852',phone:'0966 273 5852',phone2:'0947 241 1978',viber:'0966 273 5852',fb:'Kamlon Car Rental Services',email:'kamloncarrentalservices@gmail.com',name:'Kamlon Car Rental Services',place:'Sto. Tomas, Batangas',logo:true,color:'#141414',acc:'#d9ae09',tint:'#806100',owners:true};
const AREA7='Manila, Laguna and Batangas';
function seed(){
  const T=today(),D=n=>add(T,n);
  const owners=[{id:'o1',name:'Jan',where:'',share:70},{id:'o2',name:'Clarriz',where:'',share:70},{id:'o3',name:'John',where:'',share:70}];
  // Kamlon's real cars and rates. A rate marked tbc is still a sample; plates, bookings and expenses are samples. Partners show a first name only here
  const cars=[
   {id:'avanza',name:'Avanza',year:'2026',type:'mpv',color:'#31564a',tone:'Metallic Green',plate:'NKA 1001',rate:2999,half:1999,area:AREA7,owner:'o2',photo:'cars/avanza-green.webp',due:[320,310,38]},
   {id:'xpander',name:'Xpander',year:'2024',type:'mpv',color:'#2c2e33',tone:'Jet Black Mica',plate:'NKA 1002',rate:2999,half:1999,area:AREA7,owner:'',photo:'cars/xpander-black.webp',due:[130,12,46]},
   {id:'mirage',name:'Mirage',year:'2025',type:'sedan',color:'#6d747c',tone:'Titanium Gray',plate:'NKA 1003',rate:2299,half:1499,area:AREA7,owner:'o1',photo:'cars/mirage-g4.webp',due:[24,160,80]},
   {id:'mg',name:'MG 5',year:'2025',type:'sedan',color:'#e9eaec',tone:'Pearl White',plate:'NKA 1004',rate:2299,half:1499,area:AREA7,owner:'o1',photo:'cars/mg5.webp',due:[220,200,-4]},
   {id:'hiace',name:'Hi-Ace',year:'2019',type:'van',color:'#e9eaec',tone:'White',plate:'NKA 1005',rate:3799,half:3799,only:12,driverOnly:true,area:AREA7,owner:'o3',photo:'cars/hiace.webp',due:[150,95,60]}
  ].map(({due,...c})=>({...c,papers:{Registration:D(due[0]),Insurance:D(due[1]),'Next service':D(due[2])}}));
  const R=['Marco Villanueva','Aileen Castillo','Carlo Mendoza','Dennis Aquino','Ella Santos','Francis Ramos','Grace Bautista','Hannah Cruz','Ian Navarro','Joy Fernandez'].map((n,i)=>({name:n,phone:'0900 555 01'+[42,87,13,65,29,71,36,58,94,20][i]}));
  // car, start, days, renter, [driver, gas, unpaid, deposit state, extra]
  const raw=[
   ['xpander',-58,6,0],['xpander',-50,5,1],['xpander',-43,7,2,{dr:2,gas:5200}],['xpander',-34,5,0],['xpander',-27,6,3,{dr:1,gas:4400}],['xpander',-19,5,4],['xpander',-12,6,0],['xpander',-3,5,5],['xpander',4,3,6],
   ['avanza',-56,5,1],['avanza',-45,6,7],['avanza',-33,5,4],['avanza',-24,6,5,{dr:2,gas:3800}],['avanza',-11,5,9,{held:1}],['avanza',-1,4,6],['avanza',5,1,3,{h:12}],
   ['mirage',-54,3,5],['mirage',-41,4,3],['mirage',-28,3,6],['mirage',-16,4,4],['mirage',-4,3,7,{late:1}],['mirage',3,2,9],['mirage',8,4,5],
   ['mg',-57,4,3],['mg',-49,6,4],['mg',-40,4,5],['mg',-32,5,6],['mg',-22,6,7],['mg',-13,4,8],['mg',-6,4,9,{un:3600}],['mg',0,1,8,{today:1}],['mg',2,2,1],['mg',7,1,8,{h:12}],
   ['hiace',-47,1,8,{h:12,dr:1}],['hiace',-38,1,2,{h:12,dr:1}],['hiace',-25,1,0,{h:12,dr:1}],['hiace',-17,1,6,{h:12,dr:1}],['hiace',-9,1,5,{h:12,dr:1}],['hiace',6,1,7,{h:12,dr:1}]];
  let n=100;
  const ago=new Date(Math.floor((Date.now()-75*36e5)/18e5)*18e5),soon=nextHalf(),later=plus(soon.d,soon.t,2),TM=['08:00','09:00','07:00','10:00','06:00','13:00','08:30'];
  const bookings=raw.map(([car,s,d,r,o={}])=>{
    const c=cars.find(x=>x.id===car),rate=c.rate,half=c.half||c.rate/2,ways=o.dr||0,driver=ways*KAMLON.driver,hrs=o.h||d*24,total=cost(rate,half,hrs)+driver,rel=s<0,ret=rel&&s+d<=0&&!o.late,old=s<-30;
    const paid=rel?total-(o.un||0):Math.round(total*.5);
    return{id:'b'+(++n),no:'CR-'+n,car,renter:R[r].name,phone:R[r].phone,...span2(o.late?iso(ago):D(s),o.late?hm(ago):o.today?(later.d===T?later.t:'23:30'):TM[(r*3+d-Math.min(s,0))%7],hrs),rate,half,ways,driver,flat:!!c.driverOnly,gas:o.gas||0,addons:car==='xpander'&&s===-19?[{k:'late',label:'Late return, 3 hours',amt:900}]:[],
      pays:car==='xpander'&&s===-3?[{amt:7495,date:D(-3),how:'Cash'},{amt:7500,date:D(0),how:'GCash'}]:paid?[{amt:paid+(car==='xpander'&&s===-19?900:0),date:D(rel?s:-1-(r+d)%6),how:r%2?'GCash':'Cash'}]:[],dep:{amt:rel||o.today?KAMLON.dep:0,state:ret&&!o.held?'settled':rel||o.today?'held':'none',less:0},released:rel,returned:ret,cancelled:false,paidOut:old&&ret&&!!c.owner};
  });
  bookings.push({id:'b'+(++n),no:'CR-'+n,car:'mg',renter:'Karen Lopez',phone:'0900 555 0177',...span2(D(11),'09:00',72),rate:2299,half:1499,driver:0,gas:0,addons:[],pays:[],dep:{amt:KAMLON.dep,state:'none',less:0},released:false,returned:false,cancelled:false,paidOut:false,pending:true,place:'SM Lipa'});
  const last=bookings.at(-1);delete last.place;Object.assign(last,{how:'delivery',addr:'SM Lipa',dest:'Calamba, Laguna',docs:[{n:"Driver's license",ok:1},{n:'Second valid ID',ok:1}],ways:1,driver:KAMLON.driver,fetch:true,down:4199,claim:{amt:4199,how:'GCash'}});
  bookings.push({...last,id:'b'+(++n),no:'CR-'+n,car:'avanza',renter:'Miguel Torres',phone:'0900 555 0139',...span2(D(9),'10:00',72),rate:2999,half:1999,ways:0,driver:0,fetch:false,down:4499,how:'office',addr:'',dest:'Baguio City',far:true,docs:[{n:"Driver's license",ok:1},{n:'Second valid ID',ok:0}],claim:null,addons:[],pays:[],dep:{...last.dep}});
  const gone=(car,s,h,renter,ph,cd,by,why,sent)=>{const c=cars.find(x=>x.id===car),t=cost(c.rate,c.half||c.rate/2,h),dp=Math.round(t/2);bookings.push({id:'b'+(++n),no:'CR-'+n,car,renter,phone:'0900 555 01'+ph,...span2(D(s),'09:00',h),rate:c.rate,half:c.half||c.rate/2,driver:0,gas:0,addons:[],down:dp,pays:[{amt:dp,date:D(cd-4),how:'GCash'}],dep:{amt:KAMLON.dep,state:'none',less:0},released:false,returned:false,cancelled:true,paidOut:false,cx:{by,why,date:D(cd),kept:by==='renter'?dp:0,refund:by==='renter'?0:dp,sent}})};
  gone('xpander',1,48,'Sofia Reyes','62',-1,'renter','Trip was moved','');gone('mirage',-8,48,'Paolo Garcia','27',-9,'us','The car needs a repair',D(-9));
  const dv=(c,s,addr,n=1)=>Object.assign(bookings.find(b=>b.car===c&&b.start===D(s)),{how:'delivery',addr,ways:n,driver:n*KAMLON.driver,fetch:true});dv('mg',0,'Tanauan City');dv('mg',2,'Lipa City',2);dv('mirage',3,'Batangas Pier');
  const payouts=owners.map(o=>({owner:o.id,name:o.name,date:D(-29),amt:bookings.filter(b=>b.paidOut&&cars.find(c=>c.id===b.car).owner===o.id).reduce((t,b)=>t+(base(b)-direct(b))*o.share/100,0)})).filter(p=>p.amt);
  const ex=[['hiace',-30,'Maintenance',2800],['hiace',-8,'Car wash',350],['xpander',-46,'Loan payment',15800],['xpander',-16,'Loan payment',15800],['xpander',-31,'Tires',9600],['xpander',-9,'Maintenance',3600],['xpander',-13,'Car wash',250],['xpander',0,'Car wash',250],['xpander',-5,'Toll and parking',420],['avanza',-20,'Maintenance',2900],['avanza',-37,'Car wash',250],['avanza',-6,'Car wash',250],['mirage',-14,'Maintenance',3400],['mirage',-12,'Car wash',200],['mg',-28,'Maintenance',4200],['mg',-10,'Car wash',250],['mg',-3,'Maintenance',4100]];
  return{brand:{...KAMLON},owners,cars,bookings,notes:[],expenses:ex.map(e=>({id:uid(),car:e[0],date:D(e[1]),cat:e[2],amt:e[3],note:'',paidOut:false})),payouts};
}
let db,touched=false,ui;
/* ---------- the rules ---------- */
const car=id=>db.cars.find(c=>c.id===id), bk=id=>db.bookings.find(b=>b.id===id), own=id=>db.owners.find(o=>o.id===id);
const halfOf=c=>c.half||Math.round(c.rate/2);
// the driver is paid for each way: 1 = one way, 2 = both ways. Bookings without `ways` are older ones that had the driver inside the daily rate
const depAmt=()=>db.brand.dep??1500;
const waysOf=(c,drv)=>c.driverOnly?1:+drv||0, wayFee=n=>n*(db.brand.driver??1500), waysTxt=n=>n>1?'both ways':'one way';
const tripsOf=(r,c)=>waysOf(c,r.drv)||(r.how==='delivery'?r.col?2:1:0), fetchOf=(r,c)=>!waysOf(c,r.drv)&&r.how==='delivery', feeName=(n,fetch,flat)=>flat?'Driver':fetch?n>1?'Delivery and collection':'Delivery':'Driver, '+waysTxt(n);
const drvPay=b=>b.ways===undefined?cost(b.driver,b.driver/2,b.hrs):b.driver, drvAdd=b=>b.ways?b.driver:0, inRate=b=>b.ways===undefined?b.driver:0;
// a rental is a start date and time plus a length of 12 hours or whole days; the end always follows from those
const span2=(start,t,hrs)=>{const e=plus(start,t,hrs);return{start,t,hrs,end:e.d,et:e.t}};
const cost=(day,half,hrs)=>Math.floor(hrs/24)*day+(hrs%24?half:0);
const S=b=>at(b.start,b.t), E=b=>at(b.end,b.et), carRent=b=>cost(b.rate,b.half,b.hrs), rentOf=b=>carRent(b)+drvAdd(b);
const rng=b=>`${nice(b.start)}, ${clock(b.t)} to ${b.end===b.start?'':nice(b.end)+', '}${clock(b.et)}`;
// late: so much per hour, counted in full half hours, until it reaches the limit; from there the car's full 24-hour rate, and again for each day after
const lateFee=(h,day)=>{const c=db.brand.lateMax||24;return Math.floor(h/24)*day+(h%24>=c?day:h%24*db.brand.late)};
const late=(b,now=Date.now())=>{const h=Math.max(0,Math.floor((now-E(b))/18e5)/2);return{h,over:now>E(b),fee:lateFee(h,b.rate-inRate(b))}};
// trips outside the area a rate covers are priced by phone
const farLink=a=>esc(`Going outside ${a}? You can still send a request. Tell us where, and ${db.brand.name} will send you the rate.`);
const tel=n=>String(n).replace(/[^\d+]/g,''), intl=n=>tel(n).replace(/^0/,'+63');
const contact=()=>{const b=db.brand,L=[...[b.phone,b.phone2].filter(Boolean).map(n=>['Call',n,'tel:'+tel(n)]),b.viber&&['Viber',b.viber,'viber://chat?number='+encodeURIComponent(intl(b.viber))],b.fb&&['Messenger',b.fb,/^(https?:\/\/|(www\.)?(facebook|m)\.)/i.test(b.fb)?b.fb.replace(/^(?!https?:)/i,'https://'):''],b.email&&['Email',b.email,'mailto:'+b.email]].filter(Boolean);
  return L.length?`<section class="ct"><h2>Need help?</h2>${L.map(([k,v,h])=>`<div><span>${k}</span>${h?`<a href="${esc(h)}">${esc(v.replace(/^https?:\/\/(www\.)?/,'')).replace('@','<wbr>@')}</a>`:`<b>${esc(v)}</b>`}</div>`).join('')}</section>`:''};
const lateRule=c=>`${peso(db.brand.late/2)} for every 30 minutes${db.brand.lateMax?`. From ${pl(+db.brand.lateMax,'hour')} late, the full ${c?.only||24}-hour rate applies instead`:''}`;
// who cancels decides the money: the renter loses the downpayment, the business returns everything
const WHY={renter:['Change of plans','Trip was moved','Found another car','Emergency'],us:['The car needs a repair','The car is not back yet','The dates are no longer available','The documents were not complete','The trip is outside our area']};
const got=b=>paid(b)+(b.claim?.amt||0), kept=b=>b.cx?.kept||0;
const cxMoney=(b,by)=>{const g=got(b),k=by==='renter'?Math.min(g,b.down||downOf(rentOf(b))):0;return{kept:k,refund:g-k}};
const earned=b=>b.cancelled?kept(b):base(b)-direct(b);
const cxRule=()=>db.brand.down?`The downpayment is non-refundable if you cancel. If ${db.brand.name} cancels, it is returned in full.`:'';
function giveBack(b,d,t,fee){const l=late(b,at(d,t));b.returned=true;b.back={d,t};const f=fee??l.fee;if(f)b.addons.push({k:'late',label:l.h?`Late return, ${durTxt(l.h)}`:'Late return',amt:f,date:d})}
const total=b=>rentOf(b)+b.addons.reduce((s,a)=>s+a.amt,0);
const paid=b=>b.pays.reduce((s,p)=>s+p.amt,0);
const bal=b=>b.cancelled?0:total(b)-paid(b);
const direct=b=>drvPay(b)+b.gas;
// a booking only reaches the calendar once its documents and downpayment are in
const docsFor=drv=>(drv?db.brand.drv:db.brand.self).split(',').map(x=>x.trim()).filter(Boolean);
const deliv=b=>b.addons.filter(a=>a.k==='delivery').reduce((s,a)=>s+a.amt,0), base=b=>total(b)-deliv(b); // the delivery fee is not shared with the car's owner
const downOf=t=>Math.round(t*db.brand.down/100);
const need=b=>[(b.docs||[]).some(d=>!d.ok)&&'documents',!b.claim&&paid(b)<(b.down||0)&&'downpayment'].filter(Boolean);
const holds=b=>!!b.pending&&!b.cancelled&&(b.down?!need(b).includes('downpayment'):!need(b).length);
const status=b=>b.cancelled?'Cancelled':b.pending?(holds(b)?'On hold':'Waiting'):b.returned?'Returned':b.released?(Date.now()>E(b)?'Late':'Out'):'Reserved';
// a car still out past its time blocks the rest of today; one that is back is free from the moment it returned
const busyTo=b=>b.returned?(b.back?at(b.back.d,b.back.t):E(b)):status(b)==='Late'?at(add(today(),1)):E(b);
const clash=(carId,s,e,skip)=>db.bookings.filter(b=>b.car===carId&&b.id!==skip&&!b.cancelled&&(!b.pending||holds(b))&&S(b)<e&&s<busyTo(b));
function span(per=ui.per,at=ui.at){
  const T=today();if(at>T)at=T;let a=at,b=at;
  if(per==='week'){a=add(at,-(dt(at).getDay()+6)%7);b=add(a,6)}
  if(per==='month'){a=at.slice(0,8)+'01';const d=dt(a);b=iso(new Date(d.getFullYear(),d.getMonth()+1,0))}
  return{a,b,to:b>T?T:b};
}
function calc(c,a,b){
  const o=own(c.owner),sh=o?o.share/100:0,inr=d=>d>=a&&d<=b;let rent=0,driver=0,gas=0,days=0,dl=0;
  let held=0;for(const k of db.bookings){if(k.car===c.id&&k.cancelled&&kept(k)&&inr(k.cx.date)){rent+=kept(k);held+=kept(k)}if(k.car!==c.id||!k.released||k.cancelled||k.start>b)continue;
    for(let i=0;i*24<k.hrs;i++)if(inr(add(k.start,i))){const w=k.hrs-i*24>=24;rent+=w?k.rate:k.half;driver+=w?inRate(k):inRate(k)/2;days++}
    if(inr(k.start)){gas+=k.gas;rent+=drvAdd(k);driver+=drvAdd(k)}for(const x of k.addons)if(inr(x.date||k.end)){rent+=x.amt;if(x.k==='delivery')dl+=x.amt}}
  const ex=db.expenses.filter(e=>e.car===c.id&&inr(e.date)),trip=ex.filter(e=>!o||TRIP.includes(e.cat)),charged=ex.filter(e=>o&&!TRIP.includes(e.cat)).reduce((s,e)=>s+e.amt,0);
  const cost=driver+gas+trip.reduce((s,e)=>s+e.amt,0),ownerCut=(rent-dl-cost)*sh;
  return{c,o,rent,held,driver,gas,trip,charged,cost,ownerCut,days,profit:rent-cost-ownerCut};
}
const calcAll=(a,b)=>db.cars.map(c=>calc(c,a,b));
const profitOn=(a,b)=>calcAll(a,b).reduce((s,x)=>s+x.profit,0);
function ownerDue(o){
  const ids=db.cars.filter(c=>c.owner===o.id).map(c=>c.id),mine=db.bookings.filter(b=>ids.includes(b.car)&&(b.released&&!b.cancelled||kept(b))&&!b.paidOut);
  const ready=mine.filter(b=>b.cancelled||b.returned&&bal(b)<=0),wait=mine.length-ready.length,ex=db.expenses.filter(e=>ids.includes(e.car)&&!e.paidOut);
  const trip=ex.filter(e=>TRIP.includes(e.cat)).reduce((s,e)=>s+e.amt,0),net=ready.reduce((s,b)=>s+earned(b),0)-trip,cut=net*o.share/100,rest=ex.filter(e=>!TRIP.includes(e.cat)),less=rest.reduce((s,e)=>s+e.amt,0);
  return{ready,wait,ex,rest,trip,net,cut,less,due:cut-less};
}
function attention(){
  const T=today(),a=[];
  for(const b of db.bookings){ const c=car(b.car),s=status(b),n=`${c.name}, ${b.renter}`;if(b.cancelled){if(b.cx?.refund&&!b.cx.sent)a.push([.4,'Refund '+peso(b.cx.refund),n,'','Refund',b.id,1]);continue}
    if(b.pending){const w=need(b);a.push(w.length?[.6,'Waiting for '+w.join(' and '),n,'','Follow up',b.id]:[.5,'New booking request',n+(b.far?', outside the area: '+b.dest:''),'','Review',b.id]);continue}
    if(s==='Late'){const l=late(b);a.push([0,l.h?`${durTxt(l.h)} late, ${peso(l.fee)} fee`:'Just past the return time',n,'','Return',b.id,1])}
    else if(s==='Out'&&b.end===T)a.push([1,'Back today, '+clock(b.et),n,'Check the car, then settle the deposit','Return',b.id]);
    else if(s==='Reserved'&&b.start<=T)a.push([1,(b.how==='delivery'?'Deliver':'Going out')+(b.start===T?' today, ':' since '+nice(b.start)+', ')+clock(b.t),b.how==='delivery'?n+', '+b.addr:n,`Balance ${peso(bal(b))}`,'Release',b.id]);
    if(b.returned&&bal(b)>0)a.push([2,'Unpaid '+peso(bal(b)),n,`Returned ${nice(b.end)}`,'Collect',b.id,1]);
    if(b.returned&&b.dep.state==='held')a.push([3,'Deposit to settle '+peso(b.dep.amt),n,`Car back ${nice(b.end)}`,'Settle',b.id]);
  }
  for(const c of db.cars)for(const[k,d]of Object.entries(c.papers)){if(!d)continue;const n=diff(T,d);if(n<=30)a.push([n<0?1.5:4,`${k} ${n<0?'overdue':'due '+nice(d)}`,`${c.name} ${c.plate}`,n<0?`${pl(-n,'day')} past ${nice(d)}`:`In ${pl(n,'day')}`,'Update','car:'+c.id,n<0])}
  return a.sort((x,y)=>x[0]-y[0]);
}

if(LIVE)db={brand:{...RULES,name:LIVE.name||'',place:LIVE.place||'',logo:!!LIVE.logo,color:'#141414',owners:false},owners:[],cars:[],bookings:[],expenses:[],notes:[],payouts:[]};
else{try{db=JSON.parse(localStorage.getItem(KEY));touched=!!db}catch{}if(!db?.cars)db=seed()}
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
  if(/\b(back|returned)\b/.test(t)){const b=mine.find(b=>b.released&&!b.returned);if(b){const l=late(b);return{k:'back',b,say:`<b>Car is back</b> ${esc(car(b.car).name)}, ${esc(b.renter)}${l.fee?`, ${durTxt(l.h)} late, ${peso(l.fee)} fee`:''}`}}}
  if(amt&&(who.length||/\b(paid|payment|received|collected|gcash|maya)\b/.test(t))&&owes){const how=/gcash/.test(t)?'GCash':/maya/.test(t)?'Maya':/bank|transfer/.test(t)?'Bank transfer':'Cash',a=Math.min(amt,bal(owes));return{k:'pay',b:owes,amt:a,how,date,say:`<b>Payment</b> ${esc(owes.renter)}, ${esc(car(owes.car).name)}, ${peso(a)}, ${how}`}}
  if(c&&amt)return{k:'exp',c,cat:'Other',amt,date,say:`<b>Expense</b> ${esc(c.name)}, Other, ${peso(amt)}, ${when}`};
  return{k:'note',date,say:'<b>Note</b> Saved to today'};
}
function preview(){const p=parse(ui.note);$('#np').innerHTML=!p?'Type it like a note. The app files it for you.':p.k==='ask'?'Which car? &nbsp;'+p.cs.map(c=>`<button data-addcar="${esc(c.name)}">${esc(c.name)}</button>`).join(''):p.say;$('#nsave').disabled=!p||p.k==='ask'}
function saveNote(){
  const p=parse(ui.note),raw=ui.note.trim();if(!p||p.k==='ask')return;ui.note='';ui.per='day';ui.at=today();
  if(p.k==='exp')change(`${p.cat} ${peso(p.amt)} saved`,()=>db.expenses.push({id:uid(),car:p.c.id,date:p.date,cat:p.cat,amt:p.amt,note:'',paidOut:false,t:Date.now()}));
  else if(p.k==='pay')change(`${peso(p.amt)} payment saved`,()=>p.b.pays.push({amt:p.amt,date:p.date,how:p.how,t:Date.now()}));
  else if(p.k==='back'){change('Car is back',()=>giveBack(p.b,today(),hm(new Date())));bookSheet(p.b.id)}
  else change('Note saved',()=>(db.notes??=[]).push({id:uid(),date:p.date,text:raw,t:Date.now()}));
}
// everything that happened between two dates, newest first
function activity(a,b){
  const L=[],inr=d=>d>=a&&d<=b;
  for(const k of db.bookings){if(k.pending&&!k.cancelled||k.cancelled&&!k.cx)continue;const c=car(k.car).name;if(k.cancelled){if(inr(k.cx.date))L.push({d:k.cx.date,t:k.cx.t||1.5,h:'Cancelled',s:`${c}, ${k.renter}, by ${k.cx.by==='us'?'us':'the renter'}`,bk:k.id});if(k.cx.sent&&inr(k.cx.sent))L.push({d:k.cx.sent,t:k.cx.t2||1.6,h:'Refund',s:`${k.renter}, ${c}`,v:-k.cx.refund,bk:k.id})}
    k.pays.forEach(p=>inr(p.date)&&p.how!=='Deposit'&&L.push({d:p.date,t:p.t||3,h:'Payment',s:`${k.renter}, ${c}, ${p.how}`,v:p.amt,bk:k.id}));
    if(k.released&&inr(k.start))L.push({d:k.start,t:2,h:'Car out',s:`${c}, ${k.renter}`,bk:k.id});
    const bd=k.back?.d||k.end;if(k.returned&&inr(bd))L.push({d:bd,t:1,h:'Car back',s:`${c}, ${k.renter}`,bk:k.id})}
  db.expenses.forEach(e=>inr(e.date)&&L.push({d:e.date,t:e.t||2.5,h:e.cat,s:car(e.car).name,v:-e.amt,car:e.car}));
  (db.notes||[]).forEach(n=>inr(n.date)&&L.push({d:n.date,t:n.t,h:'Note',s:n.text}));
  return L.sort((x,y)=>y.d.localeCompare(x.d)||y.t-x.t);
}
function sheetText(a,b){
  const R=[['Date','Type','Details','In','Out']];activity(a,b).reverse().forEach(x=>R.push([x.d,x.h,x.s,x.v>0?x.v:'',x.v<0?-x.v:'']));
  const all=calcAll(a,b),k=f=>Math.round(all.reduce((s,x)=>s+x[f],0));R.push([],['Rental earned','','',k('rent')],['Expenses','','','',k('cost')],["Partners' share",'','','',k('ownerCut')],['Profit','','',k('profit')]);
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
const BASE=(document.currentScript?.src||'').replace(/app\.js.*$/,'');
// the sample car photos are free to use as long as these credits stay
const CREDITS=[["mg5", "MG 5", "User3204", "2020_SAIC_MG_5_(front).jpg"], ["avanza-green", "Avanza", "Ethan Llamas", "2024_Toyota_Avanza_1.3_E_in_Greenish_Gun_Metal_Mica_Metallic,_07-15-2024.jpg"], ["xpander-black", "Xpander", "Captainmorlypogi1959", "Mitsubishi_Xpander_1.5_GLS_(Expander)_2024.jpg"], ["mirage-g4", "Mirage", "Ethan Llamas", "Mitsubishi_Mirage_G4_A10_FL_1.2_GLX_Titanium_Gray_Metallic_01.jpg"], ["vios-silver", "Vios Silver", "Ethan Llamas", "2023_Toyota_Vios_1.3_E_in_Silver_Metallic,_front_right.jpg"], ["vios-red", "Vios Red", "Ethan Llamas", "2024_Toyota_Vios_1.3_XLE_in_Super_Red_V,_front_right.jpg"], ["xpander", "Xpander", "Andra Febrian", "2020_Mitsubishi_Xpander_Ultimate_1.5_(Indonesia)_front_view.jpg"], ["avanza", "Avanza", "Andra Febrian", "2021_Toyota_Avanza_1.5_G_Toyota_Safety_Sense_(Indonesia)_front_view_03.jpg"], ["urvan", "Urvan", "Ethan Llamas", "2024_Nissan_Urvan_2.5_Standard_in_Alpine_White,_front_right.jpg"], ["hiace", "Hi-Ace", "Ethan Llamas", "2021_Toyota_Hiace_2.8_Super_Grandia_Elite_in_Platinum_White_Pearl_Mica,_front_right.jpg"], ["mirage", "Mirage", "Mr.choppers", "2019_Mitsubishi_Mirage_RF_in_Infrared,_front_right.jpg", "3.0"], ["innova", "Innova", "Andra Febrian", "2021_Toyota_Kijang_Innova_2.0_G_(Indonesia)_front_view_01.jpg"]];
const credits=()=>db.cars.some(c=>c.photo?.startsWith('cars/'))?`<details class="cred"><summary>Photo credits</summary><div>Sample photos from Wikimedia Commons. Edited: backgrounds removed, plates covered, the Avanza and MG 5 flipped, the Xpander darkened.${CREDITS.filter(x=>db.cars.some(c=>c.photo==='cars/'+x[0]+'.webp')).map(([,c,w,f,v='4.0'])=>`<br><a href="https://commons.wikimedia.org/wiki/File:${encodeURI(f)}" target="_blank" rel="noopener">${c}</a> by ${w}, <a href="https://creativecommons.org/licenses/by-sa/${v}/" target="_blank" rel="noopener">CC BY-SA ${v}</a>`).join('')}</div></details>`:'';
const pic=c=>c.photo?`<img class="ph ${c.photo.startsWith('data:')?'own':''}" src="${c.photo.startsWith('data:')?c.photo:BASE+c.photo}" alt="${esc(c.name)}">`:carSvg(c.type,c.color);
const thumb=c=>`<span class="car">${pic(c)}</span>`;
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
  const T=today(),s=add(T,priv?0:ui.from),s0=at(s),D=[...Array(14)].map((_,i)=>add(s,i));
  return`<section class="card"><div class="hd"><h2>${priv?'Next 14 days':'Schedule'}</h2>${priv?'':`<span class="sp"></span><button class="ic" data-shift="-7" aria-label="Earlier">‹</button><button class="btn t td" data-shift="0">Today</button><button class="ic" data-shift="7" aria-label="Later">›</button>`}</div>
  <div class="bd"><span></span><div class="days">${D.map(d=>`<span class="${d===T?'now':''}">${dt(d).toLocaleDateString('en-US',{weekday:'narrow'})}<br>${dt(d).getDate()}</span>`).join('')}</div>
  ${list.map(c=>`<div class="nm">${esc(c.name)}</div><div class="lane">${priv?'':D.map(d=>`<button data-new="${c.id}|${d}" aria-label="Book ${esc(c.name)} on ${nice(d)}" ${d<T?'disabled':''}></button>`).join('')}${db.bookings.filter(b=>b.car===c.id&&!b.cancelled&&(!b.pending||!priv&&holds(b))&&S(b)<s0+14*864e5&&busyTo(b)>s0).map(b=>{const a=Math.max(0,(S(b)-s0)/864e5),z=Math.min(14,(busyTo(b)-s0)/864e5),st=status(b);if(priv)return`<span class="bk ${st==='Reserved'?'rs':st==='Returned'?'dn':''}" style="left:calc(${a/14*100}% + 2px);width:calc(${(z-a)/14*100}% - 4px)">${st==='Late'?'Out':st}</span>`;return`<button class="bk ${{Reserved:'rs',Returned:'dn',Late:'lt','On hold':'ho'}[st]||''}" style="left:calc(${a/14*100}% + 2px);width:calc(${(z-a)/14*100}% - 4px)" data-bk="${b.id}" aria-label="${esc(b.renter)}, ${st}">${esc(b.renter.split(' ')[0])}</button>`}).join('')}</div>`).join('')}</div>
  ${priv?'':'<p class="m" style="margin-top:12px">Tap a free day to book it. Striped means on hold.</p>'}</section>`;
}
const VIEWS={
home(){
  if(!db.cars.length)return empty('Add your first car','Once a car is in, you can take bookings and see its profit.','<button class="btn" data-act="carform">Add a car</button>');
  const{a,to}=span(),st=calcAll(a,to).sort((x,y)=>y.profit-x.profit),sum=k=>st.reduce((s,x)=>s+x[k],0),top=st[0],busy=[...st].sort((x,y)=>y.rent-x.rent)[0],mx=Math.max(1,...st.map(x=>x.rent)),at=attention(),act=activity(a,to),P=sum('profit'),day=ui.per==='day';
  const out=st.filter(x=>x.days).length,say=!sum('rent')?'No cars were out.':day?`${pl(out,'car')} on the road.`:busy.c!==top.c?`${esc(busy.c.name)} earned the most rental, but ${esc(top.c.name)} left the most profit.`:`${esc(top.c.name)} earned the most rental and left the most profit.`;
  const cats={};st.forEach(x=>{if(x.driver)cats['Driver pay']=(cats['Driver pay']||0)+x.driver;if(x.gas)cats.Gas=(cats.Gas||0)+x.gas;x.trip.forEach(e=>cats[e.cat]=(cats[e.cat]||0)+e.amt)});
  const ow=db.owners.map(o=>[o,st.filter(x=>x.o===o).reduce((s,x)=>s+x.ownerCut,0)]).filter(x=>x[1]),ch=sum('charged'),show=ui.all?at:at.slice(0,4),acts=ui.allact?act:act.slice(0,5);
  return`<div class="ask"><input id="note" autocomplete="off" enterkeyhint="done" aria-label="Type a note" placeholder="Xpander gas 3500" value="${esc(ui.note)}"><button class="btn" id="nsave" data-act="note" disabled>Save</button><div id="np" aria-live="polite"></div></div>
  <section class="hero"><div>${period(1)}<p class="pf">Profit <span>${label()}</span></p><div class="big ${P<0?'neg':''}">${peso(P)}</div><p class="say">${say}</p>
   <div class="facts"><span><b>${peso(sum('rent'))}</b><small>Rental</small></span><span><b>${peso(sum('cost'))}</b><small>Expenses</small></span>${db.brand.owners?`<span><b>${peso(sum('ownerCut'))}</b><small>Partners' share</small></span>`:''}</div></div>${chart()}</section>
  <div class="two"><section class="card"><div class="hd"><h2>How it adds up</h2></div><div class="sum" id="adds"><div><span>Rental</span><span>${peso(sum('rent')-sum('held'))}</span></div>${sum('held')?`<div><span>Kept downpayments</span><span>${peso(sum('held'))}</span></div>`:''}${Object.entries(cats).sort((x,y)=>y[1]-x[1]).map(([k,v])=>`<div><span>${esc(k)}</span><span>${peso(-v)}</span></div>`).join('')}${ow.map(([o,v])=>`<div><span>${esc(o.name)}'s ${o.share}%</span><span>${peso(-v)}</span></div>`).join('')}<div class="tt"><span>Profit</span><span class="${P<0?'neg':''}">${peso(P)}</span></div></div>${ch?`<p class="m">${peso(ch)} more in repairs and upkeep is charged to partners.</p>`:''}<button class="more" data-act="sheet">Copy to my spreadsheet</button></section>
  <section class="card"><div class="hd"><h2>${day?(a===today()?"Today's activity":'Activity'):'Activity'}</h2></div>${acts.map(x=>`<${x.bk||x.car?'button':'div'} class="li" ${x.bk?`data-bk="${x.bk}"`:x.car?`data-car="${x.car}"`:''}><div><b style="font-weight:500">${esc(x.h)}</b><br><small>${esc(x.s)}${day?'':', '+nice(x.d)}</small></div>${x.v?`<b class="${x.v<0?'':''}" style="font-weight:500">${x.v>0?'+':''}${peso(x.v)}</b>`:''}</${x.bk||x.car?'button':'div'}>`).join('')||'<p class="m">Nothing recorded yet.</p>'}${act.length>5?`<button class="more" data-act="allact">${ui.allact?'Show less':`Show all ${act.length}`}</button>`:''}</section></div>
  <div class="two"><section class="card"><div class="hd"><h2>To do</h2></div>${at.length?show.map(a=>`<button class="li" ${a[5].startsWith('car:')?`data-car="${a[5].slice(4)}"`:`data-bk="${a[5]}"`}><div><b class="${a[6]?'neg':''}">${esc(a[1])}</b><br><small>${esc(a[2])}</small></div><span class="go">${a[4]}</span></button>`).join('')+(at.length>4?`<button class="more" data-act="all">${ui.all?'Show less':`Show all ${at.length}`}</button>`:''):'<p class="m">All clear.</p>'}</section>
  <section class="card" id="percar"><div class="hd"><h2>Profit per car</h2></div>
  ${st.map(x=>`<button class="li" data-car="${x.c.id}">${thumb(x.c)}<div><div class="row"><span>${esc(x.c.name)}</span><b class="sp ${x.profit<0?'neg':''}">${peso(x.profit)}</b></div>${x.rent?`<div class="bar" style="width:${Math.max(4,x.rent/mx*100)}%"><i style="width:${Math.max(0,Math.min(100,x.profit/x.rent*100))}%"></i></div>`:''}<small>${x.rent?`from ${peso(x.rent)} rental`:'No rental'}</small></div></button>`).join('')}</section></div>
  ${board()}
  ${LIVE?'':'<p class="m" style="margin-top:44px">Demo. Names and figures are samples.</p>'}`;
},
bookings(){
  const F=['All','On hold','Waiting','Out','Reserved','Late','Unpaid','Returned','Cancelled'],ok=b=>ui.filter==='All'?!b.cancelled:ui.filter==='Unpaid'?b.released&&bal(b)>0:status(b)===ui.filter;
  const q=(ui.q||'').toLowerCase(),ls=db.bookings.filter(ok).filter(b=>!q||(b.renter+b.no+b.phone+car(b.car).name).toLowerCase().includes(q)).sort((a,b)=>b.start.localeCompare(a.start));
  return`<div class="pt"><h1>Bookings</h1><button class="btn t sp" data-go="book">Renter page</button><button class="btn" data-act="new">New</button></div>
  <input id="q" type="search" placeholder="Search renter, car or number" aria-label="Search bookings" value="${esc(ui.q||'')}" >
  <div class="chips">${F.map(f=>`<button data-filter="${f}" aria-pressed="${ui.filter===f}">${f}</button>`).join('')}</div>
  <section class="card" id="bl">${ls.length?ls.map(b=>`<button class="li" data-bk="${b.id}">${thumb(car(b.car))}<div><b>${esc(b.renter)}</b><br><small>${esc(car(b.car).name)}, ${b.hrs} hours<br>${nice(b.start)}, ${clock(b.t)}</small></div><div class="r">${pill(b)}<br><small class="${b.released&&bal(b)>0?'neg':''}">${b.pending&&!b.cancelled?peso(total(b)):bal(b)>0&&!b.cancelled?peso(bal(b))+' left':b.cancelled?(kept(b)?peso(kept(b))+' kept':b.cx?.refund?(b.cx.sent?'Refunded':'To refund'):''):'Paid'}</small></div></button>`).join(''):'<p class="m" style="padding:20px 0;text-align:center">No bookings here.</p>'}</section>`;
},
cars(){
  return`<div class="pt"><h1>Cars</h1><button class="btn sp" data-act="carform">Add a car</button></div><div style="margin-bottom:26px">${period()}</div>
  ${db.cars.length?`<div class="cars">${db.cars.map(c=>{const{a,to}=span(),x=calc(c,a,to),out=db.bookings.find(b=>b.car===c.id&&b.released&&!b.returned&&!b.cancelled);return`<button class="card" data-car="${c.id}">${pic(c)}<div class="row"><h2>${esc(c.name)}</h2><span class="pill sp ${out?(status(out)==='Late'?'b':'a'):''}">${out?(status(out)==='Late'?'Late':'Until '+nice(out.end)+', '+clock(out.et)):'In garage'}</span></div><div class="row" style="margin-top:2px"><span class="${x.profit<0?'neg':''}" style="font-size:17px">${peso(x.profit)} profit</span><small class="sp">${pl(x.days,'day')} booked</small></div></button>`}).join('')}</div>`:empty('No cars yet','Add the first one to start taking bookings.','')}`;
},
expenses(){
  const{a,to}=span(),ls=db.expenses.filter(e=>e.date>=a&&e.date<=to).sort((a,b)=>b.date.localeCompare(a.date)),by={};ls.forEach(e=>by[e.cat]=(by[e.cat]||0)+e.amt);
  const c=Object.entries(by).sort((a,b)=>b[1]-a[1]),mx=c[0]?.[1]||1;
  return`<div class="pt"><h1>Expenses</h1><button class="btn sp" data-act="exp" ${db.cars.length?'':'disabled'}>Add expense</button></div><div style="margin-bottom:26px">${period()}</div>
  <div class="two" style="margin-top:0"><section class="card"><small>Total car expenses</small><div class="n" style="font-size:44px;margin:2px 0 20px">${peso(ls.reduce((s,e)=>s+e.amt,0))}</div>${c.map(([k,v])=>`<div style="padding:8px 0"><div class="row"><span>${k}</span><b class="sp">${peso(v)}</b></div><div class="bar"><i style="width:${v/mx*100}%"></i></div></div>`).join('')}<p class="m" style="margin-top:12px">Driver pay and gas set on a booking are counted on Home.</p></section>
  <section class="card"><h2 style="margin-bottom:8px">Recent</h2>${ls.map(e=>`<div class="li">${thumb(car(e.car))}<div><b>${esc(e.cat)}</b><br><small>${esc(car(e.car).name)}, ${nice(e.date)}${e.note?', '+esc(e.note):''}${car(e.car).owner?'. Charged to partner':''}</small></div><b>${peso(e.amt)}</b><button class="btn t" data-delexp="${e.id}" aria-label="Delete ${esc(e.cat)} ${peso(e.amt)}">✕</button></div>`).join('')||'<p class="m">Nothing recorded for this time.</p>'}</section></div>`;
},
partners(){
  return`<div class="pt"><h1>Partners</h1><button class="btn sp" data-act="owner">Add a partner</button></div>
  
  ${db.owners.length?`<div class="two" style="margin-top:0">${db.owners.map(o=>{const d=ownerDue(o),cs=db.cars.filter(c=>c.owner===o.id);return`<section class="card"><div class="row"><div><h2>${esc(o.name)}</h2><small>${esc(o.where)}${o.where?', ':''}${o.share}% share</small></div></div>
   <div class="row" style="margin:14px 0 6px">${cs.map(c=>`<div style="flex:0 1 130px">${pic(c)}<small>${esc(c.name)}</small></div>`).join('')||'<small>No cars linked yet. Choose this partner when you add or edit a car.</small>'}</div>
   <div class="sum" style="margin-top:12px"><div><span>${pl(d.ready.length,'finished booking')}, after driver and gas</span><b>${peso(d.net)}</b></div><div><span>Partner's ${o.share}%</span><b>${peso(d.cut)}</b></div><div><span>Car costs you paid</span><b>${peso(-d.less)}</b></div><div class="tt"><span>To pay</span><span class="${d.due<0?'neg':''}">${peso(d.due)}</span></div></div>
   ${d.wait?`<p class="m">${pl(d.wait,'more booking')} will count once returned and fully paid.</p>`:''}
   <button class="btn t" style="padding:0;margin-top:8px" data-oview="${o.id}">See what this partner sees</button><div class="acts"><button class="btn q" data-stmt="${o.id}">View statement</button><button class="btn" data-payout="${o.id}" ${d.due>0?'':'disabled'}>Mark as paid</button></div></section>`}).join('')}</div>`:empty('No partners yet','Add someone who lends you a car, then link the car to them.','')}
  ${db.payouts.length?`<section class="card" style="margin-top:16px"><h2>Paid out</h2>${db.payouts.map(p=>`<div class="li"><div><b>${esc(p.name)}</b><br><small>${nice(p.date)}</small></div><b>${peso(p.amt)}</b></div>`).join('')}</section>`:''}`;
},
book(){ // what a renter sees: only free cars and prices, never other renters
  if(ui.sent){const b=bk(ui.sent);if(b)return`<div style="text-align:center;padding:40px 0"><div style="max-width:380px;margin:auto">${pic(car(b.car))}</div><h1 class="lead" style="margin:20px auto 12px">Request sent</h1><p class="m" style="font-size:18px">${esc(car(b.car).name)}, ${rng(b)}. ${esc(db.brand.name)} will check your documents and downpayment, then confirm. The car is held for you until then.</p><div class="acts" style="max-width:420px;margin:28px auto 0">${ONLY?'':'<button class="btn" data-act="seereq">See it in the app</button>'}<button class="btn q" data-act="again">Book another</button></div>${LIVE?`<p style="margin-top:28px">Your booking number is <b>${esc(b.no)}</b>.</p>`:ONLY?'<p class="m" style="margin-top:28px">Sample page. Nothing was sent.</p>':''}</div>`}
  const r=ui.req,foot=contact()+(LIVE?LIVE.test?'<p class="m" style="margin-top:44px">Test page. Please use made-up details only.</p>':'':ONLY?'<p class="m" style="margin-top:44px">Sample page. Requests are not sent yet.</p>':''),q=r.start?span2(r.start,r.t,r.hrs):null;
  if(r.step===2&&q)return`<p class="st3">Step 2 of 4</p><h1 class="lead" style="margin-top:4px">Choose your car</h1><div class="row" style="margin:12px 0 34px;flex-wrap:wrap;gap:4px 14px"><span style="font-size:18px">${rng(q)}<br>${hrsTxt(r.hrs)}, ${r.drv?'with driver, '+waysTxt(r.drv):'self-drive'}</span><button class="btn t" style="padding:0" data-act="redate">Change</button></div>${db.cars.some(c=>c.photo?.startsWith('cars/'))?'<p class="m" style="margin:-18px 0 22px">Sample photos. The actual car may look different.</p>':''}${db.cars.some(c=>c.area)?`<p class="note a" style="margin:0 0 30px">${farLink(db.cars.find(c=>c.area).area)}</p>`:''}<div id="offers">${offers()}</div>${credits()}${foot}`;
  const c=car(r.car);if(r.step>2&&q&&c)return(r.step===3?stepDetails:stepDocs)(r,c,q)+foot;
  const past=q&&S(q)<Date.now(),f=q&&!past?free(S(q),E(q)).length:0,o=q&&!past&&!f?nextOpen(r):'',D6=HRS.slice(0,6);
  return`<p class="st3">Step 1 of 4</p><h1 class="lead" style="margin-top:4px">When do you need a car?</h1>${calendar()}
  <div class="w3"><h2>Start time</h2><select id="r_t" aria-label="Start time">${timeOpts(r.t)}</select>
  <h2>How long?</h2><div class="dur" role="group" aria-label="How long">${D6.map(h=>`<button data-hrs="${h}" aria-pressed="${r.hrs===h}">${h} hours${h>12?`<small>${pl(h/24,'day')}</small>`:'<small>Half day</small>'}</button>`).join('')}</div><select id="r_long" class="${r.hrs>120?'on':''}" aria-label="Longer rental"><option value="">Longer than 5 days</option>${hourOpts(r.hrs,144)}</select>
  <h2>Driver</h2></div><div class="two3" role="group" aria-label="Driver"><button data-drv="0" aria-pressed="${!r.drv}">Self-drive</button><button data-drv="${r.drv||1}" aria-pressed="${!!r.drv}">With driver</button></div>${r.drv?`<div class="dur w2" role="group" aria-label="Driver trips"><button data-drv="1" aria-pressed="${r.drv===1}">One way<small>${peso(wayFee(1))}</small></button><button data-drv="2" aria-pressed="${r.drv===2}">Both ways<small>${peso(wayFee(2))}</small></button></div><p class="m" style="margin-top:4px">The driver's fee is ${peso(wayFee(1))} for each way.</p>`:''}
  <div class="ret3" aria-live="polite">${!q?'<span class="m" style="font-size:17px">Tap your pickup date on the calendar.</span>':past?'<span class="neg">That start time has already passed. Please choose a later one.</span>':`<span>Pickup<b>${wday(q.start)}, ${clock(q.t)}</b></span><span>Return by<b>${wday(q.end)}, ${clock(q.et)}</b></span>${f?'':'<span class="neg">No cars are free for all of that time.</span>'}`}</div>
  ${q&&!past&&!f?(o?`<button class="btn q big3" data-open="${o}">Try ${wday(o)}, ${clock(slot(o))}</button>`:''):`<button class="btn big3" data-act="tocars" ${f?'':'disabled'}>${f?`See ${pl(f,'available car')}`:'See available cars'}</button>`}${foot}`;
},
ownerview(){ // what a partner owner sees: only their cars, their share, no renter details
  const o=own(ui.oid),cs=db.cars.filter(c=>c.owner===o.id),ids=cs.map(c=>c.id),d=ownerDue(o),cut=b=>earned(b)*o.share/100;
  const bs=db.bookings.filter(b=>ids.includes(b.car)&&(b.cancelled?kept(b):!b.pending)),up=bs.filter(b=>!b.returned&&!b.cancelled),got=db.payouts.filter(p=>p.owner===o.id||p.name===o.name);
  const L=[...up].sort((a,b)=>a.start.localeCompare(b.start)).concat(bs.filter(b=>(b.returned||b.cancelled)&&!b.paidOut).sort((a,b)=>b.start.localeCompare(a.start)));
  return`<section class="hero" style="padding-top:16px"><div><p style="font-size:17px">${esc(o.name)}, your next payout</p><div class="big2">${peso(d.due)}</div><p class="say">Your ${o.share}% from ${pl(d.ready.length,'finished booking')}${d.less?`, less ${peso(d.less)} in car costs`:''}.</p>
   <div class="facts"><span><b>${peso(up.reduce((t,b)=>t+cut(b),0))}</b><small>Expected next</small></span><span><b>${peso(got.reduce((t,p)=>t+p.amt,0))}</b><small>Paid to you</small></span><span><b>${cs.length}</b><small>${cs.length===1?'Car':'Cars'}</small></span></div></div>
   <div class="row" style="justify-content:center;gap:20px">${cs.map(c=>`<div style="flex:0 1 240px;text-align:center">${pic(c)}<b style="font-weight:600">${esc(c.name)}</b><br><small>${pl(calc(c,add(today(),-59),today()).days,'day')} booked in 60 days</small></div>`).join('')||'<p class="m">No cars linked yet.</p>'}</div></section>
  ${cs.length?board(cs,1):''}
  <div class="two"><section class="card"><h2 style="margin-bottom:6px">Bookings</h2>${L.map(b=>`<div class="li"><div><b style="font-weight:500">${esc(car(b.car).name)}</b><br><small>${nice(b.start)} to ${nice(b.end)}</small></div><div class="r"><b>${peso(cut(b))}</b><br><small>${{Late:'Out',Returned:bal(b)>0?'Waiting for payment':'Finished',Cancelled:'Cancelled, downpayment kept'}[status(b)]||status(b)}</small></div></div>`).join('')||'<p class="m">No bookings yet.</p>'}</section>
  <section class="card"><h2 style="margin-bottom:6px">Car costs</h2>${d.rest.map(e=>`<div class="li"><div><b style="font-weight:500">${esc(e.cat)}</b><br><small>${esc(car(e.car).name)}, ${nice(e.date)}</small></div><b>${peso(-e.amt)}</b></div>`).join('')||'<p class="m">No costs to take off.</p>'}
  <h2 style="margin:44px 0 6px">Paid to you</h2>${got.map(p=>`<div class="li"><div>${nice(p.date)}</div><b>${peso(p.amt)}</b></div>`).join('')||'<p class="m">No payouts yet.</p>'}</section></div>
  <p class="m" style="margin-top:44px">Amounts are your share after driver and gas. Renter details stay private.</p>`;
},
setup(){
  return`<div class="pt"><h1>Setup</h1></div><div class="two" style="margin-top:0"><section class="card"><h2 style="margin-bottom:14px">This business</h2><label for="bname">Business name</label><input id="bname" value="${esc(db.brand.name)}" maxlength="50"><p class="m" style="margin-top:18px;font-weight:500">Color</p><div class="cols">${COLORS.map((c,i)=>`<button style="background:${c};color:${c}" data-color="${c}" aria-pressed="${db.brand.color===c}" aria-label="Color ${i+1}"></button>`).join('')}</div>
  <label class="sw" style="margin-top:16px" for="sown">Uses partner cars<input type="checkbox" id="sown" ${db.brand.owners?'checked':''}></label><p class="m">Turn this off for a client who owns every car.</p></section>
  <section class="card"><h2 style="margin-bottom:14px">Booking rules</h2><div class="f"><label>Downpayment, %<input id="s_down" inputmode="numeric" value="${esc(db.brand.down)}"></label><label>GCash number<input id="s_gcash" value="${esc(db.brand.gcash)}"></label><label class="w">Driver or delivery fee, each way<input id="s_driver" inputmode="numeric" value="${esc(db.brand.driver??1500)}"></label><label class="w">Security deposit, every car<input id="s_dep" inputmode="numeric" value="${esc(depAmt())}"></label><label>Late fee, per 30 minutes<input id="s_late" inputmode="numeric" value="${esc(db.brand.late/2)}"></label><label>Hours late for a full day<input id="s_lateMax" inputmode="numeric" value="${esc(db.brand.lateMax)}"></label><label class="w">Documents for self-drive<input id="s_self" value="${esc(db.brand.self)}"></label><label class="w">Documents with driver<input id="s_drv" value="${esc(db.brand.drv)}"></label><label class="w">Office for pickup<input id="s_office" value="${esc(db.brand.office)}"></label></div><p class="m" style="margin-top:12px">Separate documents with commas. A booking goes on the calendar only when these are complete.</p></section>
  <section class="card"><h2 style="margin-bottom:14px">Contact details</h2><div class="f"><label>Business number<input id="s_phone" type="tel" value="${esc(db.brand.phone||'')}"></label><label>Second number<input id="s_phone2" type="tel" value="${esc(db.brand.phone2||'')}"></label><label>Viber<input id="s_viber" type="tel" value="${esc(db.brand.viber||'')}"></label><label>Email<input id="s_email" type="email" value="${esc(db.brand.email||'')}"></label><label class="w">Facebook page name or link<input id="s_fb" value="${esc(db.brand.fb||'')}"></label></div><p class="m" style="margin-top:12px">Renters see these on the booking page.</p></section>
  ${LIVE?'<section class="card"><h2 style="margin-bottom:8px">Your data</h2><p class="m">Everything is saved in your own Google Sheet. IDs and receipts are in your Google Drive. Please make changes here in the app, not in the sheet.</p><div class="acts"><button class="btn q" data-act="signout">Sign out</button></div></section>':`<section class="card"><h2 style="margin-bottom:8px">Start another business</h2><p class="m">Clears the cars, bookings and partners so you can set up a new client from zero. The sample data can always be brought back.</p><div class="acts"><button class="btn q" data-act="blank">Start blank</button><button class="btn q" data-act="reset">Bring back sample</button></div><p class="m" style="margin-top:20px">This demo saves only on this phone or computer. The real version would have a login and share data between devices.</p></section>`}</div>${credits()}`;
}};
const defReq=()=>({step:1,start:'',t:'08:00',hrs:24,mon:today().slice(0,8)+'01',drv:0,name:'',phone:'',how:'office',addr:'',docs:{},rec:'',car:''});
const free=(s,e)=>db.cars.filter(c=>!clash(c.id,s,e).length&&(ui.req.drv||!c.driverOnly)&&(!c.only||c.only===ui.req.hrs));
// the start time that works on a day: today it can't be earlier than now
const slot=d=>{const r=ui.req,n=nextHalf();return at(d,r.t)>=Date.now()?r.t:n.d===d?n.t:''};
const openOn=d=>{const t=slot(d);if(!t)return 0;const q=span2(d,t,ui.req.hrs);return free(S(q),E(q)).length};
const nextOpen=r=>{for(let i=0;i<90;i++){const d=add(r.start,i);if(openOn(d))return d}return''};
function calendar(){ // one tap picks the pickup day; days with no car for that time and length are crossed off
  const r=ui.req,m=dt(r.mon),T=today(),len=new Date(m.getFullYear(),m.getMonth()+1,0).getDate(),lead=m.getDay(),this0=r.mon.slice(0,7)<=T.slice(0,7),end=r.start?plus(r.start,r.t,r.hrs).d:'';
  return`<div class="cal"><div class="hd"><h2>${m.toLocaleDateString('en-US',{month:'long',year:'numeric'})}</h2><span class="sp"></span><button class="ic" data-mon="-1" aria-label="Previous month" ${this0?'disabled style="opacity:.25"':''}>‹</button><button class="ic" data-mon="1" aria-label="Next month">›</button></div>
  <div class="g">${'SMTWTFS'.split('').map(x=>`<span>${x}</span>`).join('')}${'<i></i>'.repeat(lead)}${[...Array(len)].map((_,i)=>{const d=add(r.mon,i),past=d<T,full=!past&&!openOn(d),c=d===r.start?'a'+(end>d?' rg':''):r.start&&d===end?'z':r.start&&d>r.start&&d<end?'mid':'';return`<button data-cal="${d}" class="${c} ${full&&!c?'fu':''}" ${past||full?'disabled':''} aria-label="${nice(d)}${full?', no cars free':''}${c==='mid'?', in your rental':c==='z'?', return day':c?', pickup day':''}">${i+1}</button>`}).join('')}</div></div>`;
}
const rateTxt=(r,c,h=r.hrs)=>(h<24?`${peso(halfOf(c))} for 12 hours`:`${peso(c.rate)} per 24 hours${h%24?`<br>${peso(halfOf(c))} for the last 12`:''}`)+(tripsOf(r,c)?`<br>${peso(wayFee(tripsOf(r,c)))} ${feeName(tripsOf(r,c),fetchOf(r,c),c.driverOnly).toLowerCase()}`:'');
function offers(){
  const r=ui.req,q=span2(r.start,r.t,r.hrs);if(S(q)<Date.now())return'<p class="neg">That start time has already passed. Please choose a later one.</p>';
  const f=free(S(q),E(q)).sort((a,b)=>a.rate-b.rate),v=db.cars.filter(c=>c.driverOnly&&!f.includes(c)&&!clash(c.id,S(q),S(q)+(c.only||r.hrs)*36e5).length);
  return(f.length?`<div class="cars">${f.map(c=>`<div class="offer">${pic(c)}<div class="row"><h2>${esc(c.name)}</h2><b class="sp" style="font-size:19px;font-weight:600">${peso(reqTotal(r,c))}</b></div><div class="row" style="align-items:start"><small>${{sedan:'Sedan',hatch:'Hatchback',mpv:'MPV',suv:'SUV',van:'Van'}[c.type]} ${esc(c.year)}${c.tone?'<br>'+esc(c.tone):''}${c.driverOnly?`<br>With driver only${c.only?', '+c.only+' hours':''}`:''}${c.area?`<br>Within ${esc(c.area)}`:''}</small><small class="sp r" style="flex:none">${rateTxt(r,c)}${c.tbc?'<br>Sample rate':''}</small></div><button class="btn q" data-req="${c.id}">Request this car</button></div>`).join('')}</div>`:(o=>`<p style="font-size:18px">No cars are free for that time.</p>${o?`<button class="btn q" style="margin-top:14px" data-open="${o}">Try ${wday(o)}, ${clock(slot(o))}</button>`:''}`)(nextOpen(r)))+(v.length?`<div class="note a" style="margin-top:34px"><b>Need a van?</b> The ${esc(v[0].name)} comes with a driver${v[0].only?` and is for ${v[0].only} hours only`:''}.<br><button class="btn t" style="padding:0;margin-top:4px" data-van="${v[0].only||r.hrs}">See the ${esc(v[0].name)}</button></div>`:'');
}
const reqTotal=(r,c)=>cost(c.rate,halfOf(c),r.hrs)+wayFee(tripsOf(r,c)), reqDocs=(r,c)=>docsFor(r.drv||c.driverOnly);
const reqHead=(r,c,q,k,t)=>`<div class="form3"><p class="st3">Step ${k} of 4</p><h1 class="lead" style="margin-top:4px;font-size:clamp(34px,6vw,48px)">${t}</h1><div class="row" style="margin-top:18px"><span style="width:112px;flex:none">${pic(c)}</span><div><b style="font-weight:600;font-size:18px">${esc(c.name)}</b><br><small>${rng(q)}<br>${hrsTxt(r.hrs)}, ${waysOf(c,r.drv)?'with driver'+(c.driverOnly?'':', '+waysTxt(waysOf(c,r.drv))):'self-drive'}</small></div><button class="btn t sp" style="padding:0;flex:none" data-act="${k===3?'recar':'redetail'}">Change</button></div>`;
function stepDetails(r,c,q){
  return reqHead(r,c,q,3,'Your details')+`<h2>How will you get the car?</h2><div class="two3" style="margin:0" role="group" aria-label="Pickup or delivery"><button data-how="office" aria-pressed="${r.how==='office'}">Pick up at office</button><button data-how="delivery" aria-pressed="${r.how==='delivery'}">Deliver to me</button></div>
  ${r.how==='office'?`<p class="m" style="margin-top:14px">${esc(db.brand.office||'The office address will be sent to you.')}</p>`:`<div class="f" style="margin-top:14px"><label class="w">Delivery address<input id="r_addr" autocomplete="off" placeholder="House, street, city" value="${esc(r.addr)}"></label></div>${waysOf(c,r.drv)?`<p class="m" style="margin-top:10px">The driver brings the car to you, so there is no extra delivery fee.</p>`:`<div class="dur w2" role="group" aria-label="Delivery trips"><button data-col="0" aria-pressed="${!r.col}">Delivery only<small>${peso(wayFee(1))}</small></button><button data-col="1" aria-pressed="${!!r.col}">Delivery and collection<small>${peso(wayFee(2))}</small></button></div><p class="m" style="margin-top:4px">${r.col?'The car is brought to you and collected from you after.':'You return the car to the office.'}</p>`}`}
  <h2>Where are you going?</h2>${c.area?`<p class="m" style="margin:-4px 0 10px">The rate covers ${esc(c.area)}.</p><div class="two3" style="margin:0" role="group" aria-label="Trip area"><button data-far="0" aria-pressed="${!r.far}">Within the area</button><button data-far="1" aria-pressed="${!!r.far}">Outside the area</button></div>`:''}<div class="f" style="margin-top:14px"><label class="w">Destination<input id="r_dest" autocomplete="off" placeholder="City or place" value="${esc(r.dest||'')}"></label></div>${c.area&&r.far?`<p class="m" style="margin-top:10px">${esc(db.brand.name)} will send you the rate for your trip before your booking is confirmed.</p>`:''}
  <h2>Who is renting?</h2><div class="f"><label class="w">Your name<input id="r_name" autocomplete="off" value="${esc(r.name)}"></label><label class="w">Mobile<input id="r_phone" inputmode="tel" autocomplete="off" placeholder="0900 000 0000" value="${esc(r.phone)}"></label></div>
  <p class="neg" id="r_err" role="alert" style="margin-top:10px"></p><button class="btn big3" style="margin-top:14px" data-act="todocs">Continue</button></div>`;
}
function stepDocs(r,c,q){
  const t=reqTotal(r,c),d=downOf(t),ds=reqDocs(r,c),all=ds.every(x=>r.docs[x])&&(!d||r.rec),up=(k,l,v,sub='')=>`<label class="up ${v?'ok':''}"><i class="tick" style="font-style:normal">✓</i><span>${esc(l)}<small>${v?esc(v):sub}</small></span><b>${v?'Replace':'Add photo'}</b><input type="file" accept="image/*,.pdf" data-up="${esc(k)}" aria-label="Add ${esc(l)}"></label>`;
  return reqHead(r,c,q,4,'Documents and downpayment')+`<h2>Your documents</h2>${ds.map(x=>up('d:'+x,x,r.docs[x])).join('')}
  ${d?`<h2>Your downpayment</h2><div class="pay3"><small>${db.brand.down}% of ${peso(t)}</small><div class="n">${peso(d)}</div><p>Send by GCash to <b style="font-weight:600">${esc(db.brand.gcash||'the number you will receive')}</b></p>${LIVE&&!LIVE.test?'':"<small>This is a sample page. Please don't send money yet.</small>"}</div><div style="margin-top:12px">${up('rec','GCash receipt',r.rec,'A screenshot is fine')}</div>`:''}
  <div class="sum" style="margin:22px 0 6px"><div><span>Rental, ${r.hrs} hours</span><span>${peso(t-wayFee(tripsOf(r,c)))}</span></div>${tripsOf(r,c)?`<div><span>${feeName(tripsOf(r,c),fetchOf(r,c),c.driverOnly)}</span><span>${peso(wayFee(tripsOf(r,c)))}</span></div>`:''}<div><span>Downpayment now</span><span>${peso(-d)}</span></div><div class="tt"><span>Balance on ${r.how==='delivery'?'delivery':'pickup'}</span><span>${peso(t-d)}</span></div></div>
  <p class="m">A refundable ${peso(depAmt())} security deposit is also collected when you get the car.</p><p class="m" style="margin-top:10px">Please return the car by ${wday(q.end)}, ${clock(q.et)}. Late returns are ${lateRule(c)}.</p>${c.area?`<p class="m" style="margin-top:10px">${r.far?`Your trip is outside ${esc(c.area)}, so ${esc(db.brand.name)} will send you the rate first. If the trip is not confirmed, your downpayment is returned in full.`:`This rate is for trips within ${esc(c.area)}.`}</p>`:''}${d?`<p class="m" style="margin-top:10px">${esc(cxRule())}</p>`:''}
  <button class="btn big3" style="margin-top:20px" data-act="sendreq" ${all?'':'disabled'}>Send request</button><p class="m" style="margin-top:14px">${LIVE?'No one else can book this car for the next 15 minutes while you finish. ':''}Once you send this, the car is held for you for this time. It is booked when ${esc(db.brand.name)} confirms.</p>
  ${LIVE&&!LIVE.test?`<p class="m" style="margin-top:14px">Your documents go only to ${esc(db.brand.name)}, to check and keep a record of this rental.</p>`:`<div class="note a" style="margin-top:26px"><b>This is a ${LIVE?'test':'sample'} page.</b> Please don't add real IDs.${LIVE?'':' Photos are not saved or sent.'}<br><button class="btn t" style="padding:0;margin-top:4px" data-act="samples">Use sample files</button></div>`}</div>`;
}
const empty=(h,p,b)=>`<section class="card empty">${carSvg('sedan','#b9bdc5')}<h2>${h}</h2><p class="m" style="margin:6px 0 16px">${p}</p>${b}</section>`;
const IC={home:'M4 11L12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z',bookings:'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 11h16M8 3.500v4M16 3.500v4',cars:'M4 16v-3l2-5a2 2 0 0 1 2-1h8a2 2 0 0 1 2 1l2 5v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4.500 12.500h15M6 17v2M18 17v2',expenses:'M6 3.500h12v17l-3-2-3 2-3-2-3 2zM9 8.500h6M9 12.500h6',partners:'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3 20c0-3.500 2.500-5.500 6-5.500s6 2 6 5.500M16 5a3 3 0 0 1 0 6M17.500 15c2.200.6 3.500 2.300 3.500 5'};
function mark(){const b=db.brand,l=$('#logo');$('#bn').textContent=b.name||'Your business';$('#bs').textContent=sync||b.place||'';l.className=b.logo?'im':'';l.textContent=b.logo?'':(b.name.trim()[0]||'C').toUpperCase()}
function draw(){
  const b=db.brand;const st=document.documentElement.style;st.setProperty('--brand',b.color);st.setProperty('--acc',b.acc||b.color);st.setProperty('--tint',b.tint||b.color);st.setProperty('--onacc',b.acc?'#141414':'#fff');mark();
  
  if(ONLY)ui.view='book';
  if(ready)if(ui.view==='partners'&&!b.owners||!VIEWS[ui.view]||ui.view==='ownerview'&&!own(ui.oid))ui.view='home';
  if(!ui.req?.hrs)ui.req=defReq();
  if(LIVE&&!ready){document.body.className='pub only';$('#main').innerHTML=ONLY?`<div style="text-align:center;padding:90px 0"><p class="m" style="font-size:18px">${esc(ui.load||'Checking which cars are free')}</p>${ui.load?'<button class="btn" style="margin-top:18px" data-act="reload">Try again</button>':''}</div>`:gate();$('#pw')?.focus();return}
  document.body.className=['book','ownerview'].includes(ui.view)?'pub'+(ONLY?' only':''):'';
  $('#nav').innerHTML=['home','bookings','cars','expenses','partners'].filter(v=>v!=='partners'||b.owners).map(v=>`<button data-go="${v}" ${ui.view===v?'aria-current="page"':''}><svg viewBox="0 0 24 24"><path d="${IC[v]}"/></svg>${v[0].toUpperCase()+v.slice(1)}</button>`).join('');
  $('#main').innerHTML=VIEWS[ui.view]();if($('#note'))preview();
}
const hashOf=()=>ui.view==='ownerview'?'partner-'+ui.oid:ui.view;
function go(v,oid){ui.view=v;if(oid)ui.oid=oid;if(v==='book')ui.sent='';draw();scrollTo(0,0);try{if(location.hash.slice(1)!==hashOf())location.hash=hashOf()}catch{}}
function route(){if(ONLY||!ready)return;const x=location.hash.slice(1);if(!x||x===hashOf())return;if(x.startsWith('partner-')&&own(x.slice(8))){ui.view='ownerview';ui.oid=x.slice(8)}else if(VIEWS[x]&&x!=='ownerview')ui.view=x;else return;close();draw();scrollTo(0,0)}
addEventListener('hashchange',route);
/* ---------- the connected version: everything is kept in the owner's Google Sheet ---------- */
const TOK='rental-signin';
let tok='',ready=!LIVE,snapd={},rev=0,inflight=false,wait=0,retry=0,sync='';
if(LIVE&&!ONLY)try{tok=localStorage.getItem(TOK)||''}catch{}
const setTok=t=>{tok=t;try{t?localStorage.setItem(TOK,t):localStorage.removeItem(TOK)}catch{}};
const api=async(a,o={})=>{const c=new AbortController(),k=setTimeout(()=>c.abort(),6e4);try{const x=await fetch(LIVE.url,{method:'POST',body:JSON.stringify({a,token:tok||undefined,...o}),signal:c.signal});if(!x.ok)throw Error(x.status);return await x.json()}finally{clearTimeout(k)}};
const COLS=['cars','owners','bookings','expenses','notes','payouts'];
const flat=d=>{const m={};for(const c of COLS)for(const x of d[c])m[c+'|'+x.id]=JSON.stringify(x);m['brand|brand']=JSON.stringify(d.brand);return m};
const diffs=()=>{const n=flat(db),ops=[];for(const k in n)if(n[k]!==snapd[k]){const i=k.indexOf('|');ops.push({c:k.slice(0,i),id:k.slice(i+1),v:JSON.parse(n[k])})}for(const k in snapd)if(!(k in n)){const i=k.indexOf('|');ops.push({c:k.slice(0,i),id:k.slice(i+1),del:1})}return{n,ops}};
const show=t=>{sync=t;$('#bs').textContent=t||db.brand.place||''};
const queue=()=>{if(!ready)return;show('Saving');clearTimeout(wait);wait=setTimeout(push,500)};
const signedOut=()=>{setTok('');ready=false;close();draw()};
async function push(){
  if(inflight||!ready)return;const{n,ops}=diffs();if(!ops.length)return show('');inflight=true;let j;
  try{j=await api('sync',{ops})}catch{}
  inflight=false;
  if(!j||j.error==='busy'||j.error==='server'){show('Not saved yet. Trying again');clearTimeout(wait);wait=setTimeout(push,Math.min(3e4,3e3*++retry));return}
  retry=0;if(j.error==='login')return signedOut();
  if(j.error){show('');await pull(true);close();return toast(j.error==='clash'?`Not saved. ${j.who} already has that car at that time`:'Not saved. Someone is paying for that car right now. Try again in 15 minutes')}
  const behind=j.was!==rev||j.changed;snapd=n;rev=j.rev;if(diffs().ops.length)return push();show('');if(behind)pull(true)}
async function pull(force){
  if(!ready&&!tok||inflight||ready&&!force&&(dlg.open||diffs().ops.length||/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)))return;
  let j;try{j=await api('load',{rev:force?0:rev})}catch{if(!ready){ui.load='Could not connect. Check your internet, then try again.';draw()}return}
  if(j.error==='login')return signedOut();if(j.error){if(!ready){ui.load='Could not load your bookings. Please try again.';draw()}return}
  if(j.same||inflight||ready&&!force&&(dlg.open||diffs().ops.length))return;
  const had=new Set(db.bookings.map(b=>b.id)),fresh=ready?j.db.bookings.filter(b=>b.pending&&!b.cancelled&&!had.has(b.id)):[];
  db=j.db;db.brand={...RULES,...db.brand};snapd=flat(db);rev=j.rev;const first=!ready;ready=true;undo=null;if(first)route();draw();show(sync&&'');
  if(fresh.length&&!first)toast(`New booking request from ${fresh.at(-1).renter}`)}
function gate(){return tok?`<div style="text-align:center;padding:90px 0"><p class="m" style="font-size:18px">${esc(ui.load||'Loading your bookings')}</p>${ui.load?'<button class="btn" style="margin-top:18px" data-act="reload">Try again</button>':''}</div>`:`<form id="signin" class="form3" style="padding-top:40px"><h1 class="lead" style="font-size:42px">Sign in</h1><p class="m" style="margin:10px 0 22px">Use the password you set in your Google Sheet.</p><label>Password<input id="pw" type="password" autocomplete="current-password" required></label><p class="neg" id="pw_err" role="alert" style="margin-top:10px"></p><button class="btn big3" style="margin-top:14px">Sign in</button></form>`}
document.addEventListener('submit',async e=>{if(e.target.id!=='signin')return;e.preventDefault();const b=e.target.querySelector('button'),er=$('#pw_err');b.disabled=true;b.textContent='Signing in';er.textContent='';let j;try{j=await api('login',{password:$('#pw').value})}catch{}
  if(j?.ok){setTok(j.token);ui.load='';draw();return pull(true)}
  b.disabled=false;b.textContent='Sign in';er.textContent={wrong:'That password is not right.',wait:'Too many tries. Please wait 15 minutes.',nopass:'No password yet. In the Google Sheet, choose Rental app, then Set password.'}[j?.error]||'Could not connect. Please try again.'});
// the renter's page: only which cars exist and when they are busy
async function avail(){let j;try{j=await api('avail',{hid:ui.req?.hid})}catch{}if(!j?.ok)return false;db.brand={...db.brand,...j.brand};db.cars=j.cars;db.bookings=j.busy.map((b,i)=>({id:'x'+i,...b,addons:[],pays:[]}));ready=true;return true}
async function openBooking(){ui.load='';if(await avail())draw();else{ui.load='Booking is not available right now. Please try again.';draw()}}
const fileData=f=>new Promise((ok,no)=>{const raw=()=>{if(f.size>4e6||!/^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/.test(f.type))return no();const x=new FileReader();x.onload=()=>ok(x.result);x.onerror=no;x.readAsDataURL(f)};if(f.type==='application/pdf')return raw();
  const im=new Image();im.onerror=raw;im.onload=()=>{const k=Math.min(1,1600/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(im.src);ok(c.toDataURL('image/jpeg',.82))};im.src=URL.createObjectURL(f)});
const sampleFile=t=>{const c=document.createElement('canvas');c.width=640;c.height=400;const g=c.getContext('2d');g.fillStyle='#f5f5f7';g.fillRect(0,0,640,400);g.fillStyle='#1d1d1f';g.font='600 34px sans-serif';g.textAlign='center';g.fillText('SAMPLE',320,180);g.font='26px sans-serif';g.fillText(t,320,230);return c.toDataURL('image/jpeg',.8)};
const working=(b,t)=>{if(b){b.disabled=true;b.textContent=t}};
async function holdCar(){const r=ui.req,b=$('[data-act=todocs]');working(b,'Checking the car');let j;try{j=await api('hold',{car:r.car,start:r.start,t:r.t,hrs:r.hrs,hid:r.hid})}catch{}
  if(j?.ok){r.hid=j.id;r.step=4;draw();return scrollTo(0,0)}
  if(j?.error==='taken')return taken('That car was just taken. Please choose another');
  if(j?.error==='time'){r.step=1;draw();return toast('That start time has passed. Please choose a later one')}
  b.disabled=false;b.textContent='Continue';$('#r_err').textContent='Could not check the car. Please try again.'}
async function taken(m){await avail();ui.req.step=2;draw();scrollTo(0,0);toast(m)}
async function sendLive(){const r=ui.req,c=car(r.car),q=span2(r.start,r.t,r.hrs),b=$('[data-act=sendreq]'),docs={};reqDocs(r,c).forEach(x=>docs[x]=r.files?.['d:'+x]);working(b,'Sending');let j;
  try{j=await api('request',{car:r.car,start:r.start,t:r.t,hrs:r.hrs,drv:r.drv,col:r.col?1:0,how:r.how,addr:r.addr,dest:r.dest,far:r.far?1:0,renter:r.name,phone:r.phone,docs,receipt:r.files?.rec,hid:r.hid})}catch{}
  if(j?.ok){db.bookings.push({id:j.id,no:j.no,car:r.car,...q,addons:[],pays:[]});ui.sent=j.id;ui.req=defReq();draw();return scrollTo(0,0)}
  if(j?.error==='taken')return taken('That car was just taken. If you already paid, please message us');
  b.disabled=false;b.textContent='Send request';toast({files:'One of the files could not be read. Please add it again',details:'Please check your name, mobile and address',time:'That start time has passed. Please choose a later one'}[j?.error]||'Not sent. Check your internet, then try again')}
if(LIVE){addEventListener('beforeunload',e=>{if(!ONLY&&ready&&diffs().ops.length)e.preventDefault()});
  if(!ONLY){setInterval(()=>{if(!document.hidden)pull()},6e4);document.addEventListener('visibilitychange',()=>{if(!document.hidden)pull()})}}
const save=()=>{if(LIVE)return queue();touched=true;try{localStorage.setItem(KEY,JSON.stringify(db))}catch{}};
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
  const c=car(carId)||db.cars[0],nh=nextHalf(),sd=start||nh.d,f=keep||{f_car:c.id,f_start:sd,f_t:sd===nh.d?nh.t:'08:00',f_hrs:24,f_name:'',f_phone:'',f_drv:0,f_rate:c.rate,f_half:halfOf(c),f_gas:'',f_dep:depAmt(),f_paid:''};
  if(!keep)ui.fhow='office';
  sheet('New booking',`<div class="f"><label class="w">Car<select id="f_car">${carOpts(f.f_car)}</select></label><label>Pickup date<input type="date" id="f_start" value="${f.f_start}"></label><label>Start time<select id="f_t">${timeOpts(f.f_t)}</select></label><label class="w">How long<select id="f_hrs">${hourOpts(f.f_hrs)}</select></label></div><div class="auto"><span>Return by</span><b id="f_back"></b></div><div id="f_chk"></div>
  <div class="f"><label>Renter's name<input id="f_name" autocomplete="off" value="${esc(f.f_name)}"></label><label>Mobile<input id="f_phone" inputmode="tel" autocomplete="off" placeholder="0900 000 0000" value="${esc(f.f_phone)}"></label><label class="w">Going to<input id="f_dest" autocomplete="off" placeholder="City or place" value="${esc(f.f_dest||'')}"></label><label class="w">Driver<select id="f_drv">${[0,1,2].map(n=>`<option value="${n}" ${+f.f_drv===n?'selected':''} ${!n&&c.driverOnly?'disabled':''}>${n?`With driver, ${waysTxt(n)}, ${peso(wayFee(n))}`:'Self-drive'}</option>`).join('')}</select></label>
  <label>Rate, 24 hours<input id="f_rate" inputmode="numeric" value="${esc(f.f_rate)}"></label><label>Rate, 12 hours<input id="f_half" inputmode="numeric" value="${esc(f.f_half)}"></label><label>Gas you pay<input id="f_gas" inputmode="numeric" placeholder="0" value="${esc(f.f_gas)}"></label><label>Security deposit<input id="f_dep" inputmode="numeric" value="${esc(f.f_dep)}"></label><label class="w">Downpayment received<input id="f_paid" inputmode="numeric" placeholder="0" value="${esc(f.f_paid)}"></label></div>
  <div class="two3" style="margin:16px 0 0;max-width:none" role="group" aria-label="Pickup or delivery"><button data-fhow="office" aria-pressed="${ui.fhow==='office'}">Office pickup</button><button data-fhow="delivery" aria-pressed="${ui.fhow==='delivery'}">Delivery</button></div><div class="f" id="f_dl" style="margin-top:14px" ${ui.fhow==='delivery'?'':'hidden'}><label class="w">Deliver to<input id="f_addr" autocomplete="off" value="${esc(f.f_addr||'')}"></label><label class="w">Trips<select id="f_col"><option value="1">Delivery, ${peso(wayFee(1))}</option><option value="2" ${f.f_col==='2'?'selected':''}>Delivery and collection, ${peso(wayFee(2))}</option></select></label></div>
  <label class="sw" for="f_docs" style="margin-top:12px"><span>Documents received<small id="f_dn" style="display:block"></small></span><input type="checkbox" id="f_docs" ${f.f_docs?'checked':''}></label>
  <div class="note sum" id="f_sum"></div><button class="btn" style="width:100%" id="f_ok" data-act="savebk">Save booking</button><p class="m neg" id="f_err" role="alert" style="margin-top:8px"></p>`);
  ui.form='book';if(!keep)onCar();checkForm();
}
const formSpan=()=>span2(val('f_start'),val('f_t'),+val('f_hrs')), formCar=()=>cost(num('f_rate'),num('f_half'),+val('f_hrs')), formFetch=()=>ui.fhow==='delivery'&&!+val('f_drv'), formTrips=()=>+val('f_drv')||(formFetch()?+val('f_col'):0), formRent=()=>formCar()+wayFee(formTrips());
function checkForm(){
  {const c=car(val('f_car')),h=$('#f_hrs'),d=$('#f_drv');[...h.options].forEach(o=>o.disabled=!!c.only&&+o.value!==c.only);if(c.only)h.value=c.only;d.options[0].disabled=!!c.driverOnly;d.options[2].disabled=!!c.driverOnly;if(c.driverOnly)d.value='1';d.options[1].text='With driver, '+(c.driverOnly?'':'one way, ')+peso(wayFee(1));$('#f_rate').parentElement.hidden=!!c.only;$('#f_half').parentElement.firstChild.data=`Rate, ${c.only||12} hours`}
  const c=car(val('f_car')),ok=!!val('f_start'),k0=ok?formSpan():null,s=ok?S(k0):0,e=ok?E(k0):0;let h='';$('#f_back').textContent=ok?`${wday(k0.end)}, ${clock(k0.et)}`:'';
  const x=ok?clash(c.id,s,e):[];
  if(!ok)h='<div class="note b"><b>Choose the pickup date.</b></div>';
  else if(x.length){const free=db.cars.filter(k=>k.id!==c.id&&!clash(k.id,s,e).length).sort((a,b)=>Math.abs(a.rate-c.rate)-Math.abs(b.rate-c.rate)).slice(0,3);
    h=`<div class="note b" role="alert"><b class="neg">${esc(c.name)} is ${x.every(b=>b.pending)?'on hold':'already booked'}</b><br>${x.map(b=>`${esc(b.renter)}, ${rng(b)}${status(b)==='Late'?' (not back yet)':b.pending?' (on hold, downpayment sent)':''}`).join('<br>')}<br>${free.length?'<span style="display:block;margin-top:10px">Free at that time:</span>'+free.map(k=>`<button class="chip" data-pick="${k.id}">${esc(k.name)}, ${peso(k.rate)}</button>`).join(''):'No other car is free at that time.'}</div>`}
  else h=`<div class="note a"><b>${esc(c.name)} is free</b> for that time.</div>`;
  $('#f_chk').innerHTML=h;
  $('#f_col').parentElement.hidden=!!+val('f_drv');const hrs=+val('f_hrs'),n=formTrips(),t=formRent(),p=num('f_paid'),dn=downOf(t),docs=$('#f_docs').checked,w=[!docs&&'documents',p<dn&&'the downpayment'].filter(Boolean);
  $('#f_dn').textContent=docsFor(+val('f_drv')).join(', ');
  $('#f_sum').innerHTML=`<div><span>Rental, ${hrs} hours</span><span>${peso(formCar())}</span></div>${n?`<div><span>${feeName(n,formFetch(),car(val('f_car')).driverOnly)}</span><span>${peso(wayFee(n))}</span></div>`:''}<div><span>Downpayment, ${peso(dn)} needed</span><span>${peso(-p)}</span></div><div class="tt"><span>Balance</span><span>${peso(t-p)}</span></div>${w.length&&ok&&!x.length?`<p class="m" style="margin-top:8px">Still needs ${w.join(' and ')}, ${p>=dn&&dn?'so the car will be on hold until then.':'so this will be saved as waiting. The car stays open to others.'}</p>`:''}`;
  $('#f_ok').disabled=!ok||x.length>0;$('#f_ok').textContent=!w.length?'Book on the calendar':p>=dn&&dn?'Hold the car':'Save as waiting';
}
function saveBooking(){
  const er=!val('f_name')?"Enter the renter's name.":!formCar()?'Enter the rate.':ui.fhow==='delivery'&&!val('f_addr')?'Enter where to deliver the car.':num('f_paid')>formRent()?'The downpayment is more than the total.':'';
  if(er){$('#f_err').textContent=er;return}
  const n=Math.max(100,...db.bookings.map(b=>+b.no.slice(3)))+1,drv=+val('f_drv');
  const b={id:'b'+uid(),no:'CR-'+n,car:val('f_car'),renter:val('f_name'),phone:val('f_phone'),...formSpan(),rate:car(val('f_car')).only?num('f_half'):num('f_rate'),half:num('f_half'),ways:formTrips(),fetch:formFetch(),flat:!!car(val('f_car')).driverOnly,driver:wayFee(formTrips()),gas:num('f_gas'),how:ui.fhow,addr:ui.fhow==='delivery'?val('f_addr'):'',dest:val('f_dest'),docs:docsFor(drv).map(n=>({n,ok:$('#f_docs').checked?1:0})),down:downOf(formRent()),addons:[],pays:num('f_paid')?[{amt:num('f_paid'),date:today(),how:'Cash'}]:[],dep:{amt:num('f_dep'),state:'none',less:0},released:false,returned:false,cancelled:false,paidOut:false};
  if(clash(b.car,S(b),E(b)).length)return checkForm();
  b.pending=need(b).length>0;change(b.pending?`${holds(b)?'On hold. ':'Saved. '}Waiting for ${need(b).join(' and ')}`:`${car(b.car).name} booked for ${b.renter}`,()=>db.bookings.push(b));
}
const relTxt=(b,t)=>{const e=plus(b.start>today()?today():b.start,t,b.hrs);return`${wday(e.d)}, ${clock(e.t)}`};
const extOpts=b=>car(b.car).only?[]:HRS.filter(h=>h>b.hrs).map(h=>h-b.hrs);
const extTxt=(b,h)=>{const e=plus(b.start,b.t,b.hrs+h);return`New return: ${wday(e.d)}, ${clock(e.t)}. Adds ${peso(cost(b.rate,b.half,b.hrs+h)-carRent(b))}.`};
const retTxt=(b,d,t)=>{const l=late(b,at(d,t)),c=+db.brand.lateMax,full=l.h>=24||c&&l.h>=c;return!l.over?'<span class="ok3">On time. No late fee.</span>':`<b class="neg">${l.h?durTxt(l.h)+' late':'Less than 30 minutes late'}</b><br><small>${!l.h?'Not yet 30 minutes, so no fee.':!full?`${pl(l.h*2,'half hour')} x ${peso(db.brand.late/2)}`:l.h<24?`${pl(c,'hour')} or more, so the full ${car(b.car).only||24}-hour rate`:`${pl(Math.floor(l.h/24)+(c&&l.h%24>=c?1:0),'full 24-hour rate')}${l.h%24&&!(c&&l.h%24>=c)?` + ${pl(l.h%24*2,'half hour')} x ${peso(db.brand.late/2)}`:''}`}</small><div class="f" style="margin-top:8px"><label class="w">Late fee<input id="rt_f" inputmode="numeric" value="${l.fee}"></label></div>`};
function bookSheet(id){
  const b=bk(id),c=car(b.car),s=status(b),l=bal(b),live=!b.cancelled&&!b.returned&&!b.pending,ask=b.pending&&!b.cancelled;ui.form=null;
  sheet(b.no,`<div class="row">${`<div style="width:120px;flex:none">${pic(c)}</div>`}<div><h3 style="font-size:19px">${esc(b.renter)}</h3><small>${esc(b.phone)}</small><br>${pill(b)}</div></div>
  <div class="sum" style="margin:18px 0"><div><span>Start</span><span>${wday(b.start)}, ${clock(b.t)}</span></div><div><span>Return by</span><span class="${s==='Late'?'neg':''}">${wday(b.end)}, ${clock(b.et)}</span></div>${b.back?`<div><span>Came back</span><span>${wday(b.back.d)}, ${clock(b.back.t)}</span></div>`:''}<div style="margin-top:10px"><span>${esc(c.name)}, ${hrsTxt(b.hrs)}${inRate(b)?', with driver':''}</span><span>${peso(carRent(b))}</span></div>${b.ways?`<div><span>${feeName(b.ways,b.fetch,b.flat)}</span><span>${peso(b.driver)}</span></div>`:''}${b.addons.map(a=>`<div><span>${esc(a.label)}</span><span>${peso(a.amt)}</span></div>`).join('')}${b.pays.map(p=>`<div><span>Paid ${nice(p.date)}, ${esc(p.how)}</span><span>${peso(-p.amt)}</span></div>`).join('')}${b.cx?`${b.cx.kept?`<div class="tt"><span>Downpayment kept</span><span>${peso(b.cx.kept)}</span></div>`:''}<div class="${b.cx.kept?'':'tt'}"><span>${b.cx.sent?'Refunded '+nice(b.cx.sent):'To refund'}</span><b>${peso(b.cx.refund)}</b></div>`:`<div class="tt"><span>${l<0?'To refund':'Balance'}</span><span class="${l>0&&b.released?'neg':''}">${peso(Math.abs(l))}</span></div>`}</div>${b.cx?`<div class="note"><b>Cancelled by ${b.cx.by==='us'?esc(db.brand.name):'the renter'}</b>, ${nice(b.cx.date)}${b.cx.why?`<br>${esc(b.cx.why)}`:''}<br><small>${b.cx.kept?'The kept downpayment counts in your profit.':'Not counted in your sales or profit.'}</small></div><div class="acts" style="margin-bottom:16px">${b.cx.refund&&!b.cx.sent?`<button class="btn" data-refd="${id}">Mark refund as sent</button>`:''}<button class="btn q" data-cxmsg="${id}">Copy message</button></div>`:''}
  <div class="row" style="align-items:start;margin-bottom:8px"><span style="flex:none">${b.how==='delivery'?'Deliver to':'Pickup'}</span><b class="sp r" style="font-weight:500">${b.how==='delivery'?esc(b.addr):'At the office'}</b></div>${b.dest?`<div class="row" style="align-items:start;margin-bottom:8px"><span style="flex:none">Going to</span><b class="sp r" style="font-weight:500">${esc(b.dest)}${b.far?'<br><span class="neg">Outside the area</span>':''}</b></div>`:''}<div class="row"><span>Security deposit</span><b class="sp">${b.dep.amt?peso(b.dep.amt)+(b.dep.state==='held'?', held':b.dep.state==='settled'?(b.dep.less?`, ${peso(b.dep.less)} deducted`:', returned'):', due at handover'):'None'}</b></div>
  ${ask?`${holds(b)?'<div class="note a"><b>This car is on hold.</b> The downpayment was sent, so no one else can book it for this time.</div>':''}${/^https:\/\/drive\.google\.com\//.test(b.files||'')?`<a class="btn q" style="margin-top:16px;width:100%;text-decoration:none" href="${esc(b.files)}" target="_blank" rel="noopener">Open IDs and receipt</a>`:''}<h3 style="margin-top:22px">${need(b).length?'Still needed to confirm':'Check before you confirm'}</h3><div style="margin-top:6px">${(b.docs||[]).map((d,i)=>`<button class="up ${d.ok?'ok':''}" data-doc="${id}|${i}"><i class="tick" style="font-style:normal">✓</i><span>${esc(d.n)}</span><b>${d.ok?'Received':'Mark received'}</b></button>`).join('')}${b.down?`<button class="up ${need(b).includes('downpayment')?'':'ok'}" data-dp="${id}" ${need(b).includes('downpayment')?'':'disabled'}><i class="tick" style="font-style:normal">✓</i><span>Downpayment, ${peso(b.down)}<small>${b.claim?b.claim.own?'':'GCash receipt attached':paid(b)>=b.down?'Paid':paid(b)?peso(paid(b))+' paid so far':''}</small></span><b>${need(b).includes('downpayment')?'Mark received':'Received'}</b></button>`:''}</div>
  ${b.far?`<div class="note a" style="margin-top:16px"><b>This trip is outside ${esc(c.area||'the usual area')}.</b> Set your rate, send it to the renter, then confirm once they agree.<div class="f" style="margin-top:10px"><label class="w">Your rate for this trip, ${hrsTxt(b.hrs)}<input id="q_far" inputmode="numeric" value="${b.quote||carRent(b)}"></label></div><button class="btn q" style="margin-top:12px" data-quote="${id}">Copy rate for the renter</button></div>`:''}
  ${b.how==='delivery'&&!deliv(b)&&!b.ways?`<div class="f" style="margin-top:16px"><label class="w">Delivery fee to ${esc(b.addr)}<input id="q_fee" inputmode="numeric" placeholder="0"></label></div>`:''}
  <div class="acts"><button class="btn" data-accept="${id}" ${need(b).length?'disabled':''}>Confirm booking</button>${need(b).length?`<button class="btn q" data-nudge="${id}">Copy follow-up</button>`:''}<button class="btn r" data-decline="${id}">Decline</button></div>${clash(b.car,S(b),E(b),id).length?`<p class="neg" style="margin-top:12px">${esc(clash(b.car,S(b),E(b),id)[0].renter)} already has this car at that time.</p>`:''}`:''}
  ${live&&!b.released?`<div class="note"><b>Release the car</b><div class="f" style="margin-top:8px"><label class="w">Countdown starts at<select id="rl_t" data-id="${id}">${timeOpts(b.t)}</select></label></div><p class="m">Return by <b id="rl_b" style="color:var(--ink)">${relTxt(b,b.t)}</b></p></div><div class="acts"><button class="btn" data-rel="${id}">Release car</button><button class="btn r" data-cancel="${id}">Cancel booking</button></div>`:''}
  ${live&&b.released?`<div class="note ${s==='Late'?'b':''}"><b>Return the car</b><div class="f" style="margin-top:8px"><label>Date back<input type="date" id="rt_d" data-id="${id}" value="${today()}"></label><label>Time back<input type="time" id="rt_t" data-id="${id}" value="${hm(new Date())}"></label></div><div id="rt_x" style="margin-top:10px">${retTxt(b,today(),hm(new Date()))}</div><button class="btn" data-ret="${id}" style="margin-top:14px">Car is back</button></div>`:''}
  ${l>0&&!ask?`<div class="note"><b>Collect payment</b><div class="f" style="margin-top:8px"><label>Amount<input id="p_amt" inputmode="numeric" value="${l}"></label><label>Paid by<select id="p_how"><option>GCash</option><option>Cash</option><option>Bank transfer</option><option>Maya</option></select></label></div><button class="btn" data-pay="${id}">Record payment</button> <button class="btn t" data-remind="${id}">Copy reminder</button></div>`:''}
  ${b.returned&&b.dep.state==='held'?`<div class="note a"><b>Settle the security deposit</b><div class="f" style="margin-top:8px"><label>Deduct<input id="d_less" inputmode="numeric" placeholder="0"></label><label>Reason<input id="d_why" placeholder="Scratch, gas, late"></label></div><button class="btn" data-settle="${id}">Settle deposit</button></div>`:''}
  ${live&&extOpts(b).length?`<details><summary>Extend the rental</summary><div><div class="f"><label class="w">Add<select id="x_h" data-id="${id}">${extOpts(b).map(h=>`<option value="${h}">${hrsTxt(h)}</option>`).join('')}</select></label></div><p class="m" id="x_b">${extTxt(b,extOpts(b)[0]||24)}</p><p class="neg" id="x_err" role="alert"></p><button class="btn q" data-ext="${id}">Extend</button></div></details>`:''}
  ${!b.cancelled&&!ask?`<details><summary>Add a charge</summary><div><div class="f"><label>What for<input id="a_lab" placeholder="Late return, car wash"></label><label>Amount<input id="a_amt" inputmode="numeric" placeholder="0"></label></div><button class="btn q" data-addon="${id}">Add charge</button></div></details>`:''}`);
}
function cancelSheet(id,by=''){
  const b=bk(id),c=car(b.car),m=by?cxMoney(b,by):null;ui.form=null;
  sheet('Cancel booking',`<p>${esc(b.renter)}, ${esc(c.name)}<br><small>${rng(b)}</small></p><h3 style="margin:20px 0 10px">Who is cancelling?</h3><div class="two3" style="margin:0;max-width:none" role="group" aria-label="Who is cancelling"><button data-cxby="renter" data-id="${id}" aria-pressed="${by==='renter'}">The renter</button><button data-cxby="us" data-id="${id}" aria-pressed="${by==='us'}">${esc(db.brand.name.split(' ')[0])}</button></div>
  ${by?`<div class="f" style="margin-top:18px"><label class="w">Reason<select id="cx_why"><option value="">Choose a reason</option>${WHY[by].map(w=>`<option>${w}</option>`).join('')}<option value="other">Other</option></select></label><label class="w" id="cx_ol" hidden>Write the reason<input id="cx_o" autocomplete="off"></label></div>
  <div class="note sum"><div><span>Paid so far</span><span>${peso(got(b))}</span></div><div><span>Downpayment you keep</span><span>${peso(m.kept)}</span></div><div class="tt"><span>To refund</span><span>${peso(m.refund)}</span></div><p class="m" style="margin-top:8px">${!got(b)?'Nothing was paid, so there is nothing to return.':by==='renter'?'The downpayment is non-refundable. It counts in your profit.':'Full refund. This booking will not count in your sales or profit.'}</p></div>
  <p class="neg" id="cx_err" role="alert"></p><button class="btn" style="width:100%" data-docx="${id}|${by}">Cancel booking</button>`:'<p class="m" style="margin-top:14px">This decides if the downpayment is kept or returned.</p>'}`);
}
function cxText(b){
  const x=b.cx,c=car(b.car),n=db.brand.name,how=b.pays[0]?.how||'GCash',L=[x.by==='renter'?`Hi ${b.renter}, this is ${n}. As you requested, your booking has been cancelled.`:`Hi ${b.renter}, this is ${n}. I'm sorry, but I have to cancel your booking.`,'',`${c.name}, ${hrsTxt(b.hrs)}`,`Start: ${wday(b.start)}, ${clock(b.t)}`];
  if(x.why)L.push('Reason: '+x.why);L.push('');
  const g=x.kept+x.refund,by=how==='Cash'?'in cash':'by '+how;
  if(!g)L.push('No payment was received, so there is nothing to refund.');
  else if(x.by==='us')L.push(x.sent?`Your payment of ${peso(g)} has been refunded in full ${by}.`:`Your payment of ${peso(g)} will be refunded in full ${by}.`);
  else L.push(`The downpayment of ${peso(x.kept)} is non-refundable, as stated in the booking terms.`+(x.refund?` The other ${peso(x.refund)} you paid ${x.sent?'has been':'will be'} returned ${by}.`:''));
  L.push('',x.by==='us'?"I'm sorry for the trouble this causes. If you still need a car, please message me and I'll help you find another one.":'Thank you for letting me know. I hope to serve you on your next trip.');
  return L.join('\n');
}
function carSheet(id){
  const c=car(id),{a,to}=span(),x=calc(c,a,to),o=x.o,cat={};if(x.driver)cat['Driver pay']=x.driver;if(x.gas)cat.Gas=x.gas;x.trip.forEach(e=>cat[e.cat]=(cat[e.cat]||0)+e.amt);
  sheet(`${c.name} ${c.year}`,`<div style="max-width:320px;margin:auto">${pic(c)}</div><div class="acts" style="justify-content:center;margin:8px 0"><label class="btn t" style="cursor:pointer;font-size:16px;font-weight:500">${c.photo?'Change photo':'Add a photo'}<input type="file" accept="image/*" data-photo="${id}" class="hid" aria-label="Add a photo"></label>${c.photo?`<button class="btn t" data-nophoto="${id}">Remove photo</button>`:''}</div><p class="m" style="text-align:center">${c.tone?esc(c.tone)+', ':''}${esc(c.plate)}${o?', owned by '+esc(o.name):''}</p><div class="sum" style="margin:18px 0"><div><span class="m">${label()}, ${pl(x.days,'day')} rented</span></div><div><span>Rental</span><span>${peso(x.rent-x.held)}</span></div>${x.held?`<div><span>Kept downpayments</span><span>${peso(x.held)}</span></div>`:''}${Object.entries(cat).map(([k,v])=>`<div><span>${esc(k)}</span><span>${peso(-v)}</span></div>`).join('')}${o?`<div><span>${esc(o.name)}'s ${o.share}%</span><span>${peso(-x.ownerCut)}</span></div>`:''}<div class="tt"><span>Profit</span><span class="${x.profit<0?'neg':''}">${peso(x.profit)}</span></div></div>${x.charged?`<p class="m">${peso(x.charged)} of car costs is charged to the partner's statement.</p>`:''}
  <h3 style="margin-top:18px">Papers and maintenance</h3><div class="f" style="margin-top:8px">${Object.entries(c.papers).map(([k,d])=>`<label>${k} due<input type="date" data-paper="${id}|${k}" id="pp_${k.replace(/\W/g,'')}" value="${d}">${d&&d<today()?'<span class="neg">Overdue</span>':''}</label>`).join('')}${c.tbc?'<p class="w neg" style="margin:0">Sample rates. Type the real ones below.</p>':''}${c.only?'':`<label>Rate, 24 hours<input id="c_rate" inputmode="numeric" value="${c.rate}" data-rate="${id}"></label>`}<label class="${c.only?'w':''}">Rate, ${c.only||12} hours${c.only?' only, without the driver':''}<input id="c_half" inputmode="numeric" value="${halfOf(c)}" data-half="${id}"></label><label class="w">Rate covers trips within<input id="c_area" value="${esc(c.area||'')}" placeholder="Any place" data-area="${id}"></label>${db.brand.owners?`<label class="w">Partner<select id="c_own" data-own="${id}"><option value="">My own car</option>${db.owners.map(k=>`<option value="${k.id}" ${k.id===c.owner?'selected':''}>${esc(k.name)}</option>`).join('')}</select></label>`:''}</div>
  <div class="acts"><button class="btn" data-new="${id}|${today()}">Book this car</button><button class="btn q" data-expfor="${id}">Add expense</button></div>`);
}
const carForm=()=>sheet('Add a car',`<div class="f"><label>Model<input id="n_name" placeholder="Vios"></label><label>Year<input id="n_year" inputmode="numeric" placeholder="2022"></label><label>Type<select id="n_type"><option value="sedan">Sedan</option><option value="hatch">Hatchback</option><option value="mpv">MPV</option><option value="suv">SUV</option><option value="van">Van</option></select></label><label>Color<select id="n_col"><option value="#e9eaec">White</option><option value="#c8ccd2">Silver</option><option value="#2b2d31">Black</option><option value="#b3261e">Red</option><option value="#2f4a6d">Blue</option></select></label><label>Plate<input id="n_plate" autocomplete="off"></label><label>Rate, 24 hours<input id="n_rate" inputmode="numeric" placeholder="2000"></label><label class="w">Rate, 12 hours<input id="n_half" inputmode="numeric" placeholder="Half of the 24-hour rate"></label>${db.brand.owners?`<label class="w">Partner<select id="n_own"><option value="">My own car</option>${db.owners.map(o=>`<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select></label>`:''}</div><p class="neg" id="n_err" role="alert"></p><button class="btn" style="width:100%;margin-top:16px" data-act="savecar">Save car</button>`);
const expForm=id=>sheet('Add expense',`<div class="f"><label class="w">Car<select id="e_car">${carOpts(id)}</select></label><label>Type<select id="e_cat">${CATS.map(c=>`<option>${c}</option>`).join('')}</select></label><label>Amount<input id="e_amt" inputmode="numeric" placeholder="0"></label><label>Date<input type="date" id="e_date" value="${today()}"></label><label>Note<input id="e_note" placeholder="Optional"></label></div><p class="neg" id="e_err" role="alert"></p><button class="btn" style="width:100%;margin-top:16px" data-act="saveexp">Save expense</button>`);
const ownForm=()=>sheet('Add a partner',`<div class="f"><label class="w">Name<input id="o_name" autocomplete="off"></label><label>Where they are<input id="o_where" placeholder="Dubai"></label><label>Their share, %<input id="o_share" inputmode="numeric" value="70"></label></div><p class="neg" id="o_err" role="alert"></p><button class="btn" style="width:100%;margin-top:16px" data-act="saveown">Save partner</button>`);
function statement(id){
  const o=own(id),d=ownerDue(o),L=[`${db.brand.name}`,`Partner statement for ${o.name}`,`As of ${nice(today())}, ${dt(today()).getFullYear()}`,''];
  d.ready.forEach(b=>L.push(b.cancelled?`${car(b.car).name}, ${nice(b.start)}, cancelled by the renter, downpayment kept: ${peso(kept(b))}`:`${car(b.car).name}, ${nice(b.start)} to ${nice(b.end)}: ${peso(base(b))}${direct(b)?` less driver and gas ${peso(direct(b))}`:''}`));
  if(d.trip)L.push(`Gas and tolls: ${peso(-d.trip)}`);L.push('',`Net rental: ${peso(d.net)}`,`Your ${o.share}% share: ${peso(d.cut)}`);if(d.rest.length){L.push('','Car costs paid for you:');d.rest.forEach(e=>L.push(`${car(e.car).name}, ${e.cat}, ${nice(e.date)}: ${peso(e.amt)}`))}
  L.push('',`Total to you: ${peso(d.due)}`);
  textSheet('Partner statement',L.join('\n'));
}
function textSheet(t,s,btn='Copy for Messenger or Viber'){sheet(t,`<textarea id="txt" readonly aria-label="${esc(t)}">${esc(s)}</textarea><button class="btn" style="width:100%;margin-top:14px" data-act="copy">${btn}</button>`)}

/* ---------- actions ---------- */
const keepReq=()=>{for(const k of['name','phone','addr','dest'])if($('#r_'+k))ui.req[k]=val('r_'+k)};
const ACT={
 reload(){ui.load='';draw();ONLY?openBooking():pull(true)},
 signout(){api('logout').catch(()=>{});signedOut()},
 recar(){keepReq();ui.req.step=2;draw();scrollTo(0,0)},
 redetail(){ui.req.step=3;draw();scrollTo(0,0)},
 samples(){const r=ui.req;r.files={};reqDocs(r,car(r.car)).forEach(x=>{r.docs[x]='Sample file';r.files['d:'+x]=LIVE?sampleFile(x):''});r.rec='Sample receipt';r.files.rec=LIVE?sampleFile('GCash receipt'):'';const y=scrollY;draw();scrollTo(0,y)},
 todocs(){keepReq();const r=ui.req,e=r.how==='delivery'&&!r.addr?'Enter the delivery address.':!r.dest?'Enter where you are going.':!r.name||r.phone.replace(/\D/g,'').length<7?'Enter your name and mobile number.':'';if(e){$('#r_err').textContent=e;return}if(LIVE)return holdCar();r.step=4;draw();scrollTo(0,0)},
 async tocars(){if(LIVE){working($('[data-act=tocars]'),'Checking which cars are free');await avail()}ui.req.step=2;draw();scrollTo(0,0)},
 redate(){ui.req.step=1;draw();scrollTo(0,0)},
 note:saveNote,
 allact(){ui.allact=!ui.allact;draw()},
 sheet(){const{a,to}=span();textSheet('For your spreadsheet',sheetText(a,to),'Copy, then paste into your spreadsheet')},
 back(){go(ui.view==='ownerview'?'partners':'bookings')},
 seereq(){ui.filter='On hold';ui.q='';go('bookings')},
 again(){ui.sent='';ui.req=defReq();if(LIVE)avail().then(()=>draw());draw();scrollTo(0,0)},
 sendreq(){if(LIVE)return sendLive();const r=ui.req,c=car(r.car),q=span2(r.start,r.t,r.hrs),t=reqTotal(r,c),d=downOf(t),ways=tripsOf(r,c),fetch=fetchOf(r,c);if(S(q)<Date.now()){r.step=1;draw();return toast('That start time has passed. Please choose a later one')}if(!free(S(q),E(q)).includes(c)){r.step=2;draw();return toast('That car was just reserved. Please choose another')}
  const no=Math.max(100,...db.bookings.map(b=>+b.no.slice(3)))+1,b={id:'b'+uid(),no:'CR-'+no,car:c.id,renter:r.name,phone:r.phone,how:r.how,addr:r.how==='delivery'?r.addr:'',dest:r.dest,far:!!(r.far&&c.area),docs:reqDocs(r,c).map(n=>({n,ok:1})),down:d,claim:d?{amt:d,how:'GCash'}:null,...q,rate:c.rate,half:halfOf(c),ways,fetch,flat:!!c.driverOnly,driver:wayFee(ways),gas:0,addons:[],pays:[],dep:{amt:depAmt(),state:'none',less:0},released:false,returned:false,cancelled:false,paidOut:false,pending:true};
  db.bookings.push(b);save();ui.sent=b.id;ui.req=defReq();close();draw();scrollTo(0,0)},
 all(){ui.all=!ui.all;draw()},
 new:()=>db.cars.length?bookForm():carForm(),close,carform:carForm,exp:()=>expForm(),owner:ownForm,savebk:saveBooking,
 undo(){if(!undo)return;db=JSON.parse(undo);undo=null;save();close();draw();toast('Undone')},
 savecar(){if(!val('n_name')||!num('n_rate')){$('#n_err').textContent='Enter the model and the 24-hour rate.';return}const c={id:'c'+uid(),name:val('n_name'),year:val('n_year'),type:val('n_type'),color:val('n_col'),tone:$('#n_col').selectedOptions[0].text,plate:val('n_plate')||'No plate yet',rate:num('n_rate'),half:num('n_half'),owner:val('n_own'),papers:{Registration:'',Insurance:'','Next service':''}};change(c.name+' added',()=>db.cars.push(c))},
 saveexp(){if(!num('e_amt')||!val('e_date')){$('#e_err').textContent='Enter the amount and the date.';return}const e={id:uid(),car:val('e_car'),date:val('e_date'),cat:val('e_cat'),amt:num('e_amt'),note:val('e_note'),paidOut:false};change(`${e.cat} ${peso(e.amt)} added to ${car(e.car).name}`,()=>db.expenses.push(e))},
 saveown(){const s=num('o_share');if(!val('o_name')||s<1||s>100){$('#o_err').textContent='Enter a name and a share from 1 to 100.';return}const o={id:'o'+uid(),name:val('o_name'),where:val('o_where'),share:s};change(o.name+' added',()=>db.owners.push(o))},
 blank(){change('Cleared for a new client',()=>{db={brand:{...RULES,name:'New Car Rental',place:'',color:'#0a5cff',owners:db.brand.owners},owners:[],cars:[],bookings:[],expenses:[],notes:[],payouts:[]}})},
 reset(){change('Sample data is back',()=>{db=seed()})},
 copy(){const t=$('#txt');navigator.clipboard?.writeText(t.value).then(()=>toast('Copied'),()=>{t.focus();t.select();toast('Press and hold to copy')})}
};
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;const d=b.dataset;
  if(d.act)ACT[d.act]();
  else if(d.go==='book'&&LIVE)open(LIVE.book,'_blank','noopener');
  else if(d.go)go(d.go);
  else if(d.oview)go('ownerview',d.oview);
  else if(d.req){ui.req.car=d.req;ui.req.docs={};ui.req.step=3;draw();scrollTo(0,0)}
  else if(d.van){ui.req.drv=1;ui.req.hrs=+d.van;draw();scrollTo(0,0)}
  else if(d.far){keepReq();ui.req.far=+d.far;const y=scrollY;draw();scrollTo(0,y)}
  else if(d.col){keepReq();ui.req.col=+d.col;const y=scrollY;draw();scrollTo(0,y)}
  else if(d.how){keepReq();ui.req.how=d.how;const y=scrollY;draw();scrollTo(0,y)}
  else if(d.fhow){ui.fhow=d.fhow;document.querySelectorAll('[data-fhow]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.fhow===d.fhow));$('#f_dl').hidden=d.fhow!=='delivery';checkForm()}
  else if(d.doc){const[i,k]=d.doc.split('|'),x=bk(i);change(x.docs[k].ok?'Marked as missing':x.docs[k].n+' received',()=>{x.docs[k].ok=x.docs[k].ok?0:1},1);bookSheet(i)}
  else if(d.dp){const x=bk(d.dp),k=clash(x.car,S(x),E(x),x.id);if(k.length)return toast(`${car(x.car).name} is already ${k[0].pending?'on hold for':'booked by'} ${k[0].renter} at that time`);change('Downpayment in. Car on hold',()=>{x.claim={amt:x.down-paid(x),how:'GCash',own:1}},1);bookSheet(d.dp)}
  else if(d.nudge){const x=bk(d.nudge),w=need(x),ms=x.docs.filter(k=>!k.ok).map(k=>k.n);textSheet('Follow-up message',`Hi ${x.renter}, thank you for choosing ${db.brand.name}. To book the ${car(x.car).name} for ${rng(x)}, I still need:\n${ms.map(m=>'- '+m).join('\n')}${ms.length&&w.includes('downpayment')?'\n':''}${w.includes('downpayment')?`- Downpayment of ${peso(x.down-paid(x))}`:''}\n\nYour booking will be confirmed once these are complete. Thank you!`)}
  else if(d.open){const r=ui.req;r.t=slot(d.open)||r.t;r.start=d.open;r.mon=d.open.slice(0,8)+'01';draw()}
  else if(d.cal){const r=ui.req;r.t=slot(d.cal)||r.t;r.start=d.cal;draw();$(`[data-cal="${d.cal}"]`)?.focus({preventScroll:true})}
  else if(d.mon){const r=ui.req,m=dt(r.mon);r.mon=iso(new Date(m.getFullYear(),m.getMonth()+ +d.mon,1));draw()}
  else if(d.hrs){ui.req.hrs=+d.hrs;const y=scrollY;draw();scrollTo(0,y);$(`[data-hrs="${d.hrs}"]`).focus({preventScroll:true})}
  else if(d.drv){ui.req.drv=+d.drv;draw()}
  else if(d.quote){const x=bk(d.quote),q=num('q_far');if(!q)return toast('Type your rate for this trip first');change('Rate saved',()=>{x.quote=q},1);const t=q+drvAdd(x);
    textSheet('Rate for the renter',`Hi ${x.renter}, thank you for your request.\n\n${car(x.car).name}, ${hrsTxt(x.hrs)}\nStart: ${wday(x.start)}, ${clock(x.t)}\nGoing to: ${x.dest}\n\nRate for this trip: ${peso(q)}${x.ways?`\n${feeName(x.ways,x.fetch,x.flat)}: ${peso(x.driver)}\nTotal: ${peso(t)}`:''}${x.down?`\nDownpayment: ${peso(x.down)}\nBalance: ${peso(t-x.down)}`:''}\n\nThis trip is outside ${car(x.car).area||'our usual area'}, so the rate is different. Is this okay for you? I will confirm your booking once you agree.`)}
  else if(d.accept){const x=bk(d.accept),k=clash(x.car,S(x),E(x),x.id),fee=num('q_fee'),far=x.far&&num('q_far')?num('q_far')-carRent(x):0;if(k.length)return toast(`${car(x.car).name} is already ${k[0].pending?'on hold for':'booked by'} ${k[0].renter} at that time`);if(need(x).length)return;
    change('Booked on the calendar',()=>{x.pending=false;if(far)x.addons.push({k:'trip',label:'Trip to '+x.dest,amt:far,date:x.start});if(x.how==='delivery'&&fee)x.addons.push({k:'delivery',label:'Delivery to '+x.addr,amt:fee,date:x.start});if(x.claim){x.pays.push({amt:x.claim.amt,date:today(),how:x.claim.how});x.claim=null}},1);
    textSheet('Confirmation for the renter',`Hi ${x.renter}, your booking with ${db.brand.name} is confirmed.\n\n${car(x.car).name}, ${hrsTxt(x.hrs)}\nStart: ${wday(x.start)}, ${clock(x.t)}\nReturn by: ${wday(x.end)}, ${clock(x.et)}\n${x.how==='delivery'?`Delivery to ${x.addr}${deliv(x)?`: ${peso(deliv(x))}`:''}`:`Pickup at our office: ${db.brand.office||'address to follow'}`}${x.dest?`\nGoing to: ${x.dest}`:''}${x.ways?`\n${feeName(x.ways,x.fetch,x.flat)}: ${peso(x.driver)}`:''}${x.addons.filter(a=>a.k==='trip').map(a=>`\nRate for this trip: ${peso(carRent(x)+a.amt)}`).join('')}\nTotal: ${peso(total(x))}\nPaid: ${peso(paid(x))}\nBalance: ${peso(bal(x))}\nRefundable security deposit: ${peso(x.dep.amt)}${car(x.car).area&&!x.far?`\nThis rate is for trips within ${car(x.car).area}. If your plans change, please tell me before you go farther.`:''}\n\nLate returns are ${lateRule(car(x.car))}.${db.brand.down?`\nThe downpayment is non-refundable if you cancel.`:''}\n\nThank you!`)}
  else if(d.decline)cancelSheet(d.decline,'us');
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
  else if(d.rel){const x=bk(d.rel),o=db.bookings.find(k=>k.car===x.car&&k.id!==x.id&&k.released&&!k.returned&&!k.cancelled);if(o)return toast(`${car(x.car).name} isn't back from ${o.renter} yet`);const q=span2(x.start>today()?today():x.start,val('rl_t')||x.t,x.hrs),z=clash(x.car,S(q),E(q),x.id);if(z.length)return toast(`${z[0].renter} has this car from ${nice(z[0].start)}, ${clock(z[0].t)}`);change('Car released. Return by '+wday(q.end)+', '+clock(q.et),()=>{x.released=true;Object.assign(x,q);if(x.dep.amt)x.dep.state='held'},1);bookSheet(d.rel)}
  else if(d.ret){const x=bk(d.ret),bd=val('rt_d'),bt=val('rt_t');if(!bd||!bt)return toast('Enter when the car came back');if(at(bd,bt)<S(x))return toast('That is before the rental started');const f=$('#rt_f')?num('rt_f'):0;change(f?`Car is back. ${peso(f)} late fee added`:'Car is back',()=>giveBack(x,bd,bt,f),1);bookSheet(d.ret)}
  else if(d.cancel)cancelSheet(d.cancel);
  else if(d.cxby)cancelSheet(d.id,d.cxby);
  else if(d.docx){const[i,by]=d.docx.split('|'),x=bk(i),w=val('cx_why'),why=w==='other'?val('cx_o'):w;if(!why){$('#cx_err').textContent=w==='other'?'Write the reason.':'Choose a reason.';return}
    const m=cxMoney(x,by);change(m.kept?`Cancelled. ${peso(m.kept)} kept`:m.refund?`Cancelled. ${peso(m.refund)} to refund`:'Booking cancelled',()=>{if(x.claim){x.pays.push({amt:x.claim.amt,date:today(),how:x.claim.how});x.claim=null}x.cancelled=true;x.cx={by,why,date:today(),t:Date.now(),...m,sent:''}},1);textSheet('Cancellation message',cxText(x))}
  else if(d.refd){change('Refund marked as sent',()=>{const x=bk(d.refd).cx;x.sent=today();x.t2=Date.now()},1);bookSheet(d.refd)}
  else if(d.cxmsg)textSheet('Cancellation message',cxText(bk(d.cxmsg)));
  else if(d.pay){const x=bk(d.pay),a=Math.min(num('p_amt'),bal(x)),h=val('p_how');if(a>0){change(peso(a)+' recorded',()=>x.pays.push({amt:a,date:today(),how:h}),1);bookSheet(d.pay)}}
  else if(d.settle){const x=bk(d.settle),l=Math.min(num('d_less'),x.dep.amt),w=val('d_why');change(l?`${peso(x.dep.amt-l)} to give back`:'Deposit returned',()=>{x.dep.state='settled';x.dep.less=l;if(l){x.addons.push({label:w||'Deducted from deposit',amt:l,date:today()});x.pays.push({amt:l,date:today(),how:'Deposit'})}},1);bookSheet(d.settle)}
  else if(d.ext){const x=bk(d.ext),h=+val('x_h'),q=span2(x.start,x.t,x.hrs+h),k=clash(x.car,E(x),E(q),x.id);if(k.length){$('#x_err').textContent=`Can't extend. ${k[0].renter} ${k[0].pending?'has a hold on':'has'} this car from ${nice(k[0].start)}, ${clock(k[0].t)}.`;return}const g=cost(x.rate,x.half,q.hrs)-carRent(x);change(`Extended ${h} hours, ${peso(g)} added`,()=>Object.assign(x,q),1);bookSheet(d.ext)}
  else if(d.addon){const a=num('a_amt'),l=val('a_lab');if(a){change(peso(a)+' charge added',()=>bk(d.addon).addons.push({label:l||'Extra charge',amt:a,date:today()}),1);bookSheet(d.addon)}}
  else if(d.remind){const x=bk(d.remind);textSheet('Payment reminder',`Hi ${x.renter}, this is a friendly reminder from ${db.brand.name}. Your balance for the ${car(x.car).name} (${rng(x)}) is ${peso(bal(x))}. You can pay by GCash, Maya, bank transfer or cash. Thank you!`)}
  else if(d.nophoto){change('Photo removed',()=>{delete car(d.nophoto).photo},1);carSheet(d.nophoto)}
  else if(d.delexp)change('Expense deleted',()=>{db.expenses=db.expenses.filter(x=>x.id!==d.delexp)});
  else if(d.expfor)expForm(d.expfor);
  else if(d.stmt)statement(d.stmt);
  else if(d.payout){const o=own(d.payout),q=ownerDue(o);change(`${peso(q.due)} marked as paid`,()=>{q.ready.forEach(x=>x.paidOut=true);q.ex.forEach(x=>x.paidOut=true);db.payouts.unshift({id:uid(),owner:o.id,name:o.name,amt:q.due,date:today()})})}
  else if(d.color){const b=db.brand;b.color=d.color;delete b.acc;delete b.tint;if(b.logo&&d.color===KAMLON.color){b.acc=KAMLON.acc;b.tint=KAMLON.tint}save();draw()}
});
function onCar(){const c=car(val('f_car')),d=$('#f_drv');if(!c.driverOnly&&d.options[0].disabled)d.value='0';if(!c.only&&val('f_hrs')==='12'&&$('#f_rate').parentElement.hidden)$('#f_hrs').value=24;$('#f_rate').value=c.rate;$('#f_half').value=halfOf(c)}
document.addEventListener('input',e=>{const t=e.target;
  if(t.id==='bname'){db.brand.name=t.value;save();mark()}
  if(t.id==='note'){ui.note=t.value;preview()}
  if(t.id.startsWith('s_')){const k=t.id.slice(2);db.brand[k]=k==='down'?Math.min(100,Math.max(0,Number(t.value)||0)):k==='late'?Math.max(0,Number(t.value)||0)*2:k==='lateMax'||k==='driver'||k==='dep'?Math.max(0,Number(t.value)||0):t.value;save()}
  if(t.id==='q'){ui.q=t.value;const p=t.selectionStart;draw();const n=$('#q');n.focus();n.setSelectionRange(p,p)}
  if(t.id.startsWith('r_')&&t.tagName!=='SELECT'){if($('#r_err'))$('#r_err').textContent='';const r=ui.req,k=t.id.slice(2);r[k]=t.type==='checkbox'?t.checked:t.value;}
  if(ui.form==='book'&&t.id.startsWith('f_')){if(t.id==='f_car')onCar();checkForm()}
});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='note'){e.preventDefault();saveNote()}});
document.addEventListener('change',e=>{const t=e.target,d=t.dataset;
  if(d.photo){const f=t.files[0];if(!f)return;const im=new Image();im.onerror=()=>toast('That file could not be opened as a photo');im.onload=()=>{ // every photo is cut to the same 16:10 frame and size
      const W=800,H=500,k=Math.max(W/im.width,H/im.height),c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,W,H);g.drawImage(im,(W-im.width*k)/2,(H-im.height*k)/2,im.width*k,im.height*k);URL.revokeObjectURL(im.src);
      change('Photo added',()=>{let u=c.toDataURL('image/jpeg',.82);if(LIVE)for(let k=.8;u.length>48e3&&k>.2;k-=.08){const m=document.createElement('canvas');m.width=640;m.height=400;m.getContext('2d').drawImage(c,0,0,640,400);u=m.toDataURL('image/jpeg',k)}car(d.photo).photo=u},1);carSheet(d.photo)};im.src=URL.createObjectURL(f);return}
  if(d.up){const f=t.files[0],n=f?.name;if(n&&LIVE){fileData(f).then(u=>{const r=ui.req;(r.files??={})[d.up]=u;if(d.up==='rec')r.rec=n;else r.docs[d.up.slice(2)]=n;const y=scrollY;draw();scrollTo(0,y)},()=>toast('Please use a photo, or a PDF under 4 MB'));return}if(n){if(d.up==='rec')ui.req.rec=n;else ui.req.docs[d.up.slice(2)]=n;const y=scrollY;draw();scrollTo(0,y)}return}
  if(t.id==='sown'){db.brand.owners=t.checked;save();draw();$('#sown').focus()}
  if(d.paper){const[c,k]=d.paper.split('|');change(k+' date saved',()=>{car(c).papers[k]=t.value},1)}
  if(d.rate&&num(t.id))change('Rate saved',()=>{const c=car(d.rate);c.rate=num(t.id);if(c.tbc){delete c.tbc;c.half=Math.round(c.rate/2)}},1),setTimeout(()=>dlg.open&&carSheet(d.rate));
  if(d.area)change('Saved',()=>{car(d.area).area=t.value.trim()},1);
  if(d.half&&num(t.id))change('Rate saved',()=>{const c=car(d.half);c.half=num(t.id);if(c.only)c.rate=c.half;delete c.tbc},1);
  if(t.id==='r_t'||t.id==='r_long'&&t.value){if(t.id==='r_t')ui.req.t=t.value;else ui.req.hrs=+t.value;const y=scrollY;draw();scrollTo(0,y);$('#'+t.id).focus({preventScroll:true})}
  if(t.id==='cx_why')$('#cx_ol').hidden=t.value!=='other';
  if(t.id==='rl_t')$('#rl_b').textContent=relTxt(bk(d.id),t.value);
  if(t.id==='x_h')$('#x_b').textContent=extTxt(bk(d.id),+t.value);
  if((t.id==='rt_d'||t.id==='rt_t')&&val('rt_d')&&val('rt_t'))$('#rt_x').innerHTML=retTxt(bk(d.id),val('rt_d'),val('rt_t'));
  if(d.own!==undefined)change('Partner saved',()=>{car(d.own).owner=t.value},1),carSheet(d.own);
});
// keep the open screen and a half-typed booking when a new version of the page loads
const snap=()=>{const f={};if(ui.form==='book')for(const i of dlg.querySelectorAll('[id^=f_]'))if('value'in i&&i.tagName!=='BUTTON')f[i.id]=i.type==='checkbox'?i.checked:i.value;return{ui:{...ui},f}};
setInterval(()=>{if(!dlg.open&&['home','bookings','cars'].includes(ui.view)&&!/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName))draw()},6e4); // late hours keep counting
const start=s=>{if(s?.ui)ui={...ui,...s.ui};else route();const f=s?.f;ui.form=null;draw();if(f?.f_car&&car(f.f_car))bookForm(f.f_car,f.f_start,f)};
const hot=window.claude?.hot;hot?.snapshot?.(snap);if(hot?.ready)hot.ready(start);else start(hot?.data);
if(LIVE)ONLY?openBooking():tok&&pull(true);
}
