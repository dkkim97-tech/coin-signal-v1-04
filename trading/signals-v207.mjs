// V2.07 공통 신호 엔진 (브라우저·Node 공용, 외부 의존 없음)
// - 백테스트(scripts/backtest-indicators.mjs)와 서버 실행기(server/controller.mjs → trading/decision.mjs)가 같은 코드를 씁니다.
// - 모든 신호는 '완성된 일봉 종가'에서 판정하고 다음 봉 시가에 체결한다고 가정합니다(미래 데이터 미사용).
import { nextState } from './research.mjs';

export const FEE = 0.0005;   // 업비트 KRW 수수료 0.05%
export const SLIP = 0.0008;  // 앱 기존 가정과 같은 슬리피지 0.08%

export function ema(a, n) {
  const out = Array(a.length).fill(null); let k = 2 / (n + 1), prev = null, sum = 0, cnt = 0;
  for (let i = 0; i < a.length; i++) {
    const v = a[i]; if (v == null || !Number.isFinite(v)) { out[i] = prev; continue; }
    if (prev === null) { sum += v; cnt++; if (cnt === n) { prev = sum / n; out[i] = prev; } continue; }
    prev = v * k + prev * (1 - k); out[i] = prev;
  }
  return out;
}
export function sma(a, n) { const out = Array(a.length).fill(null); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) out[i] = s / n; } return out; }
export function stdev(a, n) { const m = sma(a, n); return a.map((_, i) => { if (m[i] == null) return null; let s = 0; for (let j = i - n + 1; j <= i; j++) s += (a[j] - m[i]) ** 2; return Math.sqrt(s / n); }); }
export function rsi(c, n = 14) {
  const out = Array(c.length).fill(null); let g = 0, l = 0;
  for (let i = 1; i < c.length; i++) { const d = c[i] - c[i - 1];
    if (i <= n) { g += Math.max(d, 0) / n; l += Math.max(-d, 0) / n; if (i === n) out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); continue; }
    g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
  return out;
}
// Wilder ATR (터틀 N)
export function atrWilder(h, l, c, n = 20) {
  const out = Array(c.length).fill(null); let a = 0;
  for (let i = 1; i < c.length; i++) { const tr = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]));
    if (i <= n) { a += tr / n; if (i === n) out[i] = a; } else { a = (a * (n - 1) + tr) / n; out[i] = a; } }
  return out;
}
// 직전 L개 봉(당일 제외) 최고가/최저가
export function priorHigh(h, L) { return h.map((_, i) => i < L ? null : Math.max(...h.slice(i - L, i))); }
export function priorLow(l, L) { return l.map((_, i) => i < L ? null : Math.min(...l.slice(i - L, i))); }

export function series(candles) {
  return { t: candles.map((c) => c.timestamp), o: candles.map((c) => c.open), h: candles.map((c) => c.high), l: candles.map((c) => c.low), c: candles.map((c) => c.close), v: candles.map((c) => c.volume ?? 0) };
}

export function indicatorPack(candles) {
  const s = series(candles);
  const bbMid = sma(s.c, 20), bbSd = stdev(s.c, 20);
  return { ...s, sma100: sma(s.c, 100), sma200: sma(s.c, 200), ema200: ema(s.c, 200), rsi14: rsi(s.c, 14),
    bbMid, bbUp: bbMid.map((m, i) => m == null ? null : m + 2 * bbSd[i]), bbLow: bbMid.map((m, i) => m == null ? null : m - 2 * bbSd[i]),
    volSma20: sma(s.v, 20), atr14: atrWilder(s.h, s.l, s.c, 14), n20: atrWilder(s.h, s.l, s.c, 20) };
}

// MACD 1~5 목표 비중(앱 trading/research.mjs의 nextState 그대로 사용, 기간만 바꿀 수 있음)
export function macdTargets(candles, n, { fast, slow, signal = 9 } = {}) {
  fast = fast ?? (n >= 3 ? 18 : 12); slow = slow ?? (n >= 3 ? 39 : 26);
  const c = candles.map((x) => x.close), f = ema(c, fast), sl = ema(c, slow);
  const line = c.map((_, i) => f[i] == null || sl[i] == null ? null : f[i] - sl[i]);
  const sig = ema(line.map((v) => v), signal);
  const rs = rsi(c, 14);
  const rows = c.map((_, i) => ({ line: line[i] ?? NaN, signal: line[i] == null ? NaN : (sig[i] ?? NaN), histogram: line[i] == null || sig[i] == null ? NaN : line[i] - sig[i], rsi: rs[i] }));
  let st = { target: 0, armed: false, active: false, event: null }; const out = [];
  for (let i = 0; i < rows.length; i++) {
    // 앱 규칙: MACD 1은 첫 365일 동안 신호를 쓰지 않음
    if (n !== 1 || candles[i].timestamp - candles[0].timestamp >= 365 * 86400000) st = nextState(st, rows[i], rows[i - 1], n);
    out.push(st.target);
  }
  return out;
}

