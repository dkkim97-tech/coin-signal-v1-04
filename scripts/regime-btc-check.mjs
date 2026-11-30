// V2.08 국면 판정 점검: BTC 일봉 최근 3년(1,095봉)의 국면별 비율과 대표 구간 3곳을 출력합니다(조회 전용, 주문 없음).
// 사용: node scripts/regime-btc-check.mjs [--fetch] [--market=KRW-BTC] [--days=1095] [--out=docs/regime-btc-3y.md]
//  --fetch : 업비트 공개 일봉 API(GET, 키 불필요)로 최신 일봉을 받아 메모리에서만 사용(파일 저장 안 함)
//  기본    : data/backtest/KRW-BTC.json(내장 자료)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { regimeSeries, calcRegime, REGIME, DAY } from '../regime/regime.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const market = arg('market', 'KRW-BTC'), days = Number(arg('days', 1095)), out = arg('out', null), fetchLatest = process.argv.includes('--fetch');
async function load() {
  if (!fetchLatest) { const raw = JSON.parse(fs.readFileSync(path.join(root, 'data/backtest', market + '.json'), 'utf8')); return { source: `내장 자료 data/backtest/${market}.json (수집 ${raw.fetchedAtKST})`, candles: raw.candles.map((r) => ({ timestamp: Date.parse(r[0] + 'T00:00:00Z'), open: r[1], high: r[2], low: r[3], close: r[4] })) }; }
  const rows = new Map(); let to = null;
  while (rows.size < days + 400) {
    const q = new URLSearchParams({ market, count: '200' }); if (to) q.set('to', to);
    const res = await fetch('https://api.upbit.com/v1/candles/days?' + q, { headers: { Accept: 'application/json' } }); if (!res.ok) throw Error('업비트 ' + res.status);
    const page = await res.json(); if (!page.length) break;
    for (const c of page) rows.set(Date.parse(c.candle_date_time_utc + 'Z'), { timestamp: Date.parse(c.candle_date_time_utc + 'Z'), open: c.opening_price, high: c.high_price, low: c.low_price, close: c.trade_price });
    to = page.at(-1).candle_date_time_utc + 'Z'; if (page.length < 200) break; await new Promise((r) => setTimeout(r, 150));
  }
  return { source: `업비트 공개 일봉 API ${new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')} KST 조회`, candles: [...rows.values()].sort((a, b) => a.timestamp - b.timestamp) };
}
const { source, candles } = await load();
const now = Date.now(), series = regimeSeries(candles, { now }), rows = series.rows.slice(-days).filter(Boolean);
const iso = (t) => new Date(t).toISOString().slice(0, 10), pct = (x) => (x * 100).toFixed(1) + '%';
const label = (r) => r.state == null ? '판정 전' : r.state === REGIME.TREND ? `${REGIME.TREND}` : r.state;
const counts = {}; for (const r of rows) counts[label(r)] = (counts[label(r)] || 0) + 1;
const dirOf = (r) => r.vote > 0 ? '상승' : r.vote < 0 ? '하락' : '혼조';
const trendDir = {}; for (const r of rows.filter((r) => r.state === REGIME.TREND)) trendDir[dirOf(r)] = (trendDir[dirOf(r)] || 0) + 1;
const unconfirmed = rows.filter((r) => !r.confirmed).length;
// 확정 국면이 이어진 구간
const runs = []; for (const r of rows) { const k = label(r), last = runs.at(-1); if (last && last.regime === k) { last.end = r; last.n++; } else runs.push({ regime: k, start: r, end: r, n: 1 }); }
const best = (k) => runs.filter((x) => x.regime === k).sort((a, b) => b.n - a.n)[0];
const reps = [REGIME.TREND, REGIME.TRANSITION, REGIME.RANGE].map(best).filter(Boolean).map((x) => {
  const seg = rows.filter((r) => r.timestamp >= x.start.timestamp && r.timestamp <= x.end.timestamp), avg = seg.reduce((s, r) => s + r.score, 0) / seg.length;
  const dirs = {}; seg.forEach((r) => { dirs[dirOf(r)] = (dirs[dirOf(r)] || 0) + 1; });
  return { 국면: x.regime, 시작: iso(x.start.timestamp), 끝: iso(x.end.timestamp), 일수: x.n, 시작종가: x.start.close, 끝종가: x.end.close, 변화율: pct(x.end.close / x.start.close - 1), 평균점수: avg.toFixed(2), 방향: x.regime === REGIME.TREND ? Object.entries(dirs).map(([k, v]) => k + ' ' + v + '일').join(', ') : '-' };
});
const latest = calcRegime(candles, { now });
const lines = [
  `# BTC 일봉 3년 국면 판정 점검 (V2.08)`, '',
  `- 자료: ${source}`, `- 점검 구간: ${iso(rows[0].timestamp)} ~ ${iso(rows.at(-1).timestamp)} (확정 일봉 ${rows.length}개, 종가 기준)`,
  `- 규칙: 점수 4~5 추세장 / 2~3 전환 구간 / 0~1 박스권, 같은 국면 2일 연속 시 변경. EMA 정렬은 |EMA20−EMA121| ≥ 1×ATR14 조건 포함`, '',
  `## 국면별 비율(확정 국면 기준)`, '', '| 국면 | 일수 | 비율 |', '|---|---:|---:|',
  ...Object.entries(counts).map(([k, v]) => `| ${k} | ${v} | ${pct(v / rows.length)} |`), '',
  `- 추세장 중 방향: ${Object.entries(trendDir).map(([k, v]) => `${k} ${v}일`).join(', ')}`,
  `- 오늘 점수 국면이 확정 국면과 달랐던 날(전환 중·미확정): ${unconfirmed}일 (${pct(unconfirmed / rows.length)})`, '',
  `## 대표 구간 3곳(국면별 가장 길게 이어진 구간)`, '', '| 국면 | 시작 | 끝 | 일수 | 시작 종가 | 끝 종가 | 변화율 | 평균 점수 | 방향 |', '|---|---|---|---:|---:|---:|---:|---:|---|',
  ...reps.map((r) => `| ${r.국면} | ${r.시작} | ${r.끝} | ${r.일수} | ${r.시작종가.toLocaleString('ko-KR')} | ${r.끝종가.toLocaleString('ko-KR')} | ${r.변화율} | ${r.평균점수} | ${r.방향} |`), '',
  `## 최신 판정`, '', `- 기준일 ${latest.asOf} 종가 기준: **${latest.label}** (점수 ${latest.score}/5)`,
  ...latest.checks.map((c) => `  - ${c.pass ? '✓' : '✗'} ${c.label}`),
  `- 보조 경고: ${latest.warnings.map((w) => w.text).join(' · ') || '없음'}`,
  latest.pending ? `- 진행 중 봉 ${latest.pending.date}: 미확정(계산 제외)` : '- 진행 중 봉: 없음', '',
];
console.log(lines.join('\n'));
if (out) fs.writeFileSync(path.join(root, out), lines.join('\n'));
