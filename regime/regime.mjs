// V2.08 · 시장 국면 판정(추세장 / 전환 구간 / 박스권). 순수 함수만 있습니다(네트워크·DOM·주문 없음).
// 입력: 확정 일봉 OHLC 배열(오래된 → 최근). 진행 중인 봉은 계산에서 빼고 pending 으로 따로 돌려줍니다.
export const DAY = 86400000;
export const MIN_BARS = 250;
export const REGIME = Object.freeze({ TREND: '추세장', TRANSITION: '전환 구간', RANGE: '박스권', NODATA: '데이터 부족' });
export const GUIDE = Object.freeze({
  [REGIME.TREND]: '추세지표로 방향을 정하고, 눌림목(RSI 40~50 부근)에서 분할 진입을 검토하세요.',
  [REGIME.TRANSITION]: '비중을 줄이고 돌파 방향이 확인될 때까지 기다리세요.',
  [REGIME.RANGE]: 'RSI·스토캐스틱 기준으로 박스 하단 매수와 상단 매도를 검토하고, 박스를 이탈하면 손절하세요.',
  [REGIME.NODATA]: '확정 일봉이 250개 이상 쌓이면 국면을 판정합니다.',
});
const LOOKBACK = 126, MACD_WINDOW = 20, ADX_START_WINDOW = 10, RSI_WINDOW = 20;

// ── 지표 ─────────────────────────────────────────────
export function ema(values, n) {
  const out = Array(values.length).fill(null); if (values.length < n) return out;
  let s = 0; for (let i = 0; i < n; i++) s += values[i];
  let prev = s / n; out[n - 1] = prev; const k = 2 / (n + 1);
  for (let i = n; i < values.length; i++) { prev = values[i] * k + prev * (1 - k); out[i] = prev; }
  return out;
}
export function sma(values, n) { const out = Array(values.length).fill(null); let s = 0; for (let i = 0; i < values.length; i++) { s += values[i]; if (i >= n) s -= values[i - n]; if (i >= n - 1) out[i] = s / n; } return out; }
// Wilder 평활: 첫 값은 n개 단순 평균(합), 이후 prev - prev/n + 현재
function wilderAvg(values, n, start) { const out = Array(values.length).fill(null); if (values.length < start + n) return out; let s = 0; for (let i = start; i < start + n; i++) s += values[i]; let prev = s / n; out[start + n - 1] = prev; for (let i = start + n; i < values.length; i++) { prev = (prev * (n - 1) + values[i]) / n; out[i] = prev; } return out; }
export function trueRange(h, l, c) { return h.map((_, i) => i === 0 ? h[0] - l[0] : Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]))); }
export function atr(h, l, c, n = 14) { return wilderAvg(trueRange(h, l, c), n, 1); }
export function adx(h, l, c, n = 14) {
  const len = c.length, tr = trueRange(h, l, c), pdm = Array(len).fill(0), mdm = Array(len).fill(0);
  for (let i = 1; i < len; i++) { const up = h[i] - h[i - 1], down = l[i - 1] - l[i]; pdm[i] = up > down && up > 0 ? up : 0; mdm[i] = down > up && down > 0 ? down : 0; }
  const sTr = wilderAvg(tr, n, 1), sP = wilderAvg(pdm, n, 1), sM = wilderAvg(mdm, n, 1);
  const plusDI = Array(len).fill(null), minusDI = Array(len).fill(null), dx = Array(len).fill(null);
  for (let i = 0; i < len; i++) if (sTr[i] != null && sTr[i] > 0) { plusDI[i] = 100 * sP[i] / sTr[i]; minusDI[i] = 100 * sM[i] / sTr[i]; const sum = plusDI[i] + minusDI[i]; dx[i] = sum > 0 ? 100 * Math.abs(plusDI[i] - minusDI[i]) / sum : 0; }
  const first = dx.findIndex((v) => v != null), adxOut = first < 0 ? Array(len).fill(null) : wilderAvg(dx.map((v) => v ?? 0), n, first);
  return { adx: adxOut, plusDI, minusDI };
}
export function rsi(c, n = 14) {
  const out = Array(c.length).fill(null); if (c.length <= n) return out;
  let g = 0, d = 0; for (let i = 1; i <= n; i++) { const x = c[i] - c[i - 1]; if (x > 0) g += x; else d -= x; }
  g /= n; d /= n; out[n] = d === 0 ? 100 : 100 - 100 / (1 + g / d);
  for (let i = n + 1; i < c.length; i++) { const x = c[i] - c[i - 1]; g = (g * (n - 1) + Math.max(x, 0)) / n; d = (d * (n - 1) + Math.max(-x, 0)) / n; out[i] = d === 0 ? 100 : 100 - 100 / (1 + g / d); }
  return out;
}
export function macd(c, fast = 12, slow = 26, signal = 9) {
  const f = ema(c, fast), s = ema(c, slow), line = c.map((_, i) => f[i] == null || s[i] == null ? null : f[i] - s[i]);
  const first = line.findIndex((v) => v != null), sig = Array(c.length).fill(null);
  if (first >= 0) { const e = ema(line.slice(first), signal); e.forEach((v, j) => { sig[first + j] = v; }); }
  return { line, signal: sig, histogram: line.map((v, i) => v == null || sig[i] == null ? null : v - sig[i]) };
}
export function bollinger(c, n = 20, k = 2) {
  const mid = sma(c, n), upper = Array(c.length).fill(null), lower = Array(c.length).fill(null), width = Array(c.length).fill(null);
  for (let i = n - 1; i < c.length; i++) { let s = 0; for (let j = i - n + 1; j <= i; j++) s += (c[j] - mid[i]) ** 2; const sd = Math.sqrt(s / n); upper[i] = mid[i] + k * sd; lower[i] = mid[i] - k * sd; width[i] = mid[i] ? (upper[i] - lower[i]) / mid[i] : null; }
  return { mid, upper, lower, width };
}
const mid = (h, l, i, n) => { if (i < n - 1) return null; let hi = -Infinity, lo = Infinity; for (let j = i - n + 1; j <= i; j++) { if (h[j] > hi) hi = h[j]; if (l[j] < lo) lo = l[j]; } return (hi + lo) / 2; };
// 일목균형표: 선행스팬 A·B를 26봉 앞으로 옮기므로, i봉의 구름 = i-26봉에서 계산한 A·B
export function ichimoku(h, l, { tenkan = 9, kijun = 26, spanB = 52, shift = 26 } = {}) {
  const len = h.length, conv = [], base = [], a = [], b = [], top = Array(len).fill(null), bottom = Array(len).fill(null);
  for (let i = 0; i < len; i++) { conv[i] = mid(h, l, i, tenkan); base[i] = mid(h, l, i, kijun); a[i] = conv[i] == null || base[i] == null ? null : (conv[i] + base[i]) / 2; b[i] = mid(h, l, i, spanB); }
  for (let i = shift; i < len; i++) { const A = a[i - shift], B = b[i - shift]; if (A != null && B != null) { top[i] = Math.max(A, B); bottom[i] = Math.min(A, B); } }
  return { conversion: conv, base, spanA: a, spanB: b, cloudTop: top, cloudBottom: bottom };
}