// 터틀 시스템(롱 전용). 유닛 크기 = 계좌의 risk(1%) / (N/종가), 최대 maxUnits, 0.5N마다 추가, 2N 손절, exitL일 저가 이탈 청산.
export function turtleTargets(candles, { entry = 20, exit = 10, skipAfterWin = entry === 20, failsafe = 55, risk = 0.01, maxUnits = 4, addStep = 0.5, stopMult = 2, maxExposure = 1 } = {}) {
  const s = series(candles), N = atrWilder(s.h, s.l, s.c, 20), HH = priorHigh(s.h, entry), LL = priorLow(s.l, exit), HF = priorHigh(s.h, failsafe);
  const out = Array(s.c.length).fill(0); let units = [], stop = 0, lastAdd = 0, lastWin = false;
  for (let i = 0; i < s.c.length; i++) {
    const c = s.c[i], n = N[i];
    if (units.length) {
      const avg = units.reduce((a, u) => a + u.px * u.frac, 0) / units.reduce((a, u) => a + u.frac, 0);
      if ((LL[i] != null && c < LL[i]) || c <= stop) { lastWin = c > avg; units = []; }
      else if (units.length < maxUnits && n && c >= lastAdd + addStep * n) { units.push({ px: c, frac: risk * c / n }); lastAdd = c; stop = c - stopMult * n; }
    } else if (n && HH[i] != null && c > HH[i]) {
      if (skipAfterWin && lastWin && !(HF[i] != null && c > HF[i])) { lastWin = false; }
      else { units = [{ px: c, frac: risk * c / n }]; lastAdd = c; stop = c - stopMult * n; }
    }
    out[i] = Math.min(maxExposure, units.reduce((a, u) => a + u.frac, 0));
  }
  return out;
}

// 보조지표 필터. kind: 'hard'(조건 거짓이면 롱 비중 0) / 'entry'(롱 비중을 늘릴 때만 조건 필요, 줄이는 쪽은 항상 허용)
export const FILTERS = {
  none: { label: '필터 없음', test: () => true },
  sma200: { label: '종가>SMA200', test: (p, i) => p.sma200[i] != null && p.c[i] > p.sma200[i] },
  sma100: { label: '종가>SMA100', test: (p, i) => p.sma100[i] != null && p.c[i] > p.sma100[i] },
  ema200: { label: '종가>EMA200', test: (p, i) => p.ema200[i] != null && p.c[i] > p.ema200[i] },
  rsi70: { label: 'RSI14<70', test: (p, i) => p.rsi14[i] != null && p.rsi14[i] < 70 },
  rsi50: { label: 'RSI14>50', test: (p, i) => p.rsi14[i] != null && p.rsi14[i] > 50 },
  vol: { label: '거래량>20일 평균', test: (p, i) => p.volSma20[i] != null && p.v[i] > p.volSma20[i] },
  bbMid: { label: '종가>볼린저 중심선', test: (p, i) => p.bbMid[i] != null && p.c[i] > p.bbMid[i] },
  bbNotUpper: { label: '종가<볼린저 상단', test: (p, i) => p.bbUp[i] != null && p.c[i] < p.bbUp[i] },
};
export function applyFilters(base, pack, spec = []) {
  // spec: [{f:'sma200',kind:'hard'}, {f:'vol',kind:'entry'}]
  if (!spec.length) return base.slice();
  const out = Array(base.length).fill(0);
  for (let i = 0; i < base.length; i++) {
    let b = base[i];
    const hard = spec.filter((s) => s.kind === 'hard').every((s) => FILTERS[s.f].test(pack, i));
    if (b > 0 && !hard) b = 0;
    const prev = i ? out[i - 1] : 0;
    if (b > 0 && b > prev) { const ok = spec.filter((s) => s.kind === 'entry').every((s) => FILTERS[s.f].test(pack, i)); out[i] = ok ? b : Math.min(prev, b); }
    else out[i] = b;
  }
  return out;
}
// 변동성 맞춤: 롱 비중을 늘리는 순간의 ATR14% 기준으로 비중을 줄임(목표 일간 변동 targetVol). 이후 목표가 바뀔 때까지 고정.
export function volScale(targets, pack, targetVol = 0.03) {
  const out = Array(targets.length).fill(0); let scale = 1;
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i], prevT = i ? targets[i - 1] : 0;
    if (t !== prevT) { const a = pack.atr14[i] && pack.c[i] ? pack.atr14[i] / pack.c[i] : null; scale = a ? Math.min(1, targetVol / a) : 1; }
    out[i] = t > 0 ? t * scale : t;
  }
  return out;
}

