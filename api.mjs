import {parsePlan,webhook,marketFrom,market,review,verify} from './engine.mjs';
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function api(req,fetcher=fetch){
  const u=new URL(req.url);
  if(u.pathname==='/api/market'&&req.method==='GET'){
    try{return json(await market(fetcher))}catch{return json({error:'Delta India data unavailable or stale. Review is blocked. Retry in a moment.'},503)}
  }
  if(req.method!=='POST'||!['/api/review','/api/approve','/api/verify','/api/snapshot'].includes(u.pathname))return json({error:'Unknown route'},404);
  if(req.headers.get('sec-fetch-site')==='cross-site'||!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'Use same-origin JSON.'},403);
  let b;
  try{
    if(+req.headers.get('content-length')>32768)throw Error();
    const reader=req.body.getReader();let total=0,raw='';const decoder=new TextDecoder();
    while(true){const x=await reader.read();if(x.done)break;total+=x.value.length;if(total>32768){await reader.cancel();throw Error()}raw+=decoder.decode(x.value,{stream:true})}
    b=JSON.parse(raw+decoder.decode());if(!b||typeof b!=='object')throw Error();
  }catch{return json({error:'Malformed or oversized request.'},400)}
  // An alternate, explicitly labelled public browser feed for paper use only.
  let relay;
  if(b.feed){
    try{
      const {ticker,product,bars}=b.feed;
      if(!Array.isArray(bars)||bars.length>80)throw Error();
      relay={...marketFrom(ticker,product,bars,Date.now()),relay:true};
    }catch{return json({error:'Browser quote stale or incomplete. Refresh data.'},503)}
  }
  if(u.pathname==='/api/snapshot')return relay?json(relay):json({error:'Snapshot required'},400);
  const parsed=parsePlan(b.text);
  if(parsed.error)return json({verdict:'BLOCK',reason:parsed.error,allowed:0});
  const a=webhook(b.alert);
  if(!a)return json({verdict:'BLOCK',reason:'Use BTCUSD.P, buy or sell and a positive integer qty.',allowed:0});
  if(u.pathname==='/api/verify')return json(verify(parsed.fields,b.filled,b.observed));
  let m;
  try{m=relay||await market(fetcher)}catch{return json({error:'Delta did not provide a valid fresh snapshot. No order approved.'},503)}
  const r=review(parsed.fields,a,b.free,b.lev,m);
  const result={...r,market:m,plan:parsed.fields,evidence:parsed.evidence};
  if(u.pathname==='/api/approve'){
    if(!r.allowed||b.confirm!==true||!Number.isInteger(b.qty)||b.qty!==r.allowed||b.ceiling!==r.proposedRisk||b.reserve!==r.reserve){
      return json({...result,changed:true,reason:'Quote or limits changed. Review again before approval. '+r.reason});
    }
    const filled=r.allowed;
    const observed={symbol:'BTCUSD',type:'stop-market',qty:filled,side:a.action==='buy'?'sell':'buy',stop:parsed.fields.stop,trigger:'mark',state:'pending',reduceOnly:true};
    result.paper={filled,price:r.quote,observed,...verify(parsed.fields,filled,observed)};
  }
  return json(result)
}
