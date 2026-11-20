#!/usr/bin/env node
// V2.07 보조지표 백테스트: 학습(2018-05-01~2023-12-31)에서 후보를 고르고, 검증(2024-01-01~자료 끝)에서 채택 여부를 판단.
// 입력: data/backtest/KRW-*.json (scripts/fetch-upbit-daily.mjs 로 받은 업비트 공개 일봉)
// 출력: data/backtest/results-v207.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { strategyTargets, simulateTargets } from '../trading/signals-v207.mjs';
import { prepare, simulate } from '../trading/research.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, '..', 'data', 'backtest');
const COINS = ['BTC', 'ETH', 'XRP', 'LINK', 'XLM', 'UNI', 'ONDO'];
const DAY = 86400000, WARMUP = 200;
const TRAIN = [Date.parse('2018-05-01'), Date.parse('2023-12-31')];
const VALID = [Date.parse('2024-01-01'), Infinity];

const data = {};
for (const coin of COINS) {
  const raw = JSON.parse(fs.readFileSync(path.join(dir, `KRW-${coin}.json`), 'utf8'));
  data[coin] = { last: raw.last, candles: raw.candles.map(([d, o, h, l, c, v]) => ({ timestamp: Date.parse(d), open: o, high: h, low: l, close: c, volume: v })) };
}
const windowFor = (coin, [a, b]) => { const first = data[coin].candles[0].timestamp + WARMUP * DAY; const s = Math.max(a, first); return s < b && s < data[coin].candles.at(-1).timestamp - 90 * DAY ? [s, b] : null; };

