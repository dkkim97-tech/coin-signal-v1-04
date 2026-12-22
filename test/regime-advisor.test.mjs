// V2.09 국면 연동(개선안 A) 단위 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { regimeAdjustedTargets, regimeMultiplier, adviseA, mockSignal } from '../regime/regime-advisor.mjs';
import { strategyTargets, simulateTargets, V207_ADOPTED } from '../trading/signals-v207.mjs';

test('개선안 A: 국면별 비중 규칙(추세 100% · 전환/미확정 50% · 박스권 신규 진입 보류)', () => {
  const base =    [0, 0.8, 0.8, 0.8, 0.8, 0.4, 0, 0.6, 0.6];
  const regimes = [null, '추세장', '전환 구간', null, '박스권', '박스권', '박스권', '박스권', '추세장'];
  const out = regimeAdjustedTargets(base, regimes);
  const exp =     [0, 0.8, 0.4, 0.4, 0.4, 0.2, 0, 0,   0.6];
  out.forEach((v, i) => assert.ok(Math.abs(v - exp[i]) < 1e-12, i + ': ' + v));
  assert.equal(regimeMultiplier('추세장'), 1); assert.equal(regimeMultiplier('전환 구간'), 0.5); assert.equal(regimeMultiplier('박스권'), 0); assert.equal(regimeMultiplier(null), 0.5);
});

test('개선안 A: 모의 신호 문구', () => {
  assert.equal(mockSignal(0, 0, 0, 0, '추세장'), '관망');
  assert.equal(mockSignal(0.5, 0, 0.5, 0, '추세장'), '모의 매수');
  assert.equal(mockSignal(0.5, 0, 0, 0, '박스권'), '신규 진입 보류(박스권)');
});

const load = (coin) => JSON.parse(fs.readFileSync(new URL('../data/backtest/KRW-' + coin + '.json', import.meta.url), 'utf8')).candles.map(([d, o, h, l, c, v]) => ({ timestamp: Date.parse(d + 'T00:00:00Z'), open: o, high: h, low: l, close: c, volume: v }));

test('개선안 A: 기존 MACD 2 V2.07 신호를 바꾸지 않고 나란히 계산, 데이터 부족 처리', () => {
  const candles = load('BTC');
  const before = JSON.stringify(strategyTargets(candles, V207_ADOPTED.MACD2_V207));
  const r = adviseA(candles, { now: Date.now() });
  assert.equal(r.ok, true);
  assert.equal(JSON.stringify(strategyTargets(candles, V207_ADOPTED.MACD2_V207)), before);
  assert.equal(JSON.stringify(r.series.base), before);
  for (let i = 0; i < r.series.base.length; i++) assert.ok(r.series.advisorA[i] <= r.series.base[i] + 1e-12);
  assert.equal(adviseA(candles.slice(-100)).ok, false);
  assert.equal(adviseA(null).ok, false);
});

test('개선안 A: 5년 백테스트 결과 재현(BTC +205.16% · MDD 18.30%, ETH +105.07% · MDD 22.64%)', { skip: !fs.existsSync('/workspace/coinsignal-backtest-5y/data/KRW-BTC.json') }, () => {
  const expect = { BTC: [2.0516, 0.1830], ETH: [1.0507, 0.2264] };
  for (const coin of ['BTC', 'ETH']) {
    const raw = JSON.parse(fs.readFileSync('/workspace/coinsignal-backtest-5y/data/KRW-' + coin + '.json', 'utf8'));
    const candles = raw.candles.map(([d, o, h, l, c, v]) => ({ timestamp: Date.parse(d), open: o, high: h, low: l, close: c, volume: v }));
    const r = adviseA(candles);
    const s = simulateTargets(candles, r.series.advisorA, { start: Date.parse('2021-12-22'), end: Date.parse('2026-12-21') + 86400000 });
    assert.ok(Math.abs(s.totalReturn - expect[coin][0]) < 0.0005, coin + ' ret ' + s.totalReturn);
    assert.ok(Math.abs(s.mdd - expect[coin][1]) < 0.0005, coin + ' mdd ' + s.mdd);
  }
});

test('V2.09: 통합 허브·개선안 A 패널·제어판이 index.html에 연결되고 주문 기능이 없음', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const s of ['/hub/hub-nav.js?v=2.09', 'id="regime-advisor-a"', '/regime/regime-advisor-panel.mjs?v=2.09', 'id="unified-safety"', '/trading/unified-safety-panel.mjs?v=2.09', 'id="market-regime"']) assert.ok(html.includes(s), s);
  const hub = fs.readFileSync(new URL('../hub/hub-nav.js', import.meta.url), 'utf8');
  assert.ok(hub.includes('#market-regime') && hub.includes('futures-research.html') && hub.includes('#unified-safety'));
  for (const f of ['../regime/regime-advisor.mjs', '../regime/regime-advisor-panel.mjs', '../trading/unified-safety.mjs', '../trading/unified-safety-panel.mjs', '../hub/hub-nav.js']) {
    const src = fs.readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\.place\(|\/v1\/orders|place-order|method:\s*'POST'/, f);
  }
});
