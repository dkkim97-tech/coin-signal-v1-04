import {prepare} from './research.mjs';
import {DAY} from './policy.mjs';
import {STRATEGIES} from './strategies.mjs';
import {strategyTargets,V207_ADOPTED} from './signals-v207.mjs';
// V2.07 채택안: 완성 일봉 종가 기준 목표 비중. D-5·80% 선행(PRE) 주문은 쓰지 않고, 목표가 바뀐 날만 CONFIRMED(지정가 IOC)로 실행합니다.
export function decideV207(candles,strategy,{now=Date.now(),initial=false}={}) {
  const def=V207_ADOPTED[STRATEGIES[strategy].v207];if(!def)throw Error('V2.07 전략 정의 없음');
  const targets=strategyTargets(candles,def),round=x=>Math.round(Math.max(0,Math.min(1,x))*10000)/10000;
  const target=round(targets.at(-1)),prior=round(targets.at(-2)??0),last=candles.at(-1);
  const highs=candles.slice(-15).map(c=>c.high-c.low),adr=highs.reduce((a,b)=>a+b,0)/highs.length;
  const changed=target!==prior,kind=changed?'CONFIRMED':initial?'INITIAL':'WAIT';
  return {kind,target,event:changed?'V207:'+strategy+':'+last.timestamp:null,day:null,probability:null,sample:0,anchor:last.close,adr,bar:last.timestamp,due:null,v207:STRATEGIES[strategy].v207,explanation:kind==='WAIT'?'V2.07 목표 비중 변화 대기':'V2.07 채택안 목표 비중 '+(target*100).toFixed(1)+'% 적용',dataStart:candles[0].timestamp};
}
export function decide(candles,strategy,{now=Date.now(),initial=false}={}) {
  if(candles.length<400)throw Error('완성된 일봉이 400개 이상 필요합니다.');
  const last=candles.at(-1);
  if(last.timestamp+DAY>now||now-(last.timestamp+DAY)>DAY+300000)throw Error('최근 완성 일봉이 누락되었거나 오래되었습니다.');
  if(candles.slice(-200).some((c,i,a)=>i&&c.timestamp-a[i-1].timestamp!==DAY))throw Error('최근 일봉에 빈 구간이 있어 신호 실행을 중지합니다.');
  if(STRATEGIES[strategy]?.v207)return decideV207(candles,strategy,{now,initial});
  const p=prepare(candles,strategy,{latestOnly:true}),r=p.rows.at(-1),state=p.states.at(-1),prediction=p.predictions.at(-1);
  const kind=state.event?'CONFIRMED':prediction?.eligible?'PRE':initial?'INITIAL':'WAIT';
  return {kind,target:kind==='PRE'?prediction.target:state.target,event:kind==='PRE'?prediction.key:state.event,day:prediction?.day??null,probability:prediction?.probability??null,sample:prediction?.sample??0,anchor:r.close,adr:r.adr,bar:r.timestamp,due:prediction?r.timestamp+(prediction.day+1)*DAY:null,explanation:kind==='WAIT'?'확정 신호 또는 D−5·80% 조건 대기':kind==='PRE'?'과거 유사 사례의 5일 내 사건 발생률 ≥80%':'확정된 목표 비중 적용',dataStart:candles[0].timestamp};
}