// ── 국면 계산 ─────────────────────────────────────────
const num = (v) => Number(v);
function clean(ohlc, now) {
  const rows = (Array.isArray(ohlc) ? ohlc : []).map((r) => Array.isArray(r) ? { timestamp: typeof r[0] === 'string' ? Date.parse(r[0] + 'T00:00:00Z') : num(r[0]), open: num(r[1]), high: num(r[2]), low: num(r[3]), close: num(r[4]) } : { timestamp: typeof r?.timestamp === 'string' ? Date.parse(r.timestamp) : num(r?.timestamp ?? r?.time), open: num(r?.open), high: num(r?.high), low: num(r?.low), close: num(r?.close), complete: r?.complete ?? r?.closed });
  const valid = rows.filter((r) => [r.timestamp, r.open, r.high, r.low, r.close].every(Number.isFinite) && r.low > 0 && r.high >= r.low).sort((a, b) => a.timestamp - b.timestamp);
  const dedup = valid.filter((r, i, a) => !i || r.timestamp !== a[i - 1].timestamp);
  const done = [], pending = [];
  for (const r of dedup) (r.complete === false || (Number.isFinite(now) && r.timestamp + DAY > now) ? pending : done).push(r);
  return { done, pending: pending.at(-1) || null };
}
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const regimeOf = (score) => score >= 4 ? REGIME.TREND : score >= 2 ? REGIME.TRANSITION : REGIME.RANGE;
function percentRank(arr, v) { const xs = arr.filter((x) => x != null); if (!xs.length) return null; return 100 * xs.filter((x) => x <= v).length / xs.length; }
function median(arr) { const xs = arr.filter((x) => x != null).sort((a, b) => a - b); if (!xs.length) return null; const m = xs.length >> 1; return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2; }

