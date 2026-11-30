// V2.08.3 '전체 수치' 표 기간 연동 단위 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(readFileSync(new URL('../summary-period.js', import.meta.url), 'utf8'), ctx);
const { periodSummaryRows } = ctx.CoinSignalSummaryPeriod;
const DAY = 86_400_000;

function makeSeries(market, startUtc, days, step) {
  const curve = []; let eq = 100;
  for (let i = 0; i < days; i++) { eq *= step(i); curve.push({ timestamp: startUtc + i * DAY + 15 * 3600_000, equity: eq }); }
  const trades = curve.filter((_, i) => i % 30 === 29).map((p, k) => ({ timestamp: p.timestamp, pnl: k % 3 === 0 ? -5 : 10 }));
  const wins = trades.filter((t) => t.pnl > 0), gp = wins.reduce((s, t) => s + t.pnl, 0), gl = Math.abs(trades.filter((t) => t.pnl < 0).reduce((s, t) => s + t.pnl, 0));
  const base = { market, strategy: 'MACD 2', initialEquity: 100, totalReturn: curve.at(-1).equity / 100 - 1, maxDrawdown: 0.5, completedTrades: trades.length, winRate: wins.length / trades.length, profitFactor: gp / gl,
    from: new Date(curve[0].timestamp).toISOString(), to: new Date(curve.at(-1).timestamp).toISOString() };
  return { summary: base, series: { ...base, equityCurve: curve, trades } };
}
const btc = makeSeries('KRW-BTC', Date.UTC(2020, 0, 1), 365 * 4, (i) => 1 + 0.01 * Math.sin(i / 9));
const late = makeSeries('KRW-UNI', Date.UTC(2022, 5, 1), 365 * 2, (i) => 1 + 0.004 * Math.cos(i / 5));
const result = { summaries: [btc.summary, late.summary], series: [btc.series, late.series] };

test('전체 기간(기본값)이면 기존 요약 수치와 기간을 그대로 쓴다', () => {
  const { range, rows } = periodSummaryRows(result, 'ALL', 'ALL');
  assert.equal(range, null);
  assert.equal(rows[0].periodFrom, btc.summary.from.slice(0, 10));
  assert.equal(rows[0].periodTo, btc.summary.to.slice(0, 10));
  assert.equal(rows[0].totalReturn, btc.summary.totalReturn);
  assert.equal(rows[0].completedTrades, btc.summary.completedTrades);
});

test('상단 기간을 바꾸면 표 기간과 거래·수익률·MDD·승률·PF가 그 기간 기준으로 바뀐다', () => {
  const all = periodSummaryRows(result, 'ALL', 'ALL').rows[0];
  const { range, rows } = periodSummaryRows(result, '2021', '2021');
  const r = rows[0];
  assert.deepEqual([range.fromYear, range.toYear], [2021, 2021]);
  assert.equal(r.periodFrom, '2021-01-01'); assert.equal(r.periodTo, '2021-12-31');
  const curve = btc.series.equityCurve, start = Date.UTC(2021, 0, 1), end = Date.UTC(2022, 0, 1) - 1;
  const base = curve.filter((p) => p.timestamp < start).at(-1), last = curve.filter((p) => p.timestamp <= end).at(-1);
  assert.ok(Math.abs(r.totalReturn - (last.equity / base.equity - 1)) < 1e-12);
  const inTrades = btc.series.trades.filter((t) => t.timestamp >= start && t.timestamp <= end);
  assert.equal(r.completedTrades, inTrades.length);
  assert.notEqual(r.completedTrades, all.completedTrades);
  assert.notEqual(r.totalReturn, all.totalReturn);
  assert.ok(r.maxDrawdown >= 0 && r.maxDrawdown < 1 && r.maxDrawdown !== all.maxDrawdown);
  const wins = inTrades.filter((t) => t.pnl > 0).length; assert.equal(r.winRate, wins / inTrades.length);
  assert.ok(Number.isFinite(r.profitFactor));
});

test('데이터가 기간 시작보다 늦게 시작하면 실제 사용 구간을 표시하고, 기간 밖이면 자료 없음', () => {
  const r = periodSummaryRows(result, '2022', '2023').rows[1];
  assert.equal(r.lateStart, true); assert.equal(r.periodFrom, '2022-06-01');
  const none = periodSummaryRows(result, '2020', '2021').rows[1];
  assert.equal(none.noData, true);
});

test('index.html이 표를 상단 연도 기간 선택과 연결한다', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /summary-period\.js\?v=/);
  assert.match(html, /periodSummaryRows\(result, returnFromYearSelect\.value, returnToYearSelect\.value\)/);
});
