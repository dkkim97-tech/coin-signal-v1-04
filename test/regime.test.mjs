// V2.08 시장 국면 판정 단위 테스트(순수 함수, 네트워크 없음)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calcRegime, regimeSeries, REGIME, GUIDE, adx, ema, ichimoku, bollinger, DAY } from '../regime/regime.mjs';
import { companionSignals, comboLabel } from '../regime/companion.mjs';
import { createRequire } from 'node:module';

const T0 = Date.UTC(2025, 0, 1);
const make = (f, n = 400) => Array.from({ length: n }, (_, i) => { const c = f(i), p = f(i - 1); return { timestamp: T0 + i * DAY, open: p, high: Math.max(c, p) * 1.01, low: Math.min(c, p) * 0.99, close: c }; });
const uptrend = make((i) => 100 * Math.pow(1.004, i) * (1 + 0.01 * Math.sin(i / 3)));
const sineBox = make((i) => 100 + 8 * Math.sin(2 * Math.PI * i / 14));
const btc = JSON.parse(readFileSync(new URL('../data/backtest/KRW-BTC.json', import.meta.url))).candles;

test('인위적 상승 추세는 4~5점 추세장(상승 추세)', () => {
  const r = calcRegime(uptrend);
  assert.ok(r.score >= 4 && r.score <= 5, 'score ' + r.score);
  assert.equal(r.regime, REGIME.TREND); assert.equal(r.direction, '상승 추세'); assert.equal(r.confirmed, true);
  assert.equal(r.checks.length, 5); assert.ok(r.checks.every((c) => typeof c.pass === 'boolean' && 'value' in c));
  assert.equal(r.guide, GUIDE[REGIME.TREND]); assert.equal(r.asOf, new Date(uptrend.at(-1).timestamp).toISOString().slice(0, 10)); assert.equal(r.basis, '종가 기준');
  const down = calcRegime(make((i) => 1000 * Math.pow(0.996, i) * (1 + 0.01 * Math.sin(i / 3))));
  assert.equal(down.regime, REGIME.TREND); assert.equal(down.direction, '하락 추세');
});

test('사인파 박스는 0~1점 박스권, 한 번도 추세장이 되지 않음', () => {
  const r = calcRegime(sineBox);
  assert.ok(r.score >= 0 && r.score <= 1, 'score ' + r.score);
  assert.equal(r.checks.find((c) => c.key === 'adx').pass, false);
  assert.equal(r.checks.find((c) => c.key === 'macd').pass, false);
  const rows = regimeSeries(sineBox).rows.filter(Boolean).slice(-150);
  assert.ok(rows.every((x) => x.score <= 3), '추세장 점수 없음');
  assert.ok(rows.filter((x) => x.score <= 1).length / rows.length >= 0.5, '절반 이상 0~1점');
  assert.ok(rows.some((x) => x.state === REGIME.RANGE));
  // 명세 그대로(EMA 순서만 비교, emaGapAtr=0)이면 순수 사인파에서도 EMA 정렬이 성립함을 기록
  assert.equal(calcRegime(sineBox, { emaGapAtr: 0 }).checks.find((c) => c.key === 'ema').pass, true);
});

test('봉 수가 부족하거나 형식이 잘못되면 오류 없이 "데이터 부족"', () => {
  for (const input of [uptrend.slice(0, 249), [], null, undefined, [{ a: 1 }], 'x', [[1, 2]]]) {
    const r = calcRegime(input);
    assert.equal(r.regime, '데이터 부족'); assert.equal(r.score, null); assert.deepEqual(r.checks, []); assert.deepEqual(r.warnings, []); assert.equal(r.confirmed, false);
  }
  assert.notEqual(calcRegime(uptrend.slice(0, 250)).regime, '데이터 부족');
});

test('진행 중인 봉은 계산에서 빠지고 "미확정"으로 따로 표시', () => {
  const base = calcRegime(uptrend), live = { timestamp: uptrend.at(-1).timestamp + DAY, open: 1, high: 1e9, low: 0.5, close: 1 };
  const withFlag = calcRegime([...uptrend, { ...live, complete: false }]);
  assert.equal(withFlag.asOf, base.asOf); assert.equal(withFlag.score, base.score); assert.match(withFlag.pending.label, /미확정/);
  const byClock = calcRegime([...uptrend, live], { now: live.timestamp + 3600e3 });
  assert.equal(byClock.asOf, base.asOf); assert.equal(byClock.pending.date, new Date(live.timestamp).toISOString().slice(0, 10));
  assert.equal(calcRegime(uptrend).pending, null);
});