// 모든 봉의 지표·점수를 한 번에 계산(타임라인·백테스트용)
// emaGapAtr: EMA 정렬로 인정할 최소 간격(|EMA20−EMA121| ≥ emaGapAtr × ATR14). 0이면 명세 그대로(순서만 비교).
export const DEFAULTS = Object.freeze({ emaGapAtr: 1 });
export function regimeSeries(ohlc, { now, emaGapAtr = DEFAULTS.emaGapAtr } = {}) {
  const { done, pending } = clean(ohlc, now);
  const h = done.map((r) => r.high), l = done.map((r) => r.low), c = done.map((r) => r.close), t = done.map((r) => r.timestamp);
  const ind = { ...adx(h, l, c, 14), ema20: ema(c, 20), ema60: ema(c, 60), ema121: ema(c, 121), ...ichimoku(h, l), bb: bollinger(c, 20, 2), atr14: atr(h, l, c, 14), macd: macd(c, 12, 26, 9), rsi14: rsi(c, 14) };
  const raw = c.map((close, i) => {
    const widths = ind.bb.width.slice(Math.max(0, i - LOOKBACK + 1), i + 1);
    const ready = ind.adx[i] != null && ind.ema121[i] != null && ind.cloudTop[i] != null && ind.bb.width[i] != null && widths.filter((x) => x != null).length >= LOOKBACK && ind.macd.line[i - MACD_WINDOW] != null;
    if (!ready) return null;
    const gapOk = Math.abs(ind.ema20[i] - ind.ema121[i]) >= emaGapAtr * (ind.atr14[i] ?? 0);
    const emaUp = gapOk && ind.ema20[i] > ind.ema60[i] && ind.ema60[i] > ind.ema121[i], emaDown = gapOk && ind.ema20[i] < ind.ema60[i] && ind.ema60[i] < ind.ema121[i];
    const orderOnly = ind.ema20[i] > ind.ema60[i] && ind.ema60[i] > ind.ema121[i] ? '정배열' : ind.ema20[i] < ind.ema60[i] && ind.ema60[i] < ind.ema121[i] ? '역배열' : null;
    const above = close > ind.cloudTop[i], below = close < ind.cloudBottom[i];
    const widthMedian = median(widths), widthPct = percentRank(widths, ind.bb.width[i]);
    let lastCross = null; for (let j = i; j >= 1 && ind.macd.line[j - 1] != null; j--) { if (Math.sign(ind.macd.line[j]) !== Math.sign(ind.macd.line[j - 1]) && ind.macd.line[j] !== 0) { lastCross = j; break; } }
    const noCross = lastCross == null || i - lastCross >= MACD_WINDOW;
    const checks = [
      { key: 'adx', label: 'ADX(14) 25 이상', pass: ind.adx[i] >= 25, value: ind.adx[i] },
      { key: 'ema', label: 'EMA 20·60·121 정렬', pass: emaUp || emaDown, value: { ema20: ind.ema20[i], ema60: ind.ema60[i], ema121: ind.ema121[i], order: emaUp ? '정배열(20>60>121)' : emaDown ? '역배열(20<60<121)' : orderOnly ? orderOnly + '이지만 간격 좁음(ATR 기준 미달)' : '혼조', gapAtr: ind.atr14[i] ? Math.abs(ind.ema20[i] - ind.ema121[i]) / ind.atr14[i] : null, minGapAtr: emaGapAtr } },
      { key: 'cloud', label: '종가가 일목 구름 밖', pass: above || below, value: { position: above ? '구름 위' : below ? '구름 아래' : '구름 안', top: ind.cloudTop[i], bottom: ind.cloudBottom[i], close } },
      { key: 'bbWidth', label: '볼린저 폭 > 최근 126봉 중간값', pass: ind.bb.width[i] > widthMedian, value: { width: ind.bb.width[i], median: widthMedian, percentile: widthPct } },
      { key: 'macd', label: '최근 20봉 MACD 0선 교차 없음', pass: noCross, value: { lastCross: lastCross == null ? null : iso(t[lastCross]), barsAgo: lastCross == null ? null : i - lastCross, line: ind.macd.line[i] } },
    ];
    const score = checks.filter((x) => x.pass).length;
    const emaDir = emaUp ? 1 : emaDown ? -1 : 0, diDir = ind.plusDI[i] > ind.minusDI[i] ? 1 : ind.plusDI[i] < ind.minusDI[i] ? -1 : 0, vote = emaDir + diDir;
    return { i, timestamp: t[i], close, score, regime: regimeOf(score), vote, checks, widthPct };
  });
  // 확정 규칙: 같은 국면이 종가 기준 2일 연속 나와야 국면을 바꿉니다.
  let state = null; const rows = [];
  for (let i = 0; i < raw.length; i++) {
    const r = raw[i]; if (!r) { rows.push(null); continue; }
    const prev = raw[i - 1];
    if (state == null) state = prev ? (prev.regime === r.regime ? r.regime : null) : null;
    else if (r.regime !== state && prev && prev.regime === r.regime) state = r.regime;
    rows.push({ ...r, state, confirmed: state != null && state === r.regime });
  }
  return { candles: done, pending, ind, rows };
}

