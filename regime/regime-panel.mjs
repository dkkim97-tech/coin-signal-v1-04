// V2.08 · 시장 국면 판정 패널(자산 카드·배지·세부 항목·60일 색 띠). 조회·표시 전용, 주문 기능 없음.
// 자료: 기존 서버 경유 일봉 프록시 /api/candles(앱을 열 때 자동 조회, '↻ 업데이트' 완료 이벤트 때 다시 계산). 실패하면 내장 자료(data/backtest) 사용.
import { calcRegime, REGIME } from './regime.mjs';
import { companionSignals, comboLabel } from './companion.mjs';
const COINS = ['BTC', 'ETH', 'XRP', 'SOL', 'ADA', 'DOGE', 'AVAX', 'DOT', 'XLM', 'UNI', 'LINK', 'ONDO'];
const EMBEDDED = new Set(['BTC', 'ETH', 'XRP', 'LINK', 'XLM', 'UNI', 'ONDO']);
const root = document.getElementById('market-regime'); if (root) init();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const won = (v) => v == null || !Number.isFinite(v) ? '–' : v >= 100 ? Math.round(v).toLocaleString('ko-KR') : v.toLocaleString('ko-KR', { maximumFractionDigits: 4 });
const cls = (r) => r.regime === REGIME.NODATA ? 'nodata' : !r.confirmed ? 'pending' : r.regime === REGIME.TREND ? 'trend' : r.regime === REGIME.TRANSITION ? 'transition' : 'range';
const bandCls = (x) => x.regime === REGIME.TREND ? 'trend' : x.regime === REGIME.TRANSITION ? 'transition' : x.regime === REGIME.RANGE ? 'range' : 'nodata';
async function loadCoin(coin) {
  try {
    let r;
    for (let attempt = 0; attempt < 4; attempt++) { // 업비트 공개 API 초당 호출 제한(429) 대비: 잠시 쉬고 다시 시도
      if (attempt) await new Promise((ok) => setTimeout(ok, 800 * attempt));
      r = await fetch(`/api/candles?market=KRW-${coin}&timeframe=day&count=400&pending=1`, { cache: 'no-store' });
      if (r.ok) break;
    }
    if (!r.ok) throw Error('HTTP ' + r.status);
    const j = await r.json(); if (!Array.isArray(j.candles) || !j.candles.length) throw Error('빈 응답');
    return { candles: j.candles, pending: j.pending || null, source: '업비트 최신 일봉(서버 경유)' };
  } catch (error) {
    if (!EMBEDDED.has(coin)) return { candles: [], pending: null, source: '최신 일봉 조회 실패', error: error.message };
    const r = await fetch(`/data/backtest/KRW-${coin}.json`, { cache: 'force-cache' }); const j = await r.json();
    return { candles: j.candles.slice(-400).map((c) => ({ timestamp: Date.parse(c[0] + 'T00:00:00Z'), open: c[1], high: c[2], low: c[3], close: c[4], volume: c[5] })), pending: null, source: `내장 자료(${j.last}까지, 최신 조회 실패)` };
  }
}
function sparkline(timeline) {
  const xs = timeline.map((x) => x.close); if (xs.length < 2) return '';
  const lo = Math.min(...xs), hi = Math.max(...xs), w = 300, h = 70, step = w / (xs.length - 1);
  const pts = xs.map((v, i) => `${(i * step).toFixed(1)},${(h - 4 - (hi === lo ? 0.5 : (v - lo) / (hi - lo)) * (h - 8)).toFixed(1)}`).join(' ');
  return `<svg class="rg-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="최근 ${xs.length}일 종가"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
}
function band(timeline) {
  return `<div class="rg-band" role="img" aria-label="최근 ${timeline.length}일 국면 변화">${timeline.map((x) => `<i class="rg-${bandCls(x)}${x.confirmed ? '' : ' rg-unconf'}" title="${esc(x.date)} · ${esc(x.regime)}${x.confirmed ? '' : ' (오늘 점수 ' + esc(x.raw) + ', 미확정)'} · 점수 ${x.score}"></i>`).join('')}</div>
  <div class="rg-band-axis"><span>${esc(timeline[0]?.date || '')}</span><span>${esc(timeline.at(-1)?.date || '')}</span></div>`;
}
function checkValue(c) {
  const v = c.value;
  if (c.key === 'adx') return `ADX ${v.toFixed(1)}`;
  if (c.key === 'ema') return `EMA20 ${won(v.ema20)} · EMA60 ${won(v.ema60)} · EMA121 ${won(v.ema121)} — ${esc(v.order)}${v.gapAtr != null ? ` (간격 ${v.gapAtr.toFixed(1)}×ATR)` : ''}`;
  if (c.key === 'cloud') return `${esc(v.position)} (구름 상단 ${won(v.top)} · 하단 ${won(v.bottom)} · 종가 ${won(v.close)})`;
  if (c.key === 'bbWidth') return `폭 ${(v.width * 100).toFixed(1)}% · 126봉 중간값 ${(v.median * 100).toFixed(1)}% · 백분위 ${v.percentile.toFixed(0)}%`;
  if (c.key === 'macd') return v.lastCross ? `최근 0선 교차 ${esc(v.lastCross)} (${v.barsAgo}봉 전)` : '최근 0선 교차 없음';
  return '';
}
function card(coin, data, r, comp) {
  const id = `rg-detail-${coin}`, k = cls(r);
  const details = r.regime === REGIME.NODATA ? `<p class="rg-note">확정 일봉 ${r.bars ?? 0}개 / 필요 ${r.minBars ?? 250}개. ${esc(data.error ? '조회 실패: ' + data.error : '')}</p>` : `
    <ul class="rg-checks">${r.checks.map((c) => `<li class="${c.pass ? 'ok' : 'no'}"><b>${c.pass ? '✓' : '✗'}</b><span>${esc(c.label)}<small>${checkValue(c)}</small></span></li>`).join('')}</ul>
    <p class="rg-note">점수 ${r.score}/5 · 오늘 점수 국면 ${esc(r.rawRegime)}${r.confirmed ? '' : ' (2일 연속 아님 → 미확정)'} · +DI ${r.extras.plusDI?.toFixed(1)} / −DI ${r.extras.minusDI?.toFixed(1)} · RSI ${r.extras.rsi14?.toFixed(1)} · ATR ${won(r.extras.atr14)}</p>
    ${r.warnings.length ? `<ul class="rg-warn">${r.warnings.map((w) => `<li class="${w.reference ? 'ref' : ''}"><b>${w.reference ? '참고' : '경고'}</b> ${esc(w.text)} <small>${esc(w.detail)}</small></li>`).join('')}</ul>` : '<p class="rg-note">보조 경고 없음</p>'}
    <p class="rg-guide">${esc(r.guide)}</p>`;
  return `<article class="rg-card" data-coin="${coin}">
    <div class="rg-head"><div><strong>${coin}</strong><span class="rg-price">${won(r.close)}원</span></div>
      <button type="button" class="rg-badge rg-${k}" aria-expanded="false" aria-controls="${id}">${esc(r.regime === REGIME.NODATA ? REGIME.NODATA : r.confirmed ? (r.regime === REGIME.TREND && r.direction ? r.direction : r.regime) : '전환 중(미확정)')}${r.score != null ? ` · ${r.score}점` : ''}</button></div>
    <p class="rg-combo">${esc(comboLabel(r, comp))}${comp?.macd2 != null ? ` <small>· MACD 2 목표 ${Math.round(comp.macd2 * 100)}%</small>` : ''}</p>
    ${r.timeline?.length ? sparkline(r.timeline) + band(r.timeline) : ''}
    <p class="rg-asof">기준일 ${esc(r.asOf || '–')} · 종가 기준${data.pending ? ` · <span class="rg-open">진행 중 봉 ${esc(new Date(data.pending.timestamp).toISOString().slice(0, 10))} ${won(data.pending.close)}원: 미확정(계산 제외)</span>` : ''}</p>
    <p class="rg-src">${esc(data.source)}</p>
    <div class="rg-detail" id="${id}" hidden>${details}</div>
  </article>`;
}
async function render() {
  const grid = root.querySelector('[data-regime-grid]'), status = root.querySelector('[data-regime-status]');
  status.textContent = '국면 계산 중…';
  const results = []; let next = 0;
  async function worker() { while (next < COINS.length) { const coin = COINS[next++]; const data = await loadCoin(coin); results.push([coin, data]); } }
  await Promise.all([worker(), worker()]);
  const now = Date.now(); results.sort((a, b) => COINS.indexOf(a[0]) - COINS.indexOf(b[0]));
  grid.innerHTML = results.map(([coin, data]) => { const r = calcRegime(data.candles, { now }); return card(coin, data, r, companionSignals(data.candles.filter((c) => c.timestamp + 86400000 <= now))); }).join('');
  status.textContent = `${new Date().toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })} 계산 · 확정 일봉 종가 기준`;
}
function init() {
  root.addEventListener('click', (e) => { const b = e.target.closest('.rg-badge'); if (!b) return; const d = document.getElementById(b.getAttribute('aria-controls')); const open = d.hidden; d.hidden = !open; b.setAttribute('aria-expanded', String(open)); });
  window.addEventListener('coin-signal:data-updated', () => render().catch(() => {}));
  render().catch((e) => { root.querySelector('[data-regime-status]').textContent = '국면 계산 실패: ' + e.message; });
}
