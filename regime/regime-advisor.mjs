// V2.09 · 개선안 A (국면 연동) 권장 비중 계산. 순수 함수만 있습니다(네트워크·DOM·주문 없음).
// 기존 MACD 2 V2.07 신호(trading/signals-v207.mjs)는 읽기만 하고 바꾸지 않습니다.
// 규칙(5년 백테스트 coinsignal-backtest-5y/backtest-5y.mjs 의 regimeAdjusted 와 동일):
//   추세장(확정 4~5점)            → 원래 비중 100%
//   전환 구간(확정 2~3점)·미확정   → 원래 비중 50%
//   박스권(확정 0~1점)            → 신규 진입 보류(0%). 이미 보유 중이면 직전 비중 비율을 유지
import { regimeSeries, REGIME, DAY } from './regime.mjs';
import { strategyTargets, V207_ADOPTED } from '../trading/signals-v207.mjs';

export const ADVISOR_VERSION = 'A-v1';
export const MULTIPLIER = Object.freeze({ TREND: 1, TRANSITION: 0.5, RANGE: 0, UNKNOWN: 0.5 });

// 봉별 확정 국면(state). 확정 전이면 null.
export function confirmedRegimes(candles, { now } = {}) {
  const rs = regimeSeries(candles, { now });
  const byTs = new Map(rs.candles.map((c, i) => [c.timestamp, i]));
  return candles.map((c) => { const k = byTs.get(c.timestamp); const r = k == null ? null : rs.rows[k]; return r ? (r.state ?? null) : null; });
}

export function regimeMultiplier(regime) {
  if (regime === REGIME.TREND) return MULTIPLIER.TREND;
  if (regime === REGIME.RANGE) return MULTIPLIER.RANGE;
  return MULTIPLIER.TRANSITION; // 전환 구간 또는 미확정(null)
}

// base: 봉별 원래 목표 비중, regimes: 봉별 확정 국면(null = 미확정)
export function regimeAdjustedTargets(base, regimes) {
  const out = Array(base.length).fill(0);
  for (let i = 0; i < base.length; i++) {
    const b = base[i], prevB = i ? base[i - 1] : 0, prev = i ? out[i - 1] : 0, g = regimes[i];
    if (b <= 0) { out[i] = b; continue; }
    if (g === REGIME.TREND) out[i] = b;
    else if (g === REGIME.RANGE) { if (prevB <= 0 || prev <= 0) out[i] = 0; else out[i] = b > prevB ? Math.min(prev, b) : b * (prev / prevB); }
    else out[i] = b * 0.5;
  }
  return out;
}

const pct = (v) => Math.round(v * 1000) / 10;
const EPS = 1e-9;

export function mockSignal(base, basePrev, a, aPrev, regime) {
  if (base <= EPS) return aPrev > EPS ? '청산(기존 신호 청산)' : '관망';
  if (regime === REGIME.RANGE) {
    if (a <= EPS) return aPrev > EPS ? '보유 유지 불가 · 정리' : '신규 진입 보류(박스권)';
    return a > aPrev + EPS ? '보유 유지(박스권 · 추가 매수 보류)' : '보유 유지(박스권)';
  }
  if (a > aPrev + EPS) return aPrev <= EPS ? '모의 매수' : '모의 추가 매수';
  if (a < aPrev - EPS) return '모의 비중 축소';
  return '보유 유지';
}

// adviseA(candles, {now}) → 최신 확정 일봉 기준 비교 결과
export function adviseA(candles, { now } = {}) {
  try {
    const done = (Array.isArray(candles) ? candles : []).filter((c) => c && Number.isFinite(c.timestamp) && !(Number.isFinite(now) && c.timestamp + DAY > now));
    if (done.length < 250) return { ok: false, reason: '확정 일봉 250개 이상 필요', bars: done.length };
    const base = strategyTargets(done, V207_ADOPTED.MACD2_V207);
    const regimes = confirmedRegimes(done, { now });
    const adj = regimeAdjustedTargets(base, regimes);
    const i = done.length - 1, g = regimes[i];
    const b = base[i] ?? 0, bPrev = base[i - 1] ?? 0, a = adj[i] ?? 0, aPrev = adj[i - 1] ?? 0;
    const mult = regimeMultiplier(g);
    return {
      ok: true, advisor: ADVISOR_VERSION,
      asOf: new Date(done[i].timestamp).toISOString().slice(0, 10), close: done[i].close,
      regime: g ?? '미확정', regimeConfirmed: g != null, multiplier: mult,
      base: { target: b, prev: bPrev, pct: pct(b), label: b > EPS ? (b > bPrev + EPS ? '매수/추가' : b < bPrev - EPS ? '비중 축소' : '보유') : '관망/청산' },
      advisorA: { target: a, prev: aPrev, pct: pct(a) },
      signal: mockSignal(b, bPrev, a, aPrev, g),
      series: { base, advisorA: adj, regimes },
    };
  } catch (error) {
    return { ok: false, reason: String(error?.message || error) };
  }
}
