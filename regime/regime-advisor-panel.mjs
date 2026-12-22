// V2.09 · 국면 연동(개선안 A) 비교 패널. 표시·모의 전용이며 주문 기능이 없습니다.
// 기존 MACD 2 V2.07 신호는 그대로 보여 주고, 개선안 A 권장 비중을 나란히 비교합니다.
import { adviseA } from './regime-advisor.mjs';
const COINS = ['BTC', 'ETH', 'XRP', 'SOL', 'ADA', 'DOGE', 'AVAX', 'DOT', 'XLM', 'UNI', 'LINK', 'ONDO'];
const EMBEDDED = new Set(['BTC', 'ETH', 'XRP', 'LINK', 'XLM', 'UNI', 'ONDO']);
const root = document.getElementById('regime-advisor-a');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const p1 = (v) => Number.isFinite(v) ? v.toFixed(1) + '%' : '–';
async function loadCoin(coin) {
  try {
    let r;
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt) await new Promise((ok) => setTimeout(ok, 800 * attempt));
      r = await fetch(`/api/candles?market=KRW-${coin}&timeframe=day&count=400&pending=1`, { cache: 'no-store' });
      if (r.ok) break;
    }
    if (!r.ok) throw Error('HTTP ' + r.status);
    const j = await r.json(); if (!Array.isArray(j.candles) || !j.candles.length) throw Error('빈 응답');
    return { candles: j.candles, source: '업비트 최신 일봉' };
  } catch {
    if (!EMBEDDED.has(coin)) return { candles: [], source: '조회 실패' };
    const r = await fetch(`/data/backtest/KRW-${coin}.json`, { cache: 'force-cache' }); const j = await r.json();
    return { candles: j.candles.slice(-400).map((c) => ({ timestamp: Date.parse(c[0] + 'T00:00:00Z'), open: c[1], high: c[2], low: c[3], close: c[4], volume: c[5] })), source: `내장 자료(${j.last}까지)` };
  }
}
const regimeCls = (g) => g === '추세장' ? 'ra-trend' : g === '박스권' ? 'ra-range' : 'ra-trans';
const multText = (r) => r.regime === '추세장' ? '원래 비중 100%' : r.regime === '박스권' ? '신규 진입 보류' : '원래 비중 50%';
function row(coin, data, r) {
  if (!r.ok) return `<tr><th>${coin}</th><td colspan="5" class="ra-muted">${esc(r.reason)} · ${esc(data.source)}</td></tr>`;
  return `<tr>
    <th scope="row">${coin}<small>${esc(r.asOf)}</small></th>
    <td><span class="ra-badge ${regimeCls(r.regime)}">${esc(r.regime)}</span></td>
    <td>${esc(multText(r))}</td>
    <td class="ra-num">${p1(r.base.pct)}<small>${esc(r.base.label)}</small></td>
    <td class="ra-num ra-a">${p1(r.advisorA.pct)}</td>
    <td>${esc(r.signal)}</td>
  </tr>`;
}
async function render() {
  const body = root.querySelector('[data-ra-body]'), status = root.querySelector('[data-ra-status]');
  status.textContent = '개선안 A 계산 중…';
  const results = []; let next = 0;
  async function worker() { while (next < COINS.length) { const coin = COINS[next++]; const data = await loadCoin(coin); results.push([coin, data, adviseA(data.candles, { now: Date.now() })]); } }
  await Promise.all([worker(), worker(), worker()]);
  results.sort((a, b) => COINS.indexOf(a[0]) - COINS.indexOf(b[0]));
  body.innerHTML = results.map(([c, d, r]) => row(c, d, r)).join('');
  status.textContent = `${new Date().toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })} 계산 · 확정 일봉 종가 기준 · 모의 표시(주문 없음)`;
}
function init() {
  window.addEventListener('coin-signal:data-updated', () => render().catch(() => {}));
  render().catch((e) => { root.querySelector('[data-ra-status]').textContent = '개선안 A 계산 실패: ' + e.message; });
}
if (root) init();
