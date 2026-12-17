'use strict';
const el=id=>document.getElementById(id), put=(id,v)=>el(id).textContent=v;
const usd=x=>'$'+x.toLocaleString('en-US',{maximumFractionDigits:2}),money=x=>'₹'+(x/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const log=[];let market,reviewed,active,version=0,expiry=0;
function record(detail,data){
 log.unshift({time:new Date().toISOString(),detail,data});
 put('audit',log.slice(0,12).map(r=>r.time.slice(11,19)+' UTC  ·  '+r.detail).join('\n'));
}
function input(){
 return {text:el('plan').value,alert:JSON.stringify({symbol:'BTCUSD.P',side:el('action').value,qty:Number(el('qty').value)}),free:Number(el('free').value),lev:Number(el('lev').value)};
}
async function backend(path,payload){
 const r=await fetch('/api/'+path,payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{cache:'no-store'});
 const d=await r.json();if(!r.ok)throw Error(d.error);return d;
}
async function publicFeed(){
 const end=Math.floor(Date.now()/1000);
 async function get(path){
  const r=await fetch('https://api.india.delta.exchange/v2/'+path,{credentials:'omit',signal:AbortSignal.timeout(14000),cache:'no-store'});
  if(!r.ok)throw Error('Delta HTTP '+r.status);
  const d=await r.json();if(!d.success)throw Error('Invalid Delta data');return d.result;
 }
 const [t,p,h]=await Promise.all([get('tickers/BTCUSD'),get('products/BTCUSD'),get('history/candles?resolution=5m&symbol=BTCUSD&start='+(end-20400)+'&end='+end)]);
 const {symbol,state,trading_status,contract_value,contract_unit_currency,tick_size,taker_commission_rate}=p;
 return {ticker:{symbol:t.symbol,timestamp:t.timestamp,mark_price:t.mark_price,quotes:{best_ask:t.quotes.best_ask,best_bid:t.quotes.best_bid}},product:{symbol,state,trading_status,contract_value,contract_unit_currency,tick_size,taker_commission_rate},bars:h.map(({time,open,high,low,close})=>({time,open,high,low,close}))};
}
async function request(path,payload){
 if(path==='verify')return backend(path,payload);
 const relay=async()=>backend(path==='market'?'snapshot':path,{...payload,feed:await publicFeed()});
 // Both paths are read-only. Never race two approvals.
 if(path==='approve'){
   if(market?.relay)return relay();
   return backend(path,payload);
 }
 const direct=backend(path,payload);
 let timer;
 try{
  const alternate=new Promise((resolve,reject)=>{timer=setTimeout(()=>relay().then(resolve,reject),3000)});
  return await Promise.any([direct,alternate]);
 }catch{throw Error('Both public data paths failed. No paper approval.')}
 finally{clearTimeout(timer)}
}
function clearReview(){
 ++version;reviewed=null;el('consent').hidden=el('calc').hidden=true;el('approve').disabled=true;el('agree').checked=false;
 put('badge','WAITING');el('badge').className='tag';put('raw',input().alert);put('numbers','');put('reason','Run the check to review this plan.');put('value','Eligible paper notional shows how much of an alert fits the budget.');put('evidence','Waiting for a plan check.');
}
function showMarket(m,p){
 market=m;expiry=Date.now()+Math.max(0,30000-(m.observed-m.at));
 el('failure').hidden=true;put('feed',(m.relay?'Delta via browser · ':'Delta via server · ')+new Date(m.at).toISOString().slice(11,19)+' UTC');put('mark',usd(m.mark));
 put('marketDetails','Bid '+usd(m.bid)+'  ·  Ask '+usd(m.ask)+'  ·  P90 move '+usd(m.q90)+'  ·  Stress per leg '+usd(m.buffer));
 const bars=m.bars,levels=p?[[p.high,'Entry high','#c2a5ff'],[p.low,'Entry low','#c2a5ff'],[p.stop,'Stop','#ff8997'],[p.target,'Target','#50dab6']]:[];
 const prices=[...bars.flatMap(b=>[b[2],b[3]]),...levels.map(a=>a[0]),m.mark],max=Math.max(...prices),min=Math.min(...prices),y=v=>22+200*(max-v)/Math.max(1,max-min);
 let s='<svg viewBox="0 0 680 265" role="img" aria-label="Closed five-minute BTCUSD candles">';
 for(let i=0;i<=4;i++){
  const v=max-(max-min)*i/4;
  s+='<path d="M0 '+y(v)+'h580" stroke="#313342"/><text x="585" y="'+(y(v)+4)+'" fill="#c9c5dd" font-size="13">'+usd(v)+'</text>';
 }
 bars.forEach(([t,o,h,l,c],i)=>{
  const x=6+566*i/(bars.length-1),color=c>o?'#54ddbb':'#ff8496';
  s+='<path stroke="'+color+'" d="M'+x+' '+y(h)+' V'+y(l)+'"/><rect fill="'+color+'" x="'+(x-3)+'" y="'+y(Math.max(o,c))+'" width="6" height="'+Math.max(1,Math.abs(y(c)-y(o)))+'"><title>'+new Date(t).toISOString()+' • '+usd(c)+'</title></rect>';
  if(i%15===0)s+='<text fill="#bbb9d0" x="'+Math.max(0,x-18)+'" y="255" font-size="13">'+new Date(t).toISOString().slice(11,16)+'</text>';
 });
 for(const [v,name,col] of levels)s+='<path stroke="'+col+'" d="M0 '+y(v)+'h580" stroke-dasharray="5 4"><title>'+name+' '+usd(v)+'</title></path>';
 el('plot').innerHTML=s+'</svg>';put('chartLabel',bars.length+' × 5 MIN · UTC');
}
function example(short){
 if(!market)return;
 const mid=Math.round(market.mark),w=Math.ceil(Math.max(mid*.001,market.buffer,market.spread*2));
 el('plan').value=(short?'Short':'Long')+' BTCUSD, entry '+(mid-w)+'-'+(mid+w)+', stop '+(mid+(short?4:-4)*w)+', target '+(mid+(short?-6:6)*w)+', risk ₹1000';
 el('action').value=short?'sell':'buy';clearReview();
}
function fail(e){
 clearReview();market=null;expiry=0;el('failure').hidden=false;put('failure','Market check unavailable. Retry with Refresh data. '+e.message);
 put('feed','Offline');put('badge','BLOCK');put('reason','No fresh market evidence. Approval locked.');put('mark','—');put('plot','');put('marketDetails','No data');record('Blocked · market unavailable');
}
async function refresh(){
 clearReview();const v=version;put('feed','Loading…');
 try{const m=await request('market');if(v!==version)return;showMarket(m);if(!el('plan').value&&!active)example(false)}
 catch(e){if(v===version)fail(e)}
}
function monitor(o){
 put('protectionState',o.status);el('protectionState').className='tag '+(o.status==='VERIFIED'?'good':'bad');
 put('protection',o.message);el('repair').hidden=!['MISMATCH','MISSING'].includes(o.status);record(o.status+' · '+o.message);
}
function restore(){
 const a=active.paper.observed;
 el('state').value=a.state;el('covered').value=a.qty;el('trigger').value=a.stop;el('stopSide').value=a.side;el('reduce').checked=a.reduceOnly;
}
async function checkStop(){
 const v=++version;
 const observed=el('state').value==='unknown'?null:{...active.paper.observed,state:el('state').value,qty:+el('covered').value,stop:+el('trigger').value,side:el('stopSide').value,reduceOnly:el('reduce').checked};
 try{const d=await request('verify',{...input(),filled:active.paper.filled,observed});if(v===version)monitor(d)}
 catch{if(v===version)monitor({status:'UNKNOWN',message:'No response. Recheck before any repair.'})}
}
async function run(send){
 if(active||send&&(!reviewed||!el('agree').checked||Date.now()>expiry))return;
 const b=input();if(send)Object.assign(b,{confirm:true,qty:reviewed.allowed,ceiling:reviewed.proposedRisk,reserve:reviewed.reserve});
 clearReview();const v=version;put('reason','Checking Delta and recomputing limits…');
 try{
  const d=await request(send?'approve':'review',b);if(v!==version)return;
  if(d.market)showMarket(d.market,d.plan);
  put('badge',d.verdict);el('badge').className='tag '+(d.verdict==='BLOCK'?'bad':d.verdict==='ADMIT'?'good':'');put('reason',d.reason);
  record(d.verdict+' · '+d.reason,{allowed:d.allowed,mark:d.market?.mark,risk:d.proposedRisk});
  if(d.plan){
   const p=d.plan;
   put('evidence',p.side.toUpperCase()+' · '+usd(p.low)+' to '+usd(p.high)+' · Stop '+usd(p.stop)+' · Target '+usd(p.target)+' · Budget '+money(p.risk*100)+'. Labels matched by similarity: '+d.evidence.map(c=>c.label+' '+Math.round(100*c.score)+'%').join(', ')+'.');
  }
  if(d.unit){
   for(const [name,value] of [['Requested risk',money(d.requestedRisk)],['Allowed lots',d.allowed+' / '+d.requested],['Revised risk',money(d.proposedRisk)]]){
    const box=document.createElement('div');for(const [tag,t] of [['span',name],['b',value]]){const n=document.createElement(tag);n.textContent=t;box.append(n)}el('numbers').append(box);
   }
   el('calc').hidden=false;
   put('math','Stress entry '+usd(d.E)+' and exit '+usd(d.X)+'. Per lot '+money(d.move)+' move + '+money(d.fees)+' fees = '+money(d.unit)+'. Budget allows '+d.byRisk+' lots, margin '+d.byMargin+', cap 100. Reserve '+money(d.reserve)+'. Assumes ₹85/USD, '+market.lot+' BTC/lot, '+(market.fee*100).toFixed(3)+'% per side plus 18% fee tax. Excludes funding, gaps beyond buffer and liquidation.');
   put('value',d.allowed+' of '+d.requested+' lots fit, representing '+money(d.notional)+' of eligible paper notional at the quote. '+(d.allowed<d.requested&&d.allowed?'An all-or-nothing block would retain zero lots. ':'')+'Actual conversion and revenue are unmeasured.');
  }
  if(d.paper){
   active=d;el('edit').disabled=true;el('refresh').disabled=true;el('super').hidden=false;
   put('summary',d.paper.filled+' lots filled on paper at '+usd(d.paper.price)+'. Stop '+usd(d.plan.stop)+'. Target is a reference only.');
   record('Approved paper fill · '+d.paper.filled+' lots at '+usd(d.paper.price));restore();monitor(d.paper);el('super').scrollIntoView();
  }else if(d.allowed){reviewed=d;el('consent').hidden=false;put('approve','Approve '+d.allowed+' paper lots')}
  if(!active&&innerWidth<830)el('results').scrollIntoView();
 }catch(e){if(v===version)fail(e)}
}
el('edit').oninput=clearReview;el('review').onclick=()=>run(false);el('approve').onclick=()=>run(true);
el('long').onclick=()=>example(false);el('short').onclick=()=>example(true);
el('agree').onchange=()=>el('approve').disabled=!el('agree').checked;
el('super').oninput=()=>{version++;put('protectionState','RECHECK');put('protection','Observed fields changed. Run a new check.');el('repair').hidden=true};
el('verify').onclick=checkStop;el('repair').onclick=()=>{if(confirm('Replace the simulated stop with the approved price, size and opposite side?')){restore();checkStop()}};
el('end').onclick=()=>{record('Paper position ended');active=null;el('super').hidden=true;el('refresh').disabled=el('edit').disabled=false;refresh()};
el('history').onclick=()=>el('prior').scrollIntoView();el('refresh').onclick=refresh;
el('export').onclick=()=>{const a=document.createElement('a');a.download='stop-first-log.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(log,null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)};
setInterval(()=>{if(expiry&&Date.now()>expiry){expiry=0;put('feed','Snapshot expired');if(reviewed){clearReview();put('reason','Recheck for a fresh price before approval.')}}},500);
refresh();
