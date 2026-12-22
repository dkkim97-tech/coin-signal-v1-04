// V2.09 · 통합 자동매매 제어판(업비트 현물 · 비트겟 선물) 안전장치 화면. 진단·모의 계산·연결 안내 전용.
// 주문 전송·서버 설정 변경 기능이 없습니다. /api/trading 은 GET(연결 여부 조회)만 호출합니다.
import { SAFE_DEFAULTS, LIVE_CONFIRM_PHRASE, checkLiveConfirmation, checkDailyDuplicate, confirmedDailyKey, stopLossChecklist, liquidationProximity, estimateLiquidation, futuresDailyGuard, diagnoseOrderBlocks, CONNECTION_GUIDE, FUTURES_DAILY_DEFAULTS } from './unified-safety.mjs';

const root = document.getElementById('unified-safety');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (id) => { const v = root.querySelector(id)?.value; return v === '' || v == null ? null : Number(v); };
const yn = (b) => b ? '<span class="us-ok">열림</span>' : '<span class="us-lock">잠김(기본값)</span>';

function init() {
  root.innerHTML = `
  <details class="us-wrap" open>
    <summary><span class="us-kicker">V2.09 · 통합 자동매매 제어판</span><strong>업비트 현물 · 비트겟 선물 안전장치 진단</strong><small>기본값 모의(페이퍼) · 실주문 OFF · 주문 전송 없음</small></summary>
    <div class="us-body">
      <div class="us-card" data-us-conn><p class="us-muted">실행 서버 연결 상태 확인 중…</p></div>
      <div class="us-grid">
        <div class="us-card">
          <h3>① 기본 안전 설정</h3>
          <ul class="us-list">
            <li>시작 모드: <b>모의(페이퍼)</b></li>
            <li>TRADING_ENABLED: <b>false</b></li>
            <li>UPBIT_LIVE_ENABLED: <b>false</b></li>
            <li>BITGET_LIVE_ENABLED: <b>false</b></li>
            <li>BITGET_DEMO: <b>true</b></li>
          </ul>
          <h3>② 실주문 전환 확인 문구 (coin1)</h3>
          <label>거래소 <select data-us-ex><option value="upbit">업비트 현물</option><option value="bitget">비트겟 선물</option></select></label>
          <label>확인 문구 <input data-us-phrase type="text" placeholder="${esc(LIVE_CONFIRM_PHRASE.upbit)}" autocomplete="off"></label>
          <p data-us-phrase-out class="us-muted">문구를 입력하면 일치 여부만 확인합니다(전환 기능 없음).</p>
          <h3>③ 같은 확정 일봉 중복 실행 방지 (coin1)</h3>
          <p>현재 기준 마지막 확정 일봉: <b data-us-daykey></b> <small>(업비트 일봉은 09:00 KST 시작, 09:01 KST 이후 확정 처리)</small></p>
          <label>마지막 실행 일봉 <input data-us-lastrun type="date"></label>
          <p data-us-dup class="us-muted"></p>
        </div>
        <div class="us-card">
          <h3>④ 거래소 부착 손절(SL) 점검 (coin2 · 선물)</h3>
          <div class="us-row">
            <label>방향 <select data-sl-side><option value="long">롱</option><option value="short">숏</option></select></label>
            <label>진입가 <input data-sl-entry type="number" step="any" value="60000"></label>
            <label>손절가 <input data-sl-stop type="number" step="any" value="57000"></label>
            <label>현재가 <input data-sl-mark type="number" step="any" value="60000"></label>
            <label>레버리지 <input data-sl-lev type="number" step="any" value="2" min="1"></label>
          </div>
          <label class="us-check"><input data-sl-attached type="checkbox"> 거래소에 손절 주문 부착됨(주문번호 확인)</label>
          <ul class="us-list" data-sl-out></ul>
          <h3>⑤ 청산 근접 경고 (coin2 · 선물)</h3>
          <p data-liq-out class="us-muted"></p>
          <h3>⑥ 선물 일일 한도 (coin2)</h3>
          <div class="us-row">
            <label>오늘 주문 수 <input data-fg-orders type="number" value="0" min="0"></label>
            <label>오늘 시작 자산 <input data-fg-start type="number" value="1000"></label>
            <label>현재 자산 <input data-fg-equity type="number" value="1000"></label>
          </div>
          <p data-fg-out class="us-muted">기본 한도: 하루 ${FUTURES_DAILY_DEFAULTS.maxDailyOrders}회 · 일일 손실 ${FUTURES_DAILY_DEFAULTS.dailyLossPct}%</p>
        </div>
      </div>
      <div class="us-card">
        <h3>⑦ "주문이 막힌 이유" 진단 (coin2)</h3>
        <div class="us-row">
          <label>진단 거래소 <select data-dg-ex><option value="upbit">업비트 현물</option><option value="bitget">비트겟 선물</option></select></label>
          <label>요청 모드 <select data-dg-mode><option value="paper">모의(기본값)</option><option value="live">실주문</option></select></label>
          <label class="us-check"><input data-dg-auto type="checkbox"> 화면 자동매매 ON 가정</label>
        </div>
        <div data-dg-out></div>
      </div>
      <details class="us-card"><summary>실행 서버 연결 가이드</summary><ol class="us-list">${CONNECTION_GUIDE.map((g) => `<li>${esc(g)}</li>`).join('')}</ol></details>
      <p class="us-muted">투자 판단의 최종 책임은 사용자 본인에게 있습니다. 본 화면은 정보 제공 목적이며 투자 권유가 아닙니다.</p>
    </div>
  </details>`;
  const $ = (s) => root.querySelector(s);
  let configured = null;
  const state = { lastRunKey: null };

  function paintPhrase() {
    const ex = $('[data-us-ex]').value, r = checkLiveConfirmation(ex, $('[data-us-phrase]').value);
    $('[data-us-phrase]').placeholder = LIVE_CONFIRM_PHRASE[ex];
    $('[data-us-phrase-out]').innerHTML = $('[data-us-phrase]').value ? (r.ok ? '<span class="us-ok">일치</span> · ' : '<span class="us-lock">불일치</span> · ') + esc(r.reason) : '문구를 입력하면 일치 여부만 확인합니다(전환 기능 없음).';
  }
  function paintDup() {
    $('[data-us-daykey]').textContent = confirmedDailyKey(Date.now());
    const v = $('[data-us-lastrun]').value || null;
    const d = checkDailyDuplicate({ lastRunKey: v, now: Date.now() });
    state.lastRunKey = v;
    $('[data-us-dup]').innerHTML = (d.duplicate ? '<span class="us-lock">중복 · 건너뜀</span> · ' : '<span class="us-ok">실행 가능</span> · ') + esc(d.reason);
  }
  function futuresInputs() {
    const side = $('[data-sl-side]').value, entry = num('[data-sl-entry]'), lev = num('[data-sl-lev]') || 2, mark = num('[data-sl-mark]');
    const liq = estimateLiquidation({ side, entryPrice: entry, leverage: lev });
    return { side, liq, stop: { side, entryPrice: entry, stopPrice: num('[data-sl-stop]'), attached: $('[data-sl-attached]').checked, stopOrderId: $('[data-sl-attached]').checked ? '모의-확인' : null, markPrice: mark, liquidationPrice: liq }, liquidation: { side, markPrice: mark, liquidationPrice: liq }, ordersToday: num('[data-fg-orders]') || 0, dayStartEquity: num('[data-fg-start]'), equity: num('[data-fg-equity]') };
  }
  function paintFutures() {
    const f = futuresInputs();
    const s = stopLossChecklist(f.stop);
    $('[data-sl-out]').innerHTML = s.items.map((x) => `<li>${x.pass === true ? '✅' : x.pass == null ? '➖' : '❌'} ${esc(x.label)}${x.value != null ? ' (' + x.value + '%)' : ''}</li>`).join('') + `<li><b>${s.pass ? '<span class="us-ok">손절 점검 통과</span>' : '<span class="us-lock">손절 점검 미통과</span>'}</b></li>`;
    const q = liquidationProximity(f.liquidation);
    $('[data-liq-out]').innerHTML = `추정 청산가(격리 ${esc($('[data-sl-lev]').value)}배 근사): <b>${f.liq ? Math.round(f.liq).toLocaleString('ko-KR') : '–'}</b> · <span class="us-lv-${q.level}">${esc(q.message)}</span>`;
    const g = futuresDailyGuard(f);
    $('[data-fg-out]').innerHTML = (g.allow ? '<span class="us-ok">한도 이내</span>' : '<span class="us-lock">한도 초과 · 신규 주문 중지</span>') + ` · 오늘 주문 ${g.ordersToday}회 · 오늘 손익 ${g.lossPct == null ? '–' : (-g.lossPct).toFixed(2) + '%'}` + (g.reasons.length ? '<br>' + g.reasons.map(esc).join('<br>') : '');
  }
  function paintDiag() {
    const ex = $('[data-dg-ex]').value;
    const env = { TRADING_ENABLED: String(SAFE_DEFAULTS.TRADING_ENABLED), UPBIT_LIVE_ENABLED: String(SAFE_DEFAULTS.UPBIT_LIVE_ENABLED), BITGET_LIVE_ENABLED: String(SAFE_DEFAULTS.BITGET_LIVE_ENABLED), BITGET_DEMO: String(SAFE_DEFAULTS.BITGET_DEMO) };
    const f = futuresInputs();
    const d = diagnoseOrderBlocks({ exchange: ex, gatewayConfigured: configured === true, env, automationOn: $('[data-dg-auto]').checked, mode: $('[data-dg-mode]').value, confirmation: $('[data-us-phrase]').value, lastRunKey: state.lastRunKey ?? undefined, futures: ex === 'bitget' ? f : undefined });
    $('[data-dg-out]').innerHTML = `<p><b>${d.blocked ? '<span class="us-lock">주문 차단 상태</span>' : '<span class="us-ok">차단 사유 없음</span>'}</b> · ${ex === 'bitget' ? '비트겟 선물' : '업비트 현물'} · ${d.mode === 'live' ? '실주문 요청' : '모의 모드'}</p>`
      + (d.blocks.length ? '<ul class="us-list">' + d.blocks.map((b) => `<li>⛔ ${esc(b.text)} <small>${esc(b.code)}</small></li>`).join('') + '</ul>' : '')
      + (d.notes.length ? '<ul class="us-list us-muted">' + d.notes.map((n) => `<li>ℹ ${esc(n)}</li>`).join('') + '</ul>' : '');
  }
  const all = () => { paintPhrase(); paintDup(); paintFutures(); paintDiag(); };
  root.addEventListener('input', all); root.addEventListener('change', all);
  all();
  fetch('/api/trading', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
    configured = j.configured === true;
    $('[data-us-conn]').innerHTML = `<b>실행 서버 연결: ${configured ? '<span class="us-ok">연결됨(configured:true)</span>' : '<span class="us-lock">미연결(configured:false)</span>'}</b> · ${esc(j.message || '')}` + (configured ? '' : '<p class="us-muted">서버가 연결되지 않아도 아래 안전장치 진단과 모의 계산은 그대로 사용할 수 있습니다.</p>');
  }).catch(() => { configured = false; $('[data-us-conn]').innerHTML = '<b>실행 서버 연결: <span class="us-lock">확인 불가</span></b> · 정적 화면으로 안전장치 진단만 표시합니다.'; }).finally(paintDiag);
}
if (root) init();