test('같은 국면이 2일 연속일 때만 확정, 그 전엔 "전환 중(미확정)"', () => {
  const rows = regimeSeries(btc).rows.filter(Boolean);
  for (let i = 2; i < rows.length; i++) {
    const r = rows[i], p = rows[i - 1];
    if (r.state !== p.state) assert.equal(r.regime, p.regime, '변경일은 전날과 같은 점수 국면');
    if (r.state !== p.state) assert.equal(r.state, r.regime);
  }
  const flip = rows.findIndex((r, i) => i > 0 && r.i >= 300 && r.state != null && r.regime !== rows[i - 1].regime && r.regime !== r.state);
  assert.ok(flip > 0);
  const r = calcRegime(btc.slice(0, rows[flip].i + 1));
  assert.equal(r.confirmed, false); assert.match(r.label, /전환 중\(미확정\)/); assert.equal(r.guide, GUIDE[REGIME.TRANSITION]);
});

test('지표 계산: Wilder ADX 범위, EMA 시드, 일목 26봉 이동, 볼린저 폭', () => {
  const h = uptrend.map((c) => c.high), l = uptrend.map((c) => c.low), c = uptrend.map((x) => x.close);
  const a = adx(h, l, c, 14); assert.equal(a.adx.findIndex((x) => x != null), 27); assert.ok(a.adx.filter((x) => x != null).every((x) => x >= 0 && x <= 100));
  const e = ema([1, 2, 3, 4, 5], 3); assert.equal(e[2], 2); assert.equal(e[3], 3); assert.equal(e[4], 4);
  const ich = ichimoku(h, l); assert.equal(ich.cloudTop.findIndex((x) => x != null), 51 + 26);
  assert.equal(ich.cloudTop[100], Math.max(ich.spanA[74], ich.spanB[74]));
  const bb = bollinger(Array(30).fill(10)); assert.equal(bb.width[29], 0);
});

test('보조 경고: 변동성 축소와 RSI 참고 표시는 점수에 들어가지 않음', () => {
  const squeeze = make((i) => 100 + (i < 360 ? 10 : 1) * Math.sin(2 * Math.PI * i / 14));
  const r = calcRegime(squeeze);
  assert.ok(r.warnings.some((w) => w.text === '변동성 축소, 돌파 대기'));
  assert.equal(r.score, r.checks.filter((c) => c.pass).length);
  // 시드 고정 랜덤워크 상승(일 0.4% + 잡음): RSI 40~80 유지 → 상승 추세 참고 표시
  let seed = 2, p = 100; const walk = Array.from({ length: 400 }, (_, i) => { seed = (seed * 1103515245 + 12345) % 2147483648; const o = p; p *= 1 + 0.004 + 0.05 * (seed / 2147483648 - 0.5); return { timestamp: T0 + i * DAY, open: o, high: Math.max(o, p) * 1.01, low: Math.min(o, p) * 0.99, close: p }; });
  const w = calcRegime(walk); assert.ok(w.warnings.some((x) => x.key === 'rsiTrendUp' && x.reference)); assert.equal(w.score, w.checks.filter((c) => c.pass).length);
  assert.ok(calcRegime(sineBox).warnings.some((x) => x.key === 'rsiRange'));
  // 실제 BTC(내장 자료 2026-11-19): ADX가 최근 10봉 안에 20 아래였다가 25 위 → 추세 시작 가능
  assert.ok(calcRegime(btc).warnings.some((x) => x.key === 'adxStart' && x.text === '추세 시작 가능'));
});

test('국면 배지와 기존 터틀·MACD 신호를 함께 표시(주문 없음)', () => {
  const r = calcRegime(uptrend), comp = companionSignals(uptrend);
  assert.match(comp.turtle, /^터틀 /); assert.ok(comp.macd2 >= 0 && comp.macd2 <= 1);
  assert.match(comboLabel(r, comp), /^상승추세장 \+ 터틀 /);
  assert.equal(comboLabel(calcRegime([]), companionSignals([])), '데이터 부족');
});

test('V2.08 버전 표기와 국면 패널이 화면에 연결됨', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /코인 시그널 앱 V2\.09\.0<\/title>/); assert.match(html, /id="market-regime"/); assert.match(html, /\/regime\/regime-panel\.mjs\?v=2\.08/);
  assert.match(readFileSync(new URL('../VERSION', import.meta.url), 'utf8').trim(), /^2\.09\.\d+$/); // V2.09
  const panel = readFileSync(new URL('../regime/regime-panel.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(panel, /\/api\/trading|\.place\(|UPBIT_API|\/v1\/orders/);
});
