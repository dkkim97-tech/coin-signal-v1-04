export const STRATEGIES = Object.freeze({
  1:{name:'MACD 1',targets:[0,.4],maxExposure:1},
  2:{name:'MACD 2',targets:[0,.5,1],maxExposure:1},
  3:{name:'MACD 3',targets:[0,.5,1],maxExposure:1},
  4:{name:'MACD 4',targets:[-1,.5,1],maxExposure:1},
  5:{name:'MACD 5',targets:[-2,.5,2],maxExposure:2},
  // V2.07 채택안(업비트 현물 전용). 목표 비중이 변동성(ATR14%)에 따라 0~1 사이 연속값입니다.
  // 정의: trading/signals-v207.mjs V207_ADOPTED · 근거: docs/backtest-v207.md, data/backtest/results-v207.json
  21:{name:'MACD 1 V2.07',v207:'MACD1_V207',continuous:true,targets:[0,1],maxExposure:1,exchanges:['upbit']},
  22:{name:'MACD 2 V2.07',v207:'MACD2_V207',continuous:true,targets:[0,1],maxExposure:1,exchanges:['upbit']},
  23:{name:'터틀 S2 V2.07',v207:'TURTLE_S2_V207',continuous:true,targets:[0,1],maxExposure:1,exchanges:['upbit']},
});
export const V207_STRATEGY_IDS = Object.freeze([21,22,23]);
export function regimeTarget(n,line,histogram){
  if(n===5)return line>=0?(histogram>=0?2:.5):(histogram>=0?.5:-2);
  return line>=0?(histogram>=0?1:.5):(histogram>=0?.5:n>=4?-1:0);
}
