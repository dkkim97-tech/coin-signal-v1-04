// V2.07 서버 실행기(server/controller.mjs + server/upbit.mjs) 경로를 목 거래소로 끝까지 검증합니다. 실거래소·실제 키·네트워크 사용 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../server/store.mjs';
import {Controller} from '../server/controller.mjs';
import {UpbitExchange} from '../server/upbit.mjs';
import {riskConfig,capPlan,killSwitch,kstDay} from '../server/risk.mjs';
import {selection,D,tickAt} from '../trading/policy.mjs';
import {KRW_TICKS} from '../server/upbit.mjs';
import {decide} from '../trading/decision.mjs';
import {strategyTargets,V207_ADOPTED} from '../trading/signals-v207.mjs';
import {createUpbitMock,shiftedCandles,MOCK_KEY} from './fixtures/upbit-mock.mjs';

const LAST=3282; // 실제 BTC 일봉에서 MACD2_V207 목표가 0 → 100%로 바뀌는 날(2026-09-20)을 '어제'로 옮겨 사용
const LIVE={TRADING_ENABLED:'true',UPBIT_LIVE_ENABLED:'true',UPBIT_API_KEY:MOCK_KEY.key,UPBIT_API_SECRET:MOCK_KEY.secret,TRADING_HALT_FILE:'/nonexistent/coin-signal-halt'};
const LIMITS={total:'1000000',symbols:{BTC:'1000000'}};
function setup(env,mockOptions={}){
  const candles=shiftedCandles(LAST),mock=createUpbitMock({candles,...mockOptions}),store=new Store(':memory:');
  const controller=new Controller(store,{env,exchangeFactory:()=>new UpbitExchange({fetcher:mock.fetcher,env,spacing:0})});
  return {candles,mock,store,controller};
}
async function armed(env,mockOptions){
  const s=setup(env,mockOptions);
  await s.controller.automation('upbit',true);
  const quote=await s.controller.preview({exchange:'upbit',coin:'BTC',strategy:22,limits:LIMITS});
  await s.controller.arm(quote.id);
  return {...s,quote};
}
const posts=mock=>mock.state.writes.filter(w=>w.market);

test('V2.07 strategies are Upbit-spot only and decisions match the backtest signal engine',()=>{
  for(const id of [21,22,23])assert.equal(selection('upbit','BTC',id).symbol,'KRW-BTC');
  for(const ex of ['bitget','korbit'])assert.throws(()=>selection(ex,'BTC',22));
  assert.throws(()=>selection('upbit','BTC',4));
  const candles=shiftedCandles(LAST),now=candles.at(-1).timestamp+86400000+60000;
  const d=decide(candles,22,{now,initial:true});
  assert.equal(d.kind,'CONFIRMED');assert.equal(d.target,1);assert.equal(d.v207,'MACD2_V207');
  assert.equal(d.target,strategyTargets(candles,V207_ADOPTED.MACD2_V207).at(-1));
  const t=decide(candles,23,{now,initial:false});assert.ok(t.target>=0&&t.target<=1);
  assert.throws(()=>decide(candles,22,{now:now+3*86400000}),/오래되었습니다/);
});

test('default server settings never send orders: preview is read-only and automation stays OFF',async()=>{
  const {mock,controller}=setup({UPBIT_API_KEY:MOCK_KEY.key,UPBIT_API_SECRET:MOCK_KEY.secret,TRADING_HALT_FILE:'/nonexistent/coin-signal-halt'});
  const quote=await controller.preview({exchange:'upbit',coin:'BTC',strategy:22,limits:LIMITS});
  assert.equal(quote.decision.kind,'CONFIRMED');assert.ok(quote.orders.length===5&&quote.orders.every(o=>o.timeInForce==='ioc'&&o.side==='buy'));
  await assert.rejects(controller.automation('upbit',true),/꺼져 있습니다/);
  await assert.rejects(controller.arm(quote.id),/꺼져 있습니다/);
  await controller.tick();
  assert.equal(posts(mock).length,0);assert.ok(mock.state.calls.every(c=>c.startsWith('GET ')));
  assert.equal(controller.status('upbit').enabled,false);
});

test('armed V2.07 campaign sends capped limit IOC orders on the Upbit tick grid, each signed, then does not duplicate',async()=>{
  const env={...LIVE,RISK_MAX_ORDER_KRW:'50000'};
  const {mock,controller,store}=await armed(env);
  await controller.tick();
  const sent=posts(mock);
  assert.equal(sent.length,5);
  for(const o of sent){
    assert.equal(o.ord_type,'limit');assert.equal(o.time_in_force,'ioc');assert.equal(o.side,'bid');assert.equal(o.market,'KRW-BTC');
    assert.ok(D(o.volume).mul(o.price).lte(50000),'1회 주문 상한');
    assert.ok(D(o.price).mod(tickAt({ticks:KRW_TICKS},o.price)).isZero(),'호가 단위');
  }
  assert.equal(new Set(sent.map(o=>o.identifier)).size,5,'주문 식별자 중복 없음');
  assert.ok(mock.state.calls.every(c=>!c.includes('undefined')));
  const c=store.get('campaigns','upbit:BTC');assert.equal(c.status,'RUNNING');
  assert.equal(controller.status('upbit').risk.ordersToday,5);
  assert.ok(mock.state.btc>0&&mock.state.krw<1000000);
});

