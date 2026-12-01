// 보조지표 검증 패널의 단순보유(비교 기준) 정리·HOLD 시뮬 단위 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import { strategyTargets, simulateTargets, FEE, SLIP } from '../trading/signals-v207.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(readFileSync(join(root, '../indicator-validation-hold.js'), 'utf8'), ctx);
const { COINS, median, holdSummary, holdCoinRows, periodLabel } = ctx.CoinSignalIvpHold;

const DAY = 86_400_000;
const results = JSON.parse(readFileSync(join(root, '../data/backtest/results-v207.json'), 'utf8'));

test('단순보유 행은 학습·검증을 코인별로 붙이고 UNI·ONDO 학습 구간은 비운다', () => {
  const rows = holdCoinRows(results.holdTrain, results.holdValid);
  assert.deepEqual(rows.map((r) => r.coin), COINS);
  const btc = rows.find((r) => r.coin === 'BTC');
  assert.equal(periodLabel(btc.train), '2018-05-01~2023-12-31');
  assert.equal(periodLabel(btc.valid), '2024-01-01~2026-11-19');
  assert.ok(btc.train.totalReturn > 0);
  assert.ok(btc.valid.mdd > 0);
  assert.equal(btc.train.trades, 1);
  assert.equal(btc.valid.trades, 1);
  for (const coin of ['UNI', 'ONDO']) {
    const row = rows.find((r) => r.coin === coin);
    assert.equal(row.train, null);
    assert.ok(row.valid);
  }
});

test('단순보유 중앙값은 학습 5코인·검증 7코인이며 전략 채택 목록에 섞이지 않는다', () => {
  const t = holdSummary(results.holdTrain);
  const v = holdSummary(results.holdValid);
  assert.equal(t.coins, 5);
  assert.equal(v.coins, 7);
  assert.ok(Math.abs(t.medReturn - median(Object.values(results.holdTrain).map((r) => r.totalReturn))) < 1e-12);
  assert.ok(Math.abs(v.medMdd - median(Object.values(results.holdValid).map((r) => r.mdd))) < 1e-12);
  assert.ok(!('HOLD' in results.strategies));
  assert.ok(!Object.values(results.strategies).some((s) => String(s.adopted || '').includes('HOLD')));
});

test('HOLD 목표는 전 구간 1이고, 합성 일봉에서 시가 매수·종가 보유 수익률과 MDD가 맞다', () => {
  const t0 = Date.UTC(2020, 0, 1);
  // 전날 종가 100 → 첫 유효봉 시가 100에 매수, 이후 종가 110, 90, 120
  const closes = [100, 110, 90, 120];
  const candles = closes.map((c, i) => ({
    timestamp: t0 + i * DAY,
    open: i === 0 ? 100 : closes[i - 1],
    high: Math.max(c, i === 0 ? c : closes[i - 1]),
    low: Math.min(c, i === 0 ? c : closes[i - 1]),
    close: c,
    volume: 1,
  }));
  const targets = strategyTargets(candles, { base: 'HOLD' });
  assert.ok(targets.every((x) => x === 1));
  const start = t0 + DAY; // 두 번째 봉부터(시뮬은 i>=1)
  const r = simulateTargets(candles, targets, { start, end: t0 + 3 * DAY });
  assert.equal(r.trades, 1);
  assert.equal(r.winRate, 1);
  const entryPx = 100 * (1 + SLIP);
  // first bar in window is i=1, open=100, t=1, prevT=0
  const E0 = 1, desired = 1 * E0 / 100, fee = Math.abs(desired) * entryPx * FEE;
  const cash = E0 - desired * entryPx - fee;
  const q = desired;
  const final = cash + q * 120;
  assert.ok(Math.abs(r.totalReturn - (final - 1)) < 1e-12);
  // equity at closes: 110, 90, 120 (after entry at open of bar 1)
  const e1 = cash + q * 110, e2 = cash + q * 90, e3 = cash + q * 120;
  let peak = 1, mdd = 0;
  for (const e of [e1, e2, e3]) { peak = Math.max(peak, e); mdd = Math.max(mdd, 1 - e / peak); }
  assert.ok(Math.abs(r.mdd - mdd) < 1e-12);
});

test('BTC 단순보유를 학습·검증 창에 다시 돌리면 results-v207.json 과 같다', () => {
  const raw = JSON.parse(readFileSync(join(root, '../data/backtest/KRW-BTC.json'), 'utf8'));
  const candles = raw.candles.map(([d, o, h, l, c, v]) => ({ timestamp: Date.parse(d), open: o, high: h, low: l, close: c, volume: v }));
  const targets = strategyTargets(candles, { base: 'HOLD' });
  const WARMUP = 200;
  const windowFor = ([a, b]) => {
    const first = candles[0].timestamp + WARMUP * DAY;
    const s = Math.max(a, first);
    return s < b && s < candles.at(-1).timestamp - 90 * DAY ? [s, b] : null;
  };
  const TRAIN = [Date.parse('2018-05-01'), Date.parse('2023-12-31')];
  const VALID = [Date.parse('2024-01-01'), Infinity];
  const slimDate = (ts) => new Date(ts).toISOString().slice(0, 10);
  for (const [name, win, expect] of [
    ['train', TRAIN, results.holdTrain.BTC],
    ['valid', VALID, results.holdValid.BTC],
  ]) {
    const w = windowFor(win);
    const r = simulateTargets(candles, targets, { start: w[0], end: w[1] });
    assert.equal(slimDate(r.start), expect.start, name + ' start');
    assert.equal(slimDate(r.end), expect.end, name + ' end');
    assert.ok(Math.abs(r.totalReturn - expect.totalReturn) < 1e-12, name + ' return');
    assert.ok(Math.abs(r.mdd - expect.mdd) < 1e-12, name + ' mdd');
    assert.ok(Math.abs(r.calmar - expect.calmar) < 1e-12, name + ' calmar');
    assert.equal(r.trades, 1);
  }
});
