// V2.07 리스크 한도(업비트 KRW 현물). 기존 안전장치(전체·종목 한도, 잔고 재조회, 미체결 동기화, 쓰기 재시도 금지)에 "더하는" 제한만 둡니다.
// 값은 실행 서버 환경변수로만 바꿀 수 있고, 잘못된 값이면 시작하지 않고 오류를 냅니다(완화 방향의 기본값 없음).
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {D,snap} from '../trading/policy.mjs';
const root=resolve(fileURLToPath(new URL('../',import.meta.url)));
export const RISK_DEFAULTS=Object.freeze({maxOrderKrw:'200000',maxDailyOrders:20,dailyLossPct:5,minOrderKrw:'5000',haltFile:'server/data/HALT'});
export const kstDay=ms=>new Date(ms+9*3600e3).toISOString().slice(0,10);
export function riskConfig(env=process.env) {
  const num=(k,d)=>env[k]==null||env[k]===''?d:env[k];
  const maxOrderKrw=D(num('RISK_MAX_ORDER_KRW',RISK_DEFAULTS.maxOrderKrw)),minOrderKrw=D(num('RISK_MIN_ORDER_KRW',RISK_DEFAULTS.minOrderKrw));
  const maxDailyOrders=Number(num('RISK_MAX_DAILY_ORDERS',RISK_DEFAULTS.maxDailyOrders)),dailyLossPct=Number(num('RISK_DAILY_LOSS_PCT',RISK_DEFAULTS.dailyLossPct));
  if(!minOrderKrw.isFinite()||minOrderKrw.lt(5000))throw Error('RISK_MIN_ORDER_KRW는 5,000원 이상이어야 합니다.');
  if(!maxOrderKrw.isFinite()||maxOrderKrw.lt(minOrderKrw)||maxOrderKrw.gt('1e10'))throw Error('RISK_MAX_ORDER_KRW는 최소 주문 금액 이상이어야 합니다.');
  if(!Number.isInteger(maxDailyOrders)||maxDailyOrders<1||maxDailyOrders>200)throw Error('RISK_MAX_DAILY_ORDERS는 1~200 정수여야 합니다.');
  if(!Number.isFinite(dailyLossPct)||dailyLossPct<=0||dailyLossPct>50)throw Error('RISK_DAILY_LOSS_PCT는 0 초과 50 이하여야 합니다.');
  const haltFile=resolve(root,env.TRADING_HALT_FILE||RISK_DEFAULTS.haltFile);
  return {maxOrderKrw:maxOrderKrw.toFixed(),minOrderKrw:minOrderKrw.toFixed(),maxDailyOrders,dailyLossPct,haltFile};
}
// 킬스위치: 환경변수 TRADING_KILL_SWITCH=true 또는 HALT 파일이 있으면 모든 거래소의 신규 주문을 막고, 다음 틱에 앱 미체결을 취소합니다.
export function killSwitch(env=process.env) {
  if(env.TRADING_KILL_SWITCH==='true')return 'TRADING_KILL_SWITCH=true';
  const file=resolve(root,env.TRADING_HALT_FILE||RISK_DEFAULTS.haltFile);
  return existsSync(file)?'HALT 파일: '+file:null;
}
// 1회 주문 상한: 각 분할 주문의 금액을 maxOrderKrw 이하로 "줄이기만" 합니다. 최소 주문 금액에 못 미치면 기존 규칙대로 주문을 만들지 않습니다.
export function capPlan(plan,meta,risk) {
  if(plan.exchange!=='upbit'||!plan.orders.length)return plan;
  const cap=D(risk.maxOrderKrw),min=D.max(meta.minNotional||0,risk.minOrderKrw);let capped=false;
  const orders=plan.orders.map(o=>{const value=D(o.qty).mul(o.price);if(value.lte(cap))return o;capped=true;return {...o,qty:snap(cap.div(o.price),meta.qtyStep).toFixed()};});
  const valid=orders.every(o=>D(o.qty).gt(0)&&D(o.qty).mul(o.price).gte(min));
  return {...plan,orders:valid?orders:[],risk:{maxOrderKrw:risk.maxOrderKrw,minOrderKrw:risk.minOrderKrw,capped},reason:valid?plan.reason:'V2.07 최소 주문 금액('+min.toFixed()+'원) 미만이라 주문을 만들지 않습니다.'};
}
