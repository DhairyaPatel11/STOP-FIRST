'use strict';
// Fitted at startup. Each example labels the phrase preceding a number.
// Character n-grams allow partial matches to previously unseen wording.
const labels = {
  entry:['entry','entry zone','entry range','buy zone','sell zone','enter','enter at','enter between','open at','marked zone','zone','at','between','from','entry at','entry price','entry band','open between'],
  stop:['stop','sl','stop loss','stoploss','invalid','invalid below','invalid above','invalidation','invalidation level','exit below','exit above','protect at','protective stop','stop at','sl at','stop loss at','cut at'],
  target:['target','take profit','tp','takeprofit','profit target','target at','aim for','target zone','exit at','objective','aiming for','book profits at','tp at'],
  risk:['risk','risk budget','budget','risking','risk cap','max risk','maximum risk','risk limit','risk of','risk up to','loss budget','max loss','risk is','my risk is','risk only']
};
function features(s){
  const x=new Map();
  for(const w of s.split(' ')){
    const a='^'+w+'$';
    for(const n of [2,3,4])for(let i=0;i<=a.length-n;i++){
      const f=a.slice(i,i+n);x.set(f,(x.get(f)||0)+1);
    }
  }
  const norm=Math.hypot(...x.values());
  for(const [f,v] of x)x.set(f,v/norm);
  return x;
}
const train=Object.entries(labels).flatMap(([label,arr])=>arr.map(ex=>({label,ex,x:features(ex)})));
function classify(s){
  const x=features(s);
  const best=Object.keys(labels).map(label=>train.filter(t=>t.label===label)
    .map(t=>({label,ex:t.ex,score:[...x].reduce((z,[f,v])=>z+v*(t.x.get(f)||0),0)}))
    .sort((a,b)=>b.score-a.score)[0]).sort((a,b)=>b.score-a.score);
  const b=best[0];
  return {...b,phrase:s,accepted:b.score>=0.58 && b.score-best[1].score>=0.075};
}
function parsePlan(raw){
  const fail=message=>({error:message});
  if(typeof raw!=='string'||raw.length>400||!raw.trim())return fail('Use a plan of 1 to 400 characters.');
  let s=raw.toLowerCase().replace(/[–—]/g,'-').replace(/stop-loss/g,'stop loss').replace(/take-profit/g,'take profit');
  if(/[^a-z0-9 \n\t₹$.,;:=\-]/.test(s)||/\b(no|not|ignore|instead|cancel|or|maybe|without|unless|if|except|leverage|approx|around|bypass|skip|never|change|wrong)\b/.test(s))
    return fail('Use one explicit plan without conditions, negations or extra instructions.');
  if((s.match(/\bbtcusd(?:\.p)?\b/g)||[]).length!==1)return fail('Specify BTCUSD once. Other contracts are outside this simulation.');
  const sides=s.match(/\b(long|short|buy|sell)\b/g)||[];
  if(sides.length!==1)return fail('Choose one direction, long or short.');
  const side=['long','buy'].includes(sides[0])?'long':'short';
  if(/\d,\d/.test(s.replace(/\b\d{1,3}(?:,\d{3})+\b/g,'')))return fail('Check the thousands separators.');
  s=s.replace(/(\d),(?=\d)/g,'$1').replace(/\bbtcusd(?:\.p)?\b|\b(long|short|buy|sell)\b/g,' ')
    .replace(/[;,:=]|\.(?!\d)/g,' ').replace(/\s+/g,' ').trim();
  const fields={side},evidence=[];
  const num='(\\d+(?:\\.\\d{1,2})?)(?![\\d.])';
  const re=new RegExp('^([a-z ]*?) *(₹|inr|rs|\\$|usd)? *'+num+'(?: *(?:-|to |and ) *\\$?'+num+')? *(inr|rupees|usd)?(?= |$)','i');
  while(s){
    const m=s.match(re);
    if(!m)return fail('Check numbers and ranges. Use explicit levels, e.g. entry 96000-96200, stop 95500, target 97600, risk ₹1000.');
    let phrase=m[1].trim().replace(/^and /,'');
    if(!phrase&&!evidence.length)phrase='entry';
    const groups=[/\b(entry|enter|open)\b/,/\b(stop|sl|stoploss|invalid|invalidation|protect|protective|cut)\b/,/\b(target|tp|profit|takeprofit|objective|aim|aiming)\b/,/\b(risk|budget|risking)\b/];
    const explicit=groups.map((rx,i)=>rx.test(phrase)?Object.keys(labels)[i]:null).filter(Boolean);
    const c=classify(phrase);
    if(explicit.length>1||(explicit.length===1&&explicit[0]!==c.label))return fail('Multiple or conflicting field labels. Use one label per value.');
    if((side==='long'&&/\babove\b/.test(phrase)&&c.label==='stop')||(side==='short'&&/\bbelow\b/.test(phrase)&&c.label==='stop'))return fail('Check the stop direction against the plan.');
    if(!c.accepted||!phrase||phrase.split(' ').some(w=>!train.some(t=>t.ex.split(' ').includes(w)) && !['the','near','my','is','price','line','for','set','level','a','of','to','on','at'].includes(w)))
      return fail('A field label is unclear. Try entry, stop, target and risk.');
    const k=c.label,v=Number(m[3]),u=m[4]?Number(m[4]):v;
    if((k==='entry'?'low':k) in fields)return fail('Conflicting '+k+' values. Keep one value or entry range.');
    if(k!=='entry'&&m[4])return fail('Choose a single '+k+' value.');
    const currency=m[2]||m[5];
    if((m[2]&&m[5])||(k==='risk'?!['₹','rs','inr','rupees'].includes(currency):currency&&!['$','usd'].includes(currency)))
      return fail('Use USD prices and specify the risk budget in ₹ or INR.');
    if(k==='entry'){fields.low=v;fields.high=u;}else fields[k]=v;
    evidence.push(c);
    s=s.slice(m[0].length).trim();
  }
  const missing=['low','stop','target','risk'].filter(k=>!(k in fields)).map(k=>k==='low'?'entry':k);
  if(missing.length)return fail('Missing '+missing.join(', ')+'. Add the numbers explicitly.');
  return {fields,evidence};
}
function webhook(raw){
  if(typeof raw!=='string'||raw.length>256||!/^\s*\{[^{}]*\}\s*$/.test(raw)||raw.includes('\\')||(raw.match(/":|"\s+:/g)||[]).length!==3)return null;
  try{
    const o=JSON.parse(raw);
    if(Object.keys(o).sort().join(',')!=='qty,side,symbol'||!['BTCUSD.P','BTCUSD'].includes(o.symbol)||!['buy','sell'].includes(o.side)||!/^([1-9]\d{0,5})$/.test(String(o.qty))||typeof o.qty==='object')return null;
    return {symbol:o.symbol,action:o.side,qty:Number(o.qty)};
  }catch{return null;}
}
export {parsePlan,webhook};
export const origin='https://api.india.delta.exchange/v2';
const interval=300, lifetime=30000;
const validNumber=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const epoch=x=>{const t=Number(x);return Math.floor(t>1e14?t/1000:t>1e11?t:t*1000)};
function requireData(ok,why){if(!ok)throw new Error(why)}
export function marketFrom(t,p,history,now){
  requireData(t?.symbol==='BTCUSD'&&p?.symbol==='BTCUSD'&&p.state==='live'&&p.trading_status==='operational','Product unavailable');
  const mark=+t.mark_price,bid=+t.quotes?.best_bid,ask=+t.quotes?.best_ask,at=epoch(t.timestamp);
  const tick=+p.tick_size,lot=+p.contract_value,fee=+p.taker_commission_rate;
  requireData([mark,bid,ask].every(x=>validNumber(x)&&x<1e7)&&bid<=ask&&tick===0.5&&lot===0.001&&p.contract_unit_currency==='BTC'&&fee>0&&fee<.01&&Math.abs(fee*1e6-Math.round(fee*1e6))<.001,'Check instrument or quote format');
  requireData(Number.isFinite(at)&&now-at<=lifetime&&at<=now+5000,'Stale ticker');
  requireData(Array.isArray(history),'Candles unavailable');
  const bars=history.map(b=>[epoch(b.time),+b.open,+b.high,+b.low,+b.close])
    .filter(b=>b[0]+interval*1000<=now).sort((a,b)=>a[0]-b[0]).slice(-61);
  requireData(bars.length>=31&&now-bars.at(-1)[0]<=660000&&bars.every(([time,o,h,l,c],i)=>
    [o,h,l,c].every(v=>validNumber(v)&&v<1e7)&&h>=Math.max(o,c)&&l<=Math.min(o,c)&&(!i||time-bars[i-1][0]===300000)),'Stale, short or discontinuous history');
  // Empirical quantile model, refitted on completed candles only.
  const moves=bars.slice(1).map((b,i)=>Math.abs(b[4]-bars[i][4])).sort((a,b)=>a-b);
  const q90=moves[Math.ceil(.90*moves.length)-1],spread=ask-bid;
  const buffer=Math.ceil(Math.max(tick,spread,q90)/tick)*tick;
  return {mark,ask,bid,at,tick,lot,fee,bars,q90,buffer,spread,observed:now};
}
let cachedSpec;
export async function market(fetcher=fetch,now=Date.now()){
  async function get(path){
    const r=await fetcher(origin+path,{headers:{Accept:'application/json','User-Agent':'StopFirstTechfest/1.0'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
    requireData(r.ok,'Venue HTTP '+r.status);
    const obj=await r.json();requireData(obj.success===true&&obj.result,'Missing exchange data');return obj.result;
  }
  const end=Math.floor(now/1000);
  const [t,p,h]=await Promise.all([get('/tickers/BTCUSD'),
    fetcher===fetch&&cachedSpec?.until>now?cachedSpec.value:get('/products/BTCUSD'),
    get('/history/candles?resolution=5m&symbol=BTCUSD&start='+(end-68*interval)+'&end='+end)]);
  const m=marketFrom(t,p,h,fetcher===fetch?Date.now():now);
  if(fetcher===fetch&&!(cachedSpec?.until>now))cachedSpec={until:now+60000,value:p};
  return m;
}
const up=(n,d)=>Number((n+d-1n)/d);
const tickOk=v=>validNumber(v)&&v<1e7&&Number.isInteger(v*2);
const inr=v=>validNumber(v)&&v<=1e8&&Math.round(v*100)/100===v;
export function review(plan,a,free,lev,m){
  const block=reason=>({verdict:'BLOCK',reason,allowed:0});
  if(!plan||!['long','short'].includes(plan.side))return block('Check the side.');
  const {side,low,high,stop,target,risk}=plan,long=side==='long';
  if(!a||a.action!==(long?'buy':'sell'))return block('Alert and plan disagree. Check BTCUSD.P, side and whole-lot qty.');
  if(![low,high,stop,target].every(tickOk)||low>high)return block('Use ascending entry levels and positive USD prices in half-dollar ticks.');
  if(!(long?stop<low&&target>high:stop>high&&target<low))return block('Stop and target must be on opposite sides of the entire entry zone in the correct direction.');
  if(!inr(free)||!inr(risk)||!Number.isInteger(lev)||lev<1||lev>20)return block('Use a positive budget and free margin in INR, plus 1–20× whole leverage.');
  const quote=long?m.ask:m.bid;
  if(quote<low||quote>high||m.mark<low||m.mark>high)return block('The live mark or executable quote moved outside the zone. Review your plan.');
  const E=long?high+m.buffer:low-m.buffer,X=long?stop-m.buffer:stop+m.buffer;
  if(Math.min(E,X)<=0||m.buffer>m.mark*.1)return block('Extreme market buffer. Pause and review.');
  const e=BigInt(Math.round(E*100)),x=BigInt(Math.round(X*100)),top=BigInt(Math.round((high+m.buffer)*100));
  // Prices in USD cents, 0.001 BTC per lot, 85 INR/USD. Round up in paise.
  const rate=BigInt(Math.round(m.fee*1e6));
  const fees=up((e+x)*85n*rate*118n,1000n*1000000n*100n);
  const move=up((e>x?e-x:x-e)*85n,1000n),unit=move+fees;
  const margin=up(top*85n,1000n*BigInt(lev))+fees;
  const byRisk=Math.floor(Math.round(risk*100)/unit),byMargin=Math.floor(Math.round(free*100)/margin);
  const max=Math.min(byRisk,byMargin,100),allowed=Math.min(a.qty,max);
  const limit=max===byRisk?'risk budget':max===byMargin?'free margin':'100-lot demo cap';
  const verdict=allowed===0?'BLOCK':allowed<a.qty?'AMEND':'ADMIT';
  return {verdict,allowed,requested:a.qty,quote,E,X,move,fees,unit,margin,max,byRisk,byMargin,
    reason:!allowed?'Even one lot exceeds the '+limit+'.':allowed<a.qty?'The '+limit+' limits this alert to '+allowed+' lots.':'Requested size fits the current limits.',
    proposedRisk:allowed*unit,requestedRisk:a.qty*unit,reserve:allowed*margin,
    notional:Math.round(allowed*quote*m.lot*85*100)};
}
export function verify(plan,filled,observed){
  if(!Number.isSafeInteger(filled)||filled<1||filled>100||!observed)return {status:'UNKNOWN',message:'Reconcile position and open orders. No automatic resend.'};
  if(observed.state==='absent')return {status:'MISSING',message:'No stop in this paper snapshot. Review before repair.'};
  const expected={side:plan.side==='long'?'sell':'buy',qty:filled,stop:plan.stop,reduceOnly:true,state:'pending',trigger:'mark',symbol:'BTCUSD',type:'stop-market'};
  const bad=Object.keys(expected).filter(k=>expected[k]!==observed[k]);
  return bad.length?{status:'MISMATCH',message:'Check '+bad.join(', ')+'. Review the paper stop.'}:{status:'VERIFIED',message:'This pending reduce-only stop matches the paper fill. Exit price is not guaranteed.'};
}
