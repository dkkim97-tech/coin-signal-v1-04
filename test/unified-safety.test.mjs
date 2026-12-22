// V2.09 통합 자동매매 안전장치 단위 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SAFE_DEFAULTS, checkLiveConfirmation, confirmedDailyKey, checkDailyDuplicate, lockState, stopLossChecklist, liquidationProximity, estimateLiquidation, futuresDailyGuard, diagnoseOrderBlocks } from '../trading/unified-safety.mjs';

test('안전 기본값: 모의 모드, 실주문 잠금 모두 OFF', () => {
  assert.equal(SAFE_DEFAULTS.mode, 'paper');
  assert.equal(SAFE_DEFAULTS.TRADING_ENABLED, false); assert.equal(SAFE_DEFAULTS.UPBIT_LIVE_ENABLED, false); assert.equal(SAFE_DEFAULTS.BITGET_LIVE_ENABLED, false); assert.equal(SAFE_DEFAULTS.BITGET_DEMO, true);
  const env = fs.readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
  for (const k of ['TRADING_ENABLED=false', 'UPBIT_LIVE_ENABLED=false', 'BITGET_LIVE_ENABLED=false']) assert.ok(env.includes(k), k);
  const l = lockState({});
  assert.equal(l.upbitServerEnabled, false); assert.equal(l.tradingEnabled, false);
});

test('coin1: 실주문 전환 확인 문구는 정확히 일치해야 함', () => {
  assert.equal(checkLiveConfirmation('upbit', ' 업비트  실주문 전환 확인 ').ok, true);
  assert.equal(checkLiveConfirmation('upbit', '확인').ok, false);
  assert.equal(checkLiveConfirmation('bitget', '업비트 실주문 전환 확인').ok, false);
  assert.equal(checkLiveConfirmation('binance', 'x').ok, false);
});

test('coin1: 09:01 KST 기준 확정 일봉 키와 중복 실행 방지', () => {
  const at = (iso) => Date.parse(iso);
  // 2026-12-22 09:00:59 KST = 00:00:59Z → 아직 12-21 봉 확정 전 → 마지막 확정 봉 시작일 12-20
  assert.equal(confirmedDailyKey(at('2026-12-22T00:00:59Z')), '2026-12-20');
  // 09:01 KST 이후 → 12-21 시작 봉이 확정
  assert.equal(confirmedDailyKey(at('2026-12-22T00:01:00Z')), '2026-12-21');
  assert.equal(confirmedDailyKey(at('2026-12-22T14:59:00Z')), '2026-12-21'); // 23:59 KST
  assert.equal(checkDailyDuplicate({ lastRunKey: '2026-12-21', now: at('2026-12-22T03:00:00Z') }).duplicate, true);
  assert.equal(checkDailyDuplicate({ lastRunKey: '2026-12-20', now: at('2026-12-22T03:00:00Z') }).allow, true);
  assert.equal(checkDailyDuplicate({ now: at('2026-12-22T03:00:00Z') }).allow, true);
});

test('coin2: 거래소 부착 손절 점검표', () => {
  const ok = stopLossChecklist({ side: 'long', entryPrice: 60000, stopPrice: 57000, attached: true, stopOrderId: 'abc', markPrice: 60000, liquidationPrice: 30300 });
  assert.equal(ok.pass, true);
  const noAttach = stopLossChecklist({ side: 'long', entryPrice: 60000, stopPrice: 57000, attached: false });
  assert.equal(noAttach.pass, false); assert.ok(noAttach.failed.some((x) => x.includes('부착')));
  assert.equal(stopLossChecklist({ side: 'long', entryPrice: 60000, stopPrice: 61000, attached: true, stopOrderId: 'a' }).pass, false);
  assert.equal(stopLossChecklist({ side: 'short', entryPrice: 60000, stopPrice: 62000, attached: true, stopOrderId: 'a', liquidationPrice: 89700 }).pass, true);
  assert.equal(stopLossChecklist({ side: 'long', entryPrice: 60000, stopPrice: 29000, attached: true, stopOrderId: 'a', liquidationPrice: 30300 }).pass, false); // 손절이 청산가 아래
});

test('coin2: 청산 근접 경고와 청산가 근사', () => {
  assert.equal(liquidationProximity({ markPrice: 60000, liquidationPrice: 30300 }).level, 'safe');
  assert.equal(liquidationProximity({ markPrice: 60000, liquidationPrice: 53000 }).level, 'watch');
  assert.equal(liquidationProximity({ markPrice: 60000, liquidationPrice: 56000 }).level, 'warning');
  assert.equal(liquidationProximity({ markPrice: 60000, liquidationPrice: 58500 }).level, 'danger');
  assert.equal(liquidationProximity({ side: 'short', markPrice: 60000, liquidationPrice: 61500 }).level, 'danger');
  assert.equal(liquidationProximity({}).level, 'unknown');
  assert.ok(Math.abs(estimateLiquidation({ entryPrice: 60000, leverage: 2 }) - 30300) < 1e-6);
});

test('coin2: 선물 일일 주문·손실 한도', () => {
  assert.equal(futuresDailyGuard({ ordersToday: 3, dayStartEquity: 1000, equity: 990 }).allow, true);
  assert.equal(futuresDailyGuard({ ordersToday: 10 }).allow, false);
  const g = futuresDailyGuard({ ordersToday: 1, dayStartEquity: 1000, equity: 940 });
  assert.equal(g.allow, false); assert.equal(g.lossPct, 6);
});

test('coin2: "주문이 막힌 이유" 진단 — 기본 상태에서는 차단, 사유 표시', () => {
  const d = diagnoseOrderBlocks({ exchange: 'upbit', gatewayConfigured: false, env: {} });
  assert.equal(d.blocked, true); assert.equal(d.mode, 'paper');
  const codes = d.blocks.map((b) => b.code);
  for (const c of ['GATEWAY_NOT_CONFIGURED', 'TRADING_DISABLED', 'UPBIT_LIVE_DISABLED', 'AUTOMATION_OFF']) assert.ok(codes.includes(c), c);
  const live = diagnoseOrderBlocks({ exchange: 'bitget', gatewayConfigured: true, env: { TRADING_ENABLED: 'true', BITGET_DEMO: 'false' }, automationOn: true, mode: 'live', confirmation: '' , externalPosition: true });
  const lc = live.blocks.map((b) => b.code);
  assert.ok(lc.includes('BITGET_LIVE_DISABLED') && lc.includes('CONFIRM_PHRASE') && lc.includes('EXTERNAL_POSITION'));
  const dup = diagnoseOrderBlocks({ exchange: 'upbit', lastRunKey: confirmedDailyKey(Date.parse('2026-12-22T03:00:00Z')), now: Date.parse('2026-12-22T03:00:00Z') });
  assert.ok(dup.blocks.some((b) => b.code === 'DUPLICATE_DAILY'));
});

test('V2.09: 선물 연구 페이지와 자료가 있고 보호 파일은 그대로', () => {
  const page = fs.readFileSync(new URL('../futures-research.html', import.meta.url), 'utf8');
  assert.match(page, /선물 연구 대시보드/); assert.match(page, /data\/research\/futures-research\.json/);
  const data = JSON.parse(fs.readFileSync(new URL('../data/research/futures-research.json', import.meta.url), 'utf8'));
  assert.ok(data.metrics.length >= 10 && data.fiveYear.rows.length === 20 && data.correlation.DGS10);
});
