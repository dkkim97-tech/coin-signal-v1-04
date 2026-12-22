// V2.09 · 단일 앱 통합 허브 바. 현물 시그널(국면 연동 A) · 선물 연구 대시보드 · 통합 자동매매 제어판으로 한 번에 이동합니다.
// 표시·이동 전용이며 주문 기능이 없습니다.
(function () {
  if (document.getElementById('v209-hub')) return;
  const header = document.querySelector('header');
  if (!header) return;
  const path = decodeURIComponent(location.pathname || '');
  const futures = /(^|\/)futures(\/|$)/i.test(path) || new URLSearchParams(location.search).get('mode') === 'futures';
  const prefix = /^\/futures(\/|$)/i.test(path) ? '/futures/' : '';
  const research = prefix + 'futures-research.html';
  const style = document.createElement('style');
  style.textContent = `
  .v209-hub{max-width:1180px;margin:0 auto 16px;padding:10px 12px;border:1px solid #2e5a49;border-radius:14px;background:linear-gradient(90deg,rgba(114,242,189,.10),rgba(114,242,189,.03));display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .v209-hub .v209-hub-title{font-size:12px;font-weight:900;letter-spacing:.04em;color:#72f2bd;margin-right:4px;white-space:nowrap}
  .v209-hub a{flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:center;gap:6px;padding:9px 8px;border-radius:10px;text-decoration:none;font-weight:800;font-size:13px;border:1px solid #3b6858;background:#10251d;color:#d9eee4;text-align:center;line-height:1.3}
  .v209-hub a:hover,.v209-hub a:focus-visible{background:#72f2bd;color:#06231a;outline:none}
  .v209-hub a small{font-weight:600;opacity:.8}
  #regime-advisor-a,#unified-safety{scroll-margin-top:12px}
  .ra-panel{margin-top:18px;padding:20px}
  .ra-panel h2{margin:4px 0 6px}.ra-lead{color:var(--muted,#9fb8ad);margin:0 0 10px;line-height:1.55;font-size:13px}
  .ra-table{width:100%;border-collapse:collapse;font-size:13px;table-layout:fixed}
  .ra-table th,.ra-table td{padding:7px 4px;border-bottom:1px solid rgba(255,255,255,.08);text-align:center;word-break:keep-all}
  .ra-table thead th{font-size:12px;color:#b9d6c9}
  .ra-table tbody th{text-align:left;font-weight:800}
  .ra-table small{display:block;font-weight:500;font-size:10px;opacity:.7}
  .ra-num{font-variant-numeric:tabular-nums}.ra-a{color:#72f2bd;font-weight:900}
  .ra-badge{display:inline-block;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:800}
  .ra-trend{background:rgba(114,242,189,.18);color:#72f2bd}.ra-trans{background:rgba(255,200,87,.16);color:#ffc857}.ra-range{background:rgba(140,160,255,.16);color:#a9b6ff}
  .ra-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;max-width:100%}
  .ra-muted,.ra-status{color:#9fb8ad;font-size:12px}
  #unified-safety{margin:0 auto 18px;max-width:1180px}
  .us-wrap{border:1px solid #3b6858;border-radius:14px;background:#0d1f18;color:#d9eee4;padding:12px 14px}
  .us-wrap>summary{cursor:pointer;display:flex;flex-wrap:wrap;gap:8px;align-items:baseline}
  .us-kicker{font-size:11px;font-weight:900;color:#72f2bd;letter-spacing:.04em}
  .us-wrap>summary small{color:#9fb8ad}
  .us-body{margin-top:10px;display:grid;gap:10px}
  .us-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .us-card{border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:10px 12px;background:rgba(255,255,255,.02);font-size:13px;line-height:1.6}
  .us-card h3{margin:8px 0 4px;font-size:13px;color:#bff5df}
  .us-card label{display:inline-flex;flex-direction:column;gap:2px;font-size:12px;margin:3px 6px 3px 0}
  .us-card input,.us-card select{background:#0a1812;color:#e6f5ee;border:1px solid #3b6858;border-radius:6px;padding:4px 6px;max-width:170px}
  .us-card .us-check{flex-direction:row;align-items:center;gap:6px}
  .us-row{display:flex;flex-wrap:wrap}
  .us-list{margin:4px 0;padding-left:18px}
  .us-muted{color:#9fb8ad;font-size:12px}
  .us-ok{color:#72f2bd;font-weight:800}.us-lock{color:#ffb05c;font-weight:800}
  .us-lv-danger,.us-lv-liquidated{color:#ff7b7b;font-weight:800}.us-lv-warning{color:#ffb05c;font-weight:800}.us-lv-watch{color:#ffc857}
  @media(max-width:800px){.us-grid{grid-template-columns:1fr}.v209-hub a{flex:1 1 100%}.ra-table{font-size:11px;min-width:540px}}
  `;
  document.head.appendChild(style);
  const nav = document.createElement('nav');
  nav.id = 'v209-hub';
  nav.className = 'v209-hub';
  nav.setAttribute('aria-label', '코인 시그널 통합 허브');
  nav.innerHTML = `<span class="v209-hub-title">통합 허브 · V2.09</span>
    <a href="#market-regime" data-hub="spot">① 현물 시그널 <small>국면 판정 · 국면 연동 A</small></a>
    <a href="${research}" data-hub="research">② 선물 연구 대시보드 <small>터틀 · 상관 · 5년 비교</small></a>
    <a href="#unified-safety" data-hub="trading">③ 통합 자동매매 제어판 <small>업비트 현물 · 비트겟 선물</small></a>`;
  // 화면 상단: 헤더 바로 위에 둡니다(기존 거래 관리 패널이 헤더 뒤에 끼워 넣어지므로 헤더 앞이 가장 위).
  header.insertAdjacentElement('beforebegin', nav);
  nav.style.marginTop = '12px';
  nav.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    const t = document.querySelector(a.getAttribute('href')); if (!t) return;
    e.preventDefault();
    if (t.id === 'unified-safety') { const d = t.querySelector('details'); if (d) d.open = true; }
    t.scrollIntoView({ behavior: 'smooth', block: 'start' });
    history.replaceState(null, '', a.getAttribute('href'));
  });
  nav.dataset.mode = futures ? 'futures' : 'spot';
})();
