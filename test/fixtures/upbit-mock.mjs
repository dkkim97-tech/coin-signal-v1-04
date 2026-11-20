// 테스트 전용 업비트 목 거래소(네트워크·실계좌·실제 키 사용 없음). fetch 대신 주입합니다.
// 서명(HS512 JWT)과 query_hash를 실제 규칙대로 검증하고, 지정가 IOC/GTC 주문을 즉시 체결·대기로 흉내 냅니다.
import {createHash,createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
const DAY=86400000;
export const MOCK_KEY={key:'mock-access-key-not-real',secret:'mock-secret-key-not-real'};
// 실제 업비트 BTC 일봉(data/backtest/KRW-BTC.json) 0..lastIndex 를 '어제 마감 일봉'이 마지막이 되도록 날짜만 옮깁니다.
export function shiftedCandles(lastIndex,now=Date.now()){
  const raw=JSON.parse(readFileSync(new URL('../../data/backtest/KRW-BTC.json',import.meta.url))).candles.slice(0,lastIndex+1);
  const lastTs=Math.floor(now/DAY)*DAY-DAY,offset=lastTs-Date.parse(raw.at(-1)[0]+'T00:00:00Z');
  return raw.map(r=>({timestamp:Date.parse(r[0]+'T00:00:00Z')+offset,open:r[1],high:r[2],low:r[3],close:r[4],volume:r[5]}));
}
const tick=p=>p>=2e6?1000:p>=1e6?1000:p>=5e5?500:p>=1e5?100:p>=5e4?50:p>=1e4?10:p>=5e3?5:p>=100?1:0.1;
export function createUpbitMock({candles,krw=1000000,btc=0,fee='0.0005',openOrders=[]}={}){
  const price=candles.at(-1).close,state={krw,btc,orders:new Map(),calls:[],writes:[],openOrders:[...openOrders]};
  const iso=t=>new Date(t).toISOString().slice(0,19);
  const ok=data=>({ok:true,status:200,headers:{get:()=>null},json:async()=>data,text:async()=>JSON.stringify(data)});
  const fail=(status,name)=>({ok:false,status,headers:{get:()=>null},json:async()=>({error:{name}}),text:async()=>''});
  function verify(init,query){
    const auth=init?.headers?.Authorization||'';if(!auth.startsWith('Bearer '))return 'no_authorization';
    const [h,p,sig]=auth.slice(7).split('.');
    if(createHmac('sha512',MOCK_KEY.secret).update(h+'.'+p).digest('base64url')!==sig)return 'invalid_signature';
    const payload=JSON.parse(Buffer.from(p,'base64url'));if(payload.access_key!==MOCK_KEY.key)return 'invalid_access_key';
    if(query&&payload.query_hash!==createHash('sha512').update(decodeURIComponent(query)).digest('hex'))return 'invalid_query_hash';
    return null;
  }
  const view=o=>({uuid:o.uuid,identifier:o.identifier,market:'KRW-BTC',side:o.side,ord_type:'limit',price:o.price,state:o.state,volume:o.volume,remaining_volume:o.remaining,executed_volume:o.executed,trades:o.executedValue>0?[{funds:String(o.executedValue)}]:[]});
  async function fetcher(url,init={}){
    const u=new URL(url),method=init.method||'GET',path=u.pathname;state.calls.push(method+' '+path);
    const priv=path.startsWith('/v1/accounts')||path.startsWith('/v1/orders')||path==='/v1/order';
    if(priv){const err=verify(init,method==='POST'?new URLSearchParams(JSON.parse(init.body)).toString():u.search.slice(1));if(err)return fail(401,err);}
    if(path==='/v1/ticker')return ok(u.searchParams.get('markets').split(',').map(m=>({market:m,trade_price:price})));
    if(path==='/v1/orderbook')return ok([{market:'KRW-BTC',timestamp:Date.now(),orderbook_units:[{ask_price:price+tick(price),bid_price:price}]}]);
    if(path==='/v1/orderbook/instruments')return ok([{market:'KRW-BTC',tick_size:String(tick(price))}]);
    if(path==='/v1/candles/days'){const to=Date.parse(u.searchParams.get('to'));const rows=candles.filter(c=>c.timestamp<to).slice(-200).reverse();return ok(rows.map(c=>({market:'KRW-BTC',candle_date_time_utc:iso(c.timestamp),opening_price:c.open,high_price:c.high,low_price:c.low,trade_price:c.close,candle_acc_trade_volume:c.volume})));}
    if(path==='/v1/accounts')return ok([{currency:'KRW',balance:String(state.krw),locked:'0'},...(state.btc>0?[{currency:'BTC',balance:String(state.btc),locked:'0'}]:[])]);
    if(path==='/v1/orders/chance')return ok({bid_fee:fee,ask_fee:fee,market:{id:'KRW-BTC',state:'active',bid_types:['limit','price','limit_ioc'],ask_types:['limit','market','limit_ioc'],bid:{min_total:'5000'},ask:{min_total:'5000'},max_total:'1000000000'}});
    if(path==='/v1/orders/open')return ok(Number(u.searchParams.get('page'))===1?state.openOrders.map(view):[]);
    if(path==='/v1/orders'&&method==='POST'){
      const b=JSON.parse(init.body);state.writes.push(b);
      if(b.ord_type!=='limit'||!b.identifier||[...state.orders.values()].some(o=>o.identifier===b.identifier))return fail(400,'invalid_order');
      const p=Number(b.price),v=Number(b.volume);if(p%tick(p)!==0)return fail(400,'invalid_price_tick');
      if(p*v<5000)return fail(400,'under_min_total');
      const o={uuid:'mock-'+state.orders.size,identifier:b.identifier,side:b.side,price:b.price,volume:b.volume,remaining:b.volume,executed:'0',executedValue:0,state:'wait'};
      const fills=b.side==='bid'?p>=price+tick(price):p<=price;
      if(fills){const value=p*v;if(b.side==='bid'){if(value*(1+Number(fee))>state.krw)return fail(400,'insufficient_funds_bid');state.krw-=value*(1+Number(fee));state.btc+=v;}else{if(v>state.btc+1e-12)return fail(400,'insufficient_funds_ask');state.btc-=v;state.krw+=value*(1-Number(fee));}o.executed=b.volume;o.remaining='0';o.executedValue=value;o.state='done';}
      else if(b.time_in_force==='ioc')o.state='cancel';
      state.orders.set(o.uuid,o);return ok({uuid:o.uuid,identifier:o.identifier});
    }
    if(path==='/v1/order'){
      const id=u.searchParams.get('uuid'),ident=u.searchParams.get('identifier');
      const o=id?state.orders.get(id):[...state.orders.values()].find(x=>x.identifier===ident);if(!o)return fail(404,'order_not_found');
      if(method==='DELETE'){state.writes.push({cancel:o.uuid});if(o.state==='wait')o.state='cancel';}
      return ok(view(o));
    }
    return fail(404,'not_found');
  }
  return {fetcher,state,price};
}