// 목표 비중 시뮬레이터: i봉 종가에 결정한 목표를 i+1봉 시가에 체결. 목표가 바뀔 때만 거래(수량 고정 보유).
// 음수 목표(MACD 4·5 숏)는 선물식 계산(펀딩비 미반영, 청산 미반영 → 결과는 참고용).
export function simulateTargets(candles, targets, { start = -Infinity, end = Infinity, fee = FEE, slip = SLIP } = {}) {
  let cash = 1, q = 0, peak = 1, mdd = 0, began = false, prevT = 0, trade = null, days = 0, expoDays = 0, turnover = 0;
  const trades = [], curve = [];
  const eq = (p) => cash + q * p;
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i]; if (c.timestamp < start || c.timestamp > end) continue;
    const t = targets[i - 1] ?? 0;
    if (!began) { began = true; prevT = 0; }
    if (t !== prevT) {
      const E = eq(c.open), desired = t * E / c.open, delta = desired - q;
      if (Math.abs(delta) > 1e-12) {
        const px = c.open * (1 + Math.sign(delta) * slip); const f = Math.abs(delta) * px * fee;
        cash -= delta * px + f; q += delta; turnover += Math.abs(delta) * px;
      }
      const wasFlat = prevT === 0, nowFlat = t === 0, flip = prevT * t < 0;
      if ((!wasFlat && (nowFlat || flip)) && trade) { trade.exit = c.timestamp; trade.ret = eq(c.open) / trade.eq0 - 1; trades.push(trade); trade = null; }
      if (!nowFlat && (wasFlat || flip)) trade = { entry: c.timestamp, side: t > 0 ? 'long' : 'short', eq0: (wasFlat || flip) ? eq(c.open) + (wasFlat ? 0 : 0) : eq(c.open) };
      prevT = t;
    }
    const E = eq(c.close); peak = Math.max(peak, E); mdd = Math.max(mdd, 1 - E / peak); days++; if (Math.abs(q) > 1e-12) expoDays++;
    curve.push([c.timestamp, E]);
    if (E <= 0) { cash = 0; q = 0; break; }
  }
  const last = curve.at(-1);
  if (trade && last) { trade.exit = last[0]; trade.ret = last[1] / trade.eq0 - 1; trade.open = true; trades.push(trade); }
  const final = last ? last[1] : 1, years = curve.length > 1 ? (curve.at(-1)[0] - curve[0][0]) / (365.25 * 86400000) : 0;
  const cagr = years > 0 && final > 0 ? final ** (1 / years) - 1 : null;
  const wins = trades.filter((x) => x.ret > 0).length;
  return { start: curve[0]?.[0] ?? null, end: last?.[0] ?? null, days, years, totalReturn: final - 1, cagr, mdd, calmar: cagr != null && mdd > 0 ? cagr / mdd : null,
    trades: trades.length, wins, winRate: trades.length ? wins / trades.length : null, avgTrade: trades.length ? trades.reduce((a, x) => a + x.ret, 0) / trades.length : null,
    exposure: days ? expoDays / days : 0, turnover, tradeList: trades };
}

// V2.07 채택 설정(백테스트 검증 구간 결과로 결정; scripts/backtest-indicators.mjs 출력 data/backtest/results-v207.json 참고)
export const V207_ADOPTED = Object.freeze({
  // 검증 구간(2024-01-01~) 채택 규칙을 통과한 개선안만 둡니다. MACD3 개선안은 MACD2 개선안과 같은 규칙(12/26 기간)이 되어 따로 두지 않습니다.
  MACD1_V207: { base: 'MACD1', filters: [{ f: 'vol', kind: 'entry' }], volTarget: 0.03 },
  MACD2_V207: { base: 'MACD2', filters: [{ f: 'rsi50', kind: 'entry' }], volTarget: 0.03 },
  TURTLE_S2_V207: { base: 'TURTLE_S2', volTarget: 0.04 },
});
export function strategyTargets(candles, def) {
  const pack = indicatorPack(candles);
  let base;
  if (def.base.startsWith('MACD')) base = macdTargets(candles, Number(def.base.slice(4)), def.params || {});
  else if (def.base === 'TURTLE_S1') base = turtleTargets(candles, { entry: 20, exit: 10, ...(def.params || {}) });
  else if (def.base === 'TURTLE_S2') base = turtleTargets(candles, { entry: 55, exit: 20, skipAfterWin: false, ...(def.params || {}) });
  else if (def.base === 'HOLD') base = candles.map(() => 1);
  else throw Error('unknown base ' + def.base);
  let t = applyFilters(base, pack, def.filters || []);
  if (def.volTarget) t = volScale(t, pack, def.volTarget);
  return t;
}
