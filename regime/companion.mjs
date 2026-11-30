// V2.08 · 국면 배지 옆에 함께 보여 줄 기존 신호(터틀 S2 55/20, MACD 2 목표 비중). 표시 전용, 주문 연결 없음.
import { turtleTargets, macdTargets } from '../trading/signals-v207.mjs';
import { REGIME } from './regime.mjs';
export function companionSignals(candles) {
  if (!Array.isArray(candles) || candles.length < 60) return { turtle: null, macd2: null };
  const t = turtleTargets(candles, { entry: 55, exit: 20, skipAfterWin: false }), now = t.at(-1), prev = t.at(-2) ?? 0;
  const turtle = now > 0 && prev <= 0 ? '터틀 매수' : now > prev ? '터틀 추가 매수' : now > 0 ? '터틀 보유' : prev > 0 ? '터틀 청산' : '터틀 관망';
  const m = macdTargets(candles, 2).at(-1);
  return { turtle, turtleTarget: now, macd2: m };
}
export function comboLabel(regime, companion) {
  const r = regime.regime === REGIME.NODATA ? REGIME.NODATA : !regime.confirmed ? '전환 중(미확정)' : regime.regime === REGIME.TREND && regime.direction ? `${regime.direction === '상승 추세' ? '상승' : regime.direction === '하락 추세' ? '하락' : ''}추세장` : regime.regime;
  return companion?.turtle ? `${r} + ${companion.turtle}` : r;
}