test('after a filled V2.07 rebalance the next ticks on the same bar send nothing more (duplicate guard)',async()=>{
  const {mock,controller,store}=await armed({...LIVE,RISK_MAX_ORDER_KRW:'300000'});
  await controller.tick();const first=posts(mock).length;assert.equal(first,5);
  await controller.tick();await controller.tick();
  assert.equal(posts(mock).length,first);
  assert.ok(['RESIDUAL','COMPLETED'].includes(store.get('campaigns','upbit:BTC').status));
  // A wrong secret is rejected by the mock's signature check: the executor never treats it as success.
  const bad={...LIVE,UPBIT_API_SECRET:'wrong'};const s=setup(bad);
  await assert.rejects(s.controller.preview({exchange:'upbit',coin:'BTC',strategy:22,limits:LIMITS}),/HTTP 401/);
});

test('daily order cap stops the campaign before exceeding the count',async()=>{
  const env={...LIVE,RISK_MAX_ORDER_KRW:'50000',RISK_MAX_DAILY_ORDERS:'7'};
  const {mock,controller,store}=await armed(env);
  await controller.tick();assert.equal(posts(mock).length,5);
  // 목표 100% 미달(상한으로 잘림) → 같은 봉 재시도 중 하루 7회에서 멈춤
  await controller.tick();
  assert.equal(posts(mock).length,7);
  const c=store.get('campaigns','upbit:BTC');assert.equal(c.status,'ERROR');assert.match(c.error,/하루 주문 횟수/);
  await controller.tick();assert.equal(posts(mock).length,7,'ERROR 상태에서는 신규 주문 없음');
});

test('daily loss stop blocks new buys and records an audit event',async()=>{
  const {mock,controller,store}=await armed(LIVE);
  store.put('riskday','upbit',{day:kstDay(Date.now()),startEquity:'2000000',at:Date.now()});
  await controller.tick();
  assert.equal(posts(mock).length,0);
  assert.match(store.get('campaigns','upbit:BTC').error,/당일 손실 한도/);
  assert.ok(store.all('audit').some(a=>a.type==='DAILY_LOSS_STOP'));
});

test('kill switch (env or HALT file) overrides every enable flag and blocks automation',async()=>{
  const {mock,controller,store}=await armed({...LIVE});
  controller.env.TRADING_KILL_SWITCH='true';
  assert.equal(controller.enabled('upbit'),false);
  await controller.tick();assert.equal(posts(mock).length,0);
  delete controller.env.TRADING_KILL_SWITCH;
  const dir=mkdtempSync(join(tmpdir(),'cs-halt-')),file=join(dir,'HALT');
  try{
    const env={...LIVE,TRADING_HALT_FILE:file};assert.equal(killSwitch(env),null);
    writeFileSync(file,'stop');assert.match(killSwitch(env),/HALT/);
    const s=setup(env);await assert.rejects(s.controller.automation('upbit',true),/킬스위치/);
  }finally{rmSync(dir,{recursive:true,force:true});}
  assert.notEqual(store.get('campaigns','upbit:BTC').status,'STOPPED');
});

test('external open orders hold the V2.07 path (no preview, no orders)',async()=>{
  const open={uuid:'ext-1',identifier:'external',side:'bid',price:'100000000',volume:'0.001',remaining:'0.001',executed:'0',executedValue:0,state:'wait'};
  const {mock,controller}=setup(LIVE,{openOrders:[open],krw:1000000});
  await assert.rejects(controller.preview({exchange:'upbit',coin:'BTC',strategy:22,limits:LIMITS}),/미체결/);
  assert.equal(posts(mock).length,0);
});

test('risk config only accepts safe values; capPlan never enlarges orders',()=>{
  assert.deepEqual((({haltFile,...r})=>r)(riskConfig({})),{maxOrderKrw:'200000',minOrderKrw:'5000',maxDailyOrders:20,dailyLossPct:5});
  assert.throws(()=>riskConfig({RISK_MIN_ORDER_KRW:'1000'}));assert.throws(()=>riskConfig({RISK_MAX_ORDER_KRW:'4000'}));
  assert.throws(()=>riskConfig({RISK_MAX_DAILY_ORDERS:'0'}));assert.throws(()=>riskConfig({RISK_DAILY_LOSS_PCT:'80'}));
  const meta={qtyStep:'0.00000001',minNotional:'5000'},plan={exchange:'upbit',orders:[{qty:'0.01',price:'100000000'},{qty:'0.0001',price:'100000000'}],reason:null};
  const capped=capPlan(plan,meta,riskConfig({RISK_MAX_ORDER_KRW:'300000'}));
  assert.equal(capped.orders[0].qty,'0.003');assert.equal(capped.orders[1].qty,'0.0001');assert.equal(capped.risk.capped,true);
  assert.equal(capPlan(plan,meta,riskConfig({RISK_MIN_ORDER_KRW:'20000'})).orders.length,0);
  assert.equal(capPlan({...plan,exchange:'bitget'},meta,riskConfig({})).orders[0].qty,'0.01');
});

test('one executor per Upbit account: PC launcher never runs Upbit and the standalone runner is not shipped',async()=>{
  for(const f of ['scripts/upbit-local-runner.mjs','trading/upbit-auto.mjs','trading/upbit-client.mjs'])assert.equal(existsSync(new URL('../'+f,import.meta.url)),false,f);
  const {createPcRuntime}=await import('../server/pc-runtime.mjs');
  const runtime=createPcRuntime({env:{...LIVE,TRADE_OPERATOR_TOKEN:'x'.repeat(40)},store:new Store(':memory:')});
  try{assert.equal(runtime.controller.serverEnabled('upbit'),false);}finally{await runtime.close();}
});