function directionOf(row, regime) {
  if (regime !== REGIME.TREND) return null;
  return row.vote > 0 ? '상승 추세' : row.vote < 0 ? '하락 추세' : '방향 혼조';
}
function warningsAt(series, i) {
  const out = [], { ind, rows } = series, a = ind.adx;
  if (a[i] > 25) { for (let j = Math.max(0, i - ADX_START_WINDOW); j < i; j++) if (a[j] != null && a[j] < 20) { out.push({ key: 'adxStart', text: '추세 시작 가능', detail: `ADX가 최근 ${ADX_START_WINDOW}봉 안에 20 아래에서 ${a[i].toFixed(1)}로 상승` }); break; } }
  const pct = rows[i]?.widthPct; if (pct != null && pct <= 20) out.push({ key: 'squeeze', text: '변동성 축소, 돌파 대기', detail: `볼린저 폭이 최근 126봉 중 하위 ${pct.toFixed(0)}%` });
  const r = ind.rsi14.slice(Math.max(0, i - RSI_WINDOW + 1), i + 1).filter((x) => x != null);
  if (r.length >= RSI_WINDOW) {
    const lo = Math.min(...r), hi = Math.max(...r);
    if (lo >= 40 && hi <= 80 && hi > 60) out.push({ key: 'rsiTrendUp', text: 'RSI 40~80 유지: 상승 추세 참고', detail: `최근 ${RSI_WINDOW}봉 RSI ${lo.toFixed(0)}~${hi.toFixed(0)}`, reference: true });
    else if (lo >= 20 && hi <= 60 && lo < 40) out.push({ key: 'rsiTrendDown', text: 'RSI 20~60 유지: 하락 추세 참고', detail: `최근 ${RSI_WINDOW}봉 RSI ${lo.toFixed(0)}~${hi.toFixed(0)}`, reference: true });
    else if (lo >= 30 && hi <= 70) out.push({ key: 'rsiRange', text: 'RSI 30~70 왕복: 박스권 참고', detail: `최근 ${RSI_WINDOW}봉 RSI ${lo.toFixed(0)}~${hi.toFixed(0)}`, reference: true });
  }
  return out;
}
function summarize(series, i) {
  const row = series.rows[i], regime = row.state ?? row.regime, confirmed = row.confirmed;
  const direction = directionOf(row, regime);
  const name = regime === REGIME.TREND && direction ? `${regime}(${direction})` : regime;
  return {
    score: row.score, regime, rawRegime: row.regime, direction, confirmed,
    label: confirmed ? name : `전환 중(미확정) · 오늘 점수 ${row.score}점 → ${row.regime} 후보`,
    guide: confirmed ? GUIDE[regime] : GUIDE[REGIME.TRANSITION],
    checks: row.checks, warnings: warningsAt(series, i),
    asOf: iso(row.timestamp), basis: '종가 기준', close: row.close,
    extras: { atr14: series.ind.atr14[i], rsi14: series.ind.rsi14[i], plusDI: series.ind.plusDI[i], minusDI: series.ind.minusDI[i] },
  };
}

// calcRegime(ohlc[], {now}) → { score, regime, direction, confirmed, checks[], warnings[], asOf, ... }
// 데이터가 부족하거나 형식이 잘못되어도 오류를 내지 않고 regime="데이터 부족"을 돌려줍니다.
export function calcRegime(ohlc, options = {}) {
  try {
    const series = regimeSeries(ohlc, options), n = series.candles.length;
    const pending = series.pending ? { date: iso(series.pending.timestamp), close: series.pending.close, label: '미확정(진행 중인 봉, 계산 제외)' } : null;
    const last = series.rows.at(-1);
    if (n < MIN_BARS || !last) return { score: null, regime: REGIME.NODATA, rawRegime: REGIME.NODATA, direction: null, confirmed: false, label: REGIME.NODATA, guide: GUIDE[REGIME.NODATA], checks: [], warnings: [], asOf: n ? iso(series.candles.at(-1).timestamp) : null, basis: '종가 기준', bars: n, minBars: MIN_BARS, pending, timeline: [] };
    const timeline = series.rows.slice(-(options.timelineDays ?? 60)).filter(Boolean).map((r) => ({ date: iso(r.timestamp), score: r.score, regime: r.state ?? r.regime, raw: r.regime, confirmed: r.confirmed, close: r.close }));
    return { ...summarize(series, series.rows.length - 1), bars: n, pending, timeline };
  } catch (error) {
    return { score: null, regime: REGIME.NODATA, rawRegime: REGIME.NODATA, direction: null, confirmed: false, label: REGIME.NODATA, guide: GUIDE[REGIME.NODATA], checks: [], warnings: [], asOf: null, basis: '종가 기준', bars: 0, pending: null, timeline: [], error: String(error?.message || error) };
  }
}