const FILTER_SETS = [
  [], [{ f: 'sma200', kind: 'hard' }], [{ f: 'sma100', kind: 'hard' }], [{ f: 'ema200', kind: 'hard' }], [{ f: 'sma200', kind: 'entry' }],
  [{ f: 'rsi70', kind: 'entry' }], [{ f: 'rsi50', kind: 'entry' }], [{ f: 'vol', kind: 'entry' }], [{ f: 'bbMid', kind: 'entry' }], [{ f: 'bbNotUpper', kind: 'entry' }],
  [{ f: 'sma200', kind: 'hard' }, { f: 'vol', kind: 'entry' }], [{ f: 'sma200', kind: 'hard' }, { f: 'rsi70', kind: 'entry' }],
  [{ f: 'sma200', kind: 'hard' }, { f: 'bbMid', kind: 'entry' }], [{ f: 'ema200', kind: 'hard' }, { f: 'vol', kind: 'entry' }],
];
const VOLS = [0, 0.03, 0.04];
const BASES = {
  MACD1: [{}, { fast: 8, slow: 21 }, { fast: 18, slow: 39 }, { fast: 24, slow: 52 }],
  MACD2: [{}, { fast: 8, slow: 21 }, { fast: 18, slow: 39 }, { fast: 24, slow: 52 }],
  MACD3: [{}, { fast: 8, slow: 21 }, { fast: 12, slow: 26 }, { fast: 24, slow: 52 }],
  MACD4: [{}, { fast: 8, slow: 21 }, { fast: 12, slow: 26 }, { fast: 24, slow: 52 }],
  MACD5: [{}, { fast: 8, slow: 21 }, { fast: 12, slow: 26 }, { fast: 24, slow: 52 }],
  TURTLE_S1: [{}, { exit: 15 }, { entry: 30, exit: 15 }],
  TURTLE_S2: [{}, { entry: 40 }, { entry: 70 }, { exit: 30 }, { entry: 40, exit: 30 }],
};
const label = (d) => [d.base, Object.keys(d.params || {}).length ? JSON.stringify(d.params).replace(/"/g, '') : '', ...(d.filters || []).map((f) => `${f.f}${f.kind === 'hard' ? '(상시)' : '(진입)'}`), d.volTarget ? `변동성${d.volTarget * 100}%` : ''].filter(Boolean).join(' · ');
const median = (a) => { const x = a.filter((v) => v != null && Number.isFinite(v)).sort((p, q) => p - q); if (!x.length) return null; const m = x.length >> 1; return x.length % 2 ? x[m] : (x[m - 1] + x[m]) / 2; };
const slim = (r) => r && ({ start: new Date(r.start).toISOString().slice(0, 10), end: new Date(r.end).toISOString().slice(0, 10), totalReturn: r.totalReturn, cagr: r.cagr, mdd: r.mdd, calmar: r.calmar, trades: r.trades, winRate: r.winRate, avgTrade: r.avgTrade, exposure: r.exposure });

function evalDef(def, win) {
  const out = {};
  for (const coin of COINS) {
    const w = windowFor(coin, win); if (!w) continue;
    const t = strategyTargets(data[coin].candles, def);
    out[coin] = simulateTargets(data[coin].candles, t, { start: w[0], end: w[1] });
  }
  return out;
}
const summary = (res) => { const v = Object.values(res); return { coins: v.length, medCalmar: median(v.map((r) => r.calmar ?? (r.cagr ?? 0) / 1)), medCagr: median(v.map((r) => r.cagr)), medReturn: median(v.map((r) => r.totalReturn)), medMdd: median(v.map((r) => r.mdd)), medWin: median(v.map((r) => r.winRate)), medTrades: median(v.map((r) => r.trades)) }; };

const t0 = Date.now();
const results = { generatedAtKST: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') + ' KST', dataLast: Object.fromEntries(COINS.map((c) => [c, data[c].last])),
  windows: { train: '2018-05-01 ~ 2023-12-31', valid: '2024-01-01 ~ ' + data.BTC.last, warmupDays: WARMUP },
  costs: { feePct: 0.05, slipPct: 0.08, fill: '종가 판정 → 다음 봉 시가 체결', shorts: 'MACD4·5 숏은 선물식 계산, 펀딩비·청산 미반영' },
  rule: { select: '트랙 A: 학습 코인 80% 이상에서 칼마(CAGR/MDD) 개선 → 학습 칼마 중앙값 최대. 트랙 B: 학습 코인 80% 이상에서 적중률 개선·적중률 중앙값 +5%p 이상·칼마 중앙값 기준 이상 → 학습 적중률 중앙값 최대. 공통: 코인 중앙 거래 수 ≥5', adopt: '검증 구간에서 ① 칼마 중앙값이 기준보다 높고 ② 7개 중 과반 코인에서 칼마가 기준 이상 ③ 적중률 중앙값이 기준보다 5%p 넘게 낮지 않을 때만 채택' },
  strategies: {} };
let tested = 0;
for (const [base, paramsList] of Object.entries(BASES)) {
  const baseline = { base };
  const bTrain = evalDef(baseline, TRAIN), bValid = evalDef(baseline, VALID);
  const cands = [];
  const bTrainCoins = Object.keys(bTrain);
  for (const params of paramsList) for (const filters of FILTER_SETS) for (const volTarget of VOLS) {
    const def = { base, params, filters, volTarget }; tested++;
    if (!Object.keys(params).length && !filters.length && !volTarget) continue; // 기준 자신은 후보에서 제외
    const tr = evalDef(def, TRAIN), s = summary(tr);
    if (s.medTrades < 5) continue;
    const beatCalmar = bTrainCoins.filter((k) => (tr[k].calmar ?? -9) > (bTrain[k].calmar ?? -9)).length;
    const beatWin = bTrainCoins.filter((k) => (tr[k].winRate ?? 0) > (bTrain[k].winRate ?? 0)).length;
    cands.push({ def, label: label(def), train: s, beatCalmar, beatWin, tr });
  }
  const sBT = summary(bTrain), need = Math.ceil(bTrainCoins.length * 0.8);
  // 트랙 A(수익·위험): 학습 코인 80% 이상에서 칼마 개선 → 학습 칼마 중앙값 최대
  const poolA = cands.filter((c) => c.beatCalmar >= need).sort((a, b) => b.train.medCalmar - a.train.medCalmar);
  // 트랙 B(적중률): 학습 코인 80% 이상에서 적중률 개선 + 학습 적중률 중앙값 +5%p 이상 + 칼마 중앙값이 기준 이상 → 학습 적중률 중앙값 최대
  const poolB = cands.filter((c) => c.beatWin >= need && c.train.medWin >= sBT.medWin + 0.05 && c.train.medCalmar >= sBT.medCalmar).sort((a, b) => b.train.medWin - a.train.medWin || b.train.medCalmar - a.train.medCalmar);
  const sB = summary(bValid);
  const judge = (best) => {
    if (!best) return null;
    const cValid = evalDef(best.def, VALID), sC = summary(cValid);
    const better = Object.keys(bValid).filter((k) => (cValid[k].calmar ?? -9) >= (bValid[k].calmar ?? -9)).length;
    const adopt = (sC.medCalmar ?? -9) > (sB.medCalmar ?? -9) && better > Object.keys(bValid).length / 2 && (sC.medWin ?? 0) >= (sB.medWin ?? 0) - 0.05;
    return { label: best.label, def: best.def, train: best.train, trainBeatCalmar: best.beatCalmar, trainBeatWin: best.beatWin, valid: sC, coinsBetterOrEqual: better, adopted: adopt,
      perCoinValid: Object.fromEntries(Object.entries(cValid).map(([k, r]) => [k, slim(r)])), perCoinTrain: Object.fromEntries(Object.entries(best.tr).map(([k, r]) => [k, slim(r)])) };
  };
  const A = judge(poolA[0]), B = judge(poolB[0]);
  const pick = [A, B].filter((x) => x?.adopted).sort((x, y) => y.valid.medCalmar - x.valid.medCalmar)[0] || null;
  results.strategies[base] = {
    baseline: { label: label(baseline), train: sBT, valid: sB, perCoinValid: Object.fromEntries(Object.entries(bValid).map(([k, r]) => [k, slim(r)])), perCoinTrain: Object.fromEntries(Object.entries(bTrain).map(([k, r]) => [k, slim(r)])) },
    trackA: A, trackB: B, poolA: poolA.length, poolB: poolB.length, adopted: pick ? pick.label : null, adoptedDef: pick ? pick.def : null,
    candidatesTested: paramsList.length * FILTER_SETS.length * VOLS.length - 1,
  };
  const f2 = (x) => x == null ? '—' : x.toFixed(2);
  console.log(base, '| 기준 검증 칼마', f2(sB.medCalmar), '적중', f2(sB.medWin), '| A', A?.label, f2(A?.valid.medCalmar), f2(A?.valid.medWin), A?.adopted, '| B', B?.label, f2(B?.valid.medCalmar), f2(B?.valid.medWin), B?.adopted);
}
// 단순 보유(참고)
const hold = evalDef({ base: 'HOLD' }, VALID);
results.holdValid = Object.fromEntries(Object.entries(hold).map(([k, r]) => [k, slim(r)]));
results.holdTrain = Object.fromEntries(Object.entries(evalDef({ base: 'HOLD' }, TRAIN)).map(([k, r]) => [k, slim(r)]));
// 앱 원래 엔진(research.mjs simulate: D-5·80% 분할 지정가 포함 'pre' 모드)으로 MACD 1~5 검증 구간 교차 확인
// + D-5·80% 사전 예측(패턴 예측) 적중률과 기준(확률·표본 수) 조정 후보를 학습/검증으로 비교
const PRE_GRID = []; for (const th of [0.8, 0.85, 0.9, 0.95]) for (const ms of [30, 50, 80]) PRE_GRID.push({ th, ms });
results.appEngineValid = {}; results.preForecast = {};
const preCount = (p, w, { th, ms }) => { let elig = 0, hit = 0; p.predictions.forEach((pr, i) => { if (!pr || pr.probability == null || pr.sample < ms || pr.probability < th) return; const ts = p.rows[i].timestamp; if (ts < w[0] || ts > w[1] || i + 5 >= p.states.length) return; elig++; if (p.states.slice(i + 1, i + 6).some((s) => s.event === pr.key)) hit++; }); return { elig, hit }; };
for (let n = 1; n <= 5; n++) {
  const key = 'MACD' + n; results.appEngineValid[key] = {};
  const agg = { train: PRE_GRID.map(() => ({ elig: 0, hit: 0 })), valid: PRE_GRID.map(() => ({ elig: 0, hit: 0 })) }, perCoin = {};
  for (const coin of COINS) {
    const p = prepare(data[coin].candles, n);
    const wv = windowFor(coin, VALID), wt = windowFor(coin, TRAIN);
    if (wv) {
      const b = simulate(p, { start: wv[0], mode: 'baseline' }), pre = simulate(p, { start: wv[0], mode: 'pre' });
      const c = preCount(p, wv, PRE_GRID[0]);
      results.appEngineValid[key][coin] = { baselineReturn: b.return, baselineMdd: b.mdd, preReturn: pre.return, preMdd: pre.mdd, preEligibleDays: c.elig, preHits: c.hit, preHitRate: c.elig ? c.hit / c.elig : null };
    }
    perCoin[coin] = {};
    PRE_GRID.forEach((g, gi) => { for (const [name, w] of [['train', wt], ['valid', wv]]) { if (!w) continue; const c = preCount(p, w, g); agg[name][gi].elig += c.elig; agg[name][gi].hit += c.hit; if (gi === 0 || true) (perCoin[coin][name] ||= {})[`${g.th}/${g.ms}`] = c; } });
  }
  const rate = (x) => x.elig ? x.hit / x.elig : null;
  const base0 = agg.train[0];
  // 선택: 학습 구간 적중률 최대(단, 학습 적격일이 기준의 40% 이상 남아야 함)
  let bi = 0; PRE_GRID.forEach((g, gi) => { if (agg.train[gi].elig >= base0.elig * 0.4 && (rate(agg.train[gi]) ?? 0) > (rate(agg.train[bi]) ?? 0)) bi = gi; });
  const adopt = bi !== 0 && (rate(agg.valid[bi]) ?? 0) > (rate(agg.valid[0]) ?? 0) + 0.02 && agg.valid[bi].elig >= 20;
  results.preForecast[key] = { grid: PRE_GRID.map((g, gi) => ({ ...g, train: { ...agg.train[gi], rate: rate(agg.train[gi]) }, valid: { ...agg.valid[gi], rate: rate(agg.valid[gi]) } })), chosen: PRE_GRID[bi], adopted: adopt, perCoin };
  console.log(key, 'PRE 기준 학습', rate(agg.train[0])?.toFixed(3), base0.elig, '검증', rate(agg.valid[0])?.toFixed(3), agg.valid[0].elig, '| 선택', JSON.stringify(PRE_GRID[bi]), '학습', rate(agg.train[bi])?.toFixed(3), agg.train[bi].elig, '검증', rate(agg.valid[bi])?.toFixed(3), agg.valid[bi].elig, '채택', adopt);
}
results.candidatesTestedTotal = tested;
results.elapsedSec = Math.round((Date.now() - t0) / 1000);
fs.writeFileSync(path.join(dir, 'results-v207.json'), JSON.stringify(results, null, 1));
console.log('후보 총', tested, '개, 소요', results.elapsedSec, '초');
