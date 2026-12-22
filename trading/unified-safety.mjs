// V2.09 · 업비트(현물)·비트겟(선물) 통합 자동매매 안전장치. 순수 함수만 있습니다(네트워크·DOM·주문 없음).
// coin1(업비트 로컬 v1.03) 장점: 모의(페이퍼) 기본값, 실주문 전환 확인 문구, 같은 확정 일봉(09:01 KST) 중복 실행 방지.
// coin2(비트겟 선물 로컬) 장점: 거래소 부착 손절 점검, "주문이 막힌 이유" 진단, 청산 근접 경고, 선물 일일 한도.
// 기본값은 항상 모의/OFF 입니다. 이 모듈은 어떤 주문도 보내지 않습니다.

export const SAFE_DEFAULTS = Object.freeze({
  mode: 'paper',                 // 항상 모의로 시작
  TRADING_ENABLED: false,
  UPBIT_LIVE_ENABLED: false,
  BITGET_LIVE_ENABLED: false,
  BITGET_DEMO: true,
});

// ── coin1: 실주문 전환 확인 문구 ─────────────────────────────
export const LIVE_CONFIRM_PHRASE = Object.freeze({ upbit: '업비트 실주문 전환 확인', bitget: '비트겟 실주문 전환 확인' });
export function checkLiveConfirmation(exchange, typed) {
  const expected = LIVE_CONFIRM_PHRASE[exchange];
  if (!expected) return { ok: false, reason: '지원하지 않는 거래소입니다.' };
  const got = String(typed ?? '').trim().replace(/\s+/g, ' ');
  return got === expected ? { ok: true, reason: '확인 문구 일치(그래도 서버 잠금이 모두 열려야 실주문 가능)' } : { ok: false, reason: `확인 문구가 다릅니다. 정확히 "${expected}"를 입력해야 합니다.` };
}

// ── coin1: 같은 확정 일봉 중복 실행 방지 (업비트 일봉 = 09:00 KST 시작, 09:01 KST 이후 확정 처리) ──
const KST = 9 * 3600e3, DAY = 86400000;
// 마지막으로 "확정된" 업비트 일봉의 시작일(UTC 날짜 문자열). 09:01 KST 전이면 전전 봉이 마지막 확정 봉.
export function confirmedDailyKey(now = Date.now()) {
  const k = new Date(now + KST);               // KST 벽시계를 UTC 필드로 읽음
  const minutes = k.getUTCHours() * 60 + k.getUTCMinutes();
  const startToday = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()); // 오늘 09:00 KST에 시작한 봉의 UTC 날짜 = KST 날짜
  const offsetDays = minutes >= 9 * 60 + 1 ? 1 : 2;  // 09:01 이후: 어제 시작한 봉이 확정, 이전: 그제 시작한 봉이 확정
  return new Date(startToday - offsetDays * DAY).toISOString().slice(0, 10);
}
export function checkDailyDuplicate({ lastRunKey = null, now = Date.now() } = {}) {
  const key = confirmedDailyKey(now);
  if (lastRunKey && lastRunKey === key) return { key, duplicate: true, allow: false, reason: `확정 일봉 ${key} 은(는) 이미 처리했습니다. 다음 09:01 KST 확정 전까지 다시 실행하지 않습니다.` };
  return { key, duplicate: false, allow: true, reason: `확정 일봉 ${key} 기준 실행 가능(이번 봉 첫 실행).` };
}

// ── 서버 잠금 상태(환경변수 값만 해석, 값은 바꾸지 않음) ─────────────
export function lockState(env = {}) {
  const on = (k) => env[k] === 'true' || env[k] === true;
  const demo = env.BITGET_DEMO == null ? true : !(env.BITGET_DEMO === 'false' || env.BITGET_DEMO === false);
  return {
    tradingEnabled: on('TRADING_ENABLED'),
    upbitLive: on('UPBIT_LIVE_ENABLED'),
    bitgetLive: on('BITGET_LIVE_ENABLED'),
    bitgetDemo: demo,
    killSwitch: on('TRADING_KILL_SWITCH'),
    upbitServerEnabled: !on('TRADING_KILL_SWITCH') && on('TRADING_ENABLED') && on('UPBIT_LIVE_ENABLED'),
    bitgetServerEnabled: !on('TRADING_KILL_SWITCH') && on('TRADING_ENABLED') && (demo || on('BITGET_LIVE_ENABLED')),
  };
}

// ── coin2: 거래소 부착 손절(SL) 점검표 ─────────────────────────
export function stopLossChecklist({ side = 'long', entryPrice, stopPrice, attached = false, stopOrderId = null, markPrice = null, liquidationPrice = null } = {}) {
  const n = (v) => Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null;
  const e = n(entryPrice), s = n(stopPrice), m = n(markPrice), l = n(liquidationPrice);
  const items = [];
  items.push({ key: 'hasStop', label: '손절가 입력', pass: s != null });
  const dirOk = e != null && s != null && (side === 'short' ? s > e : s < e);
  items.push({ key: 'direction', label: side === 'short' ? '숏: 손절가가 진입가보다 위' : '롱: 손절가가 진입가보다 아래', pass: dirOk });
  const dist = dirOk ? Math.abs(s - e) / e * 100 : null;
  items.push({ key: 'distance', label: '손절 거리 0.5%~15% 범위', pass: dist != null && dist >= 0.5 && dist <= 15, value: dist == null ? null : Math.round(dist * 100) / 100 });
  items.push({ key: 'attached', label: '거래소에 손절 주문 부착 확인(주문번호 존재)', pass: attached === true && !!stopOrderId });
  let liqOk = null;
  if (l != null && s != null) liqOk = side === 'short' ? s < l : s > l;
  items.push({ key: 'beforeLiq', label: '손절가가 청산가보다 먼저 도달하는 위치', pass: liqOk, optional: l == null });
  if (m != null && s != null) items.push({ key: 'notCrossed', label: '현재가가 아직 손절가를 지나지 않음', pass: side === 'short' ? m < s : m > s });
  const required = items.filter((x) => !x.optional || x.pass != null);
  return { items, pass: required.every((x) => x.pass === true), failed: required.filter((x) => x.pass !== true).map((x) => x.label) };
}

// ── coin2: 청산 근접 경고 ─────────────────────────────────────
// 반환 level: safe / watch(≤15%) / warning(≤8%) / danger(≤4%) / liquidated / unknown
export function liquidationProximity({ side = 'long', markPrice, liquidationPrice } = {}) {
  const m = Number(markPrice), l = Number(liquidationPrice);
  if (!(m > 0) || !(l > 0)) return { level: 'unknown', distancePct: null, message: '현재가와 청산가를 입력하면 청산 근접도를 계산합니다.' };
  const crossed = side === 'short' ? m >= l : m <= l;
  const d = Math.abs(l - m) / m * 100;
  const distancePct = Math.round(d * 100) / 100;
  if (crossed) return { level: 'liquidated', distancePct: 0, message: '현재가가 청산가에 도달했거나 지났습니다.' };
  if (d <= 4) return { level: 'danger', distancePct, message: `청산가까지 ${distancePct}% · 위험: 즉시 비중 축소·증거금 점검을 검토하세요.` };
  if (d <= 8) return { level: 'warning', distancePct, message: `청산가까지 ${distancePct}% · 경고: 손절 부착 여부와 레버리지를 확인하세요.` };
  if (d <= 15) return { level: 'watch', distancePct, message: `청산가까지 ${distancePct}% · 주의 관찰.` };
  return { level: 'safe', distancePct, message: `청산가까지 ${distancePct}% · 여유 있음.` };
}

// 격리 선물 청산가 근사(유지증거금률 mmr, 수수료 무시): 롱 = 진입×(1 − 1/lev + mmr), 숏 = 진입×(1 + 1/lev − mmr)
export function estimateLiquidation({ side = 'long', entryPrice, leverage = 2, mmr = 0.005 } = {}) {
  const e = Number(entryPrice), lev = Number(leverage);
  if (!(e > 0) || !(lev >= 1)) return null;
  return side === 'short' ? e * (1 + 1 / lev - mmr) : e * (1 - 1 / lev + mmr);
}

// ── coin2: 선물 일일 주문/손실 한도 가드레일 ─────────────────────
export const FUTURES_DAILY_DEFAULTS = Object.freeze({ maxDailyOrders: 10, dailyLossPct: 5 });
export function futuresDailyGuard({ ordersToday = 0, dayStartEquity, equity, limits = {} } = {}) {
  const lim = { ...FUTURES_DAILY_DEFAULTS, ...limits };
  const reasons = [];
  if (Number(ordersToday) >= lim.maxDailyOrders) reasons.push(`선물 일일 주문 한도(${lim.maxDailyOrders}회)에 도달했습니다. 오늘 신규 주문을 멈춥니다.`);
  let lossPct = null;
  if (Number(dayStartEquity) > 0 && Number.isFinite(Number(equity))) {
    lossPct = Math.round((1 - Number(equity) / Number(dayStartEquity)) * 10000) / 100;
    if (lossPct >= lim.dailyLossPct) reasons.push(`오늘 손실 ${lossPct}% ≥ 일일 손실 한도 ${lim.dailyLossPct}% · 오늘 신규 주문을 멈춥니다.`);
  }
  return { allow: reasons.length === 0, limits: lim, ordersToday: Number(ordersToday), lossPct, reasons };
}

// ── coin2: "주문이 막힌 이유" 진단 ─────────────────────────────
// input: { exchange:'upbit'|'bitget', gatewayConfigured:boolean, env:{}, automationOn:boolean, mode:'paper'|'live',
//          confirmation:'', lastRunKey, now, externalOpenOrders:boolean, externalPosition:boolean, killSwitch:boolean,
//          futures:{ordersToday, dayStartEquity, equity, stop:{...}} }
export function diagnoseOrderBlocks(input = {}) {
  const ex = input.exchange === 'bitget' ? 'bitget' : 'upbit';
  const locks = lockState(input.env || {});
  const blocks = [], notes = [];
  if (input.gatewayConfigured === false) blocks.push({ code: 'GATEWAY_NOT_CONFIGURED', text: '실행 서버(고정 IP 워커)가 연결되어 있지 않습니다. 현재는 공개 시세와 주문 계산만 가능합니다.' });
  if (locks.killSwitch || input.killSwitch) blocks.push({ code: 'KILL_SWITCH', text: '킬스위치가 켜져 있어 모든 신규 주문이 중지됩니다.' });
  if (!locks.tradingEnabled) blocks.push({ code: 'TRADING_DISABLED', text: 'TRADING_ENABLED=false (기본값) · 서버 실주문 잠금이 닫혀 있습니다.' });
  if (ex === 'upbit' && !locks.upbitLive) blocks.push({ code: 'UPBIT_LIVE_DISABLED', text: 'UPBIT_LIVE_ENABLED=false (기본값) · 업비트 실주문이 잠겨 있습니다.' });
  if (ex === 'bitget' && !locks.bitgetDemo && !locks.bitgetLive) blocks.push({ code: 'BITGET_LIVE_DISABLED', text: 'BITGET_DEMO=false 이고 BITGET_LIVE_ENABLED=false · 비트겟 실행이 잠겨 있습니다.' });
  if (ex === 'bitget' && locks.bitgetDemo) notes.push('비트겟은 데모(모의) 모드입니다. 실계좌 주문은 나가지 않습니다.');
  if (input.automationOn !== true) blocks.push({ code: 'AUTOMATION_OFF', text: '화면 자동매매가 OFF 입니다.' });
  const wantsLive = input.mode === 'live';
  if (!wantsLive) notes.push('모의(페이퍼) 모드가 기본값입니다. 실제 주문은 전송되지 않습니다.');
  else {
    const c = checkLiveConfirmation(ex, input.confirmation);
    if (!c.ok) blocks.push({ code: 'CONFIRM_PHRASE', text: c.reason });
  }
  if (input.lastRunKey !== undefined) { const d = checkDailyDuplicate({ lastRunKey: input.lastRunKey, now: input.now }); if (d.duplicate) blocks.push({ code: 'DUPLICATE_DAILY', text: d.reason }); }
  if (input.externalOpenOrders) blocks.push({ code: 'EXTERNAL_OPEN_ORDERS', text: '앱이 만들지 않은 외부 미체결 주문이 있어 보류합니다.' });
  if (ex === 'bitget' && input.externalPosition) blocks.push({ code: 'EXTERNAL_POSITION', text: '앱이 만들지 않은 외부 포지션이 있어 거절합니다.' });
  if (ex === 'bitget' && input.futures) {
    const g = futuresDailyGuard(input.futures);
    for (const r of g.reasons) blocks.push({ code: 'FUTURES_DAILY_LIMIT', text: r });
    if (input.futures.stop) { const s = stopLossChecklist(input.futures.stop); if (!s.pass) blocks.push({ code: 'STOP_NOT_READY', text: '거래소 부착 손절 점검 미통과: ' + s.failed.join(', ') }); }
    if (input.futures.liquidation) { const q = liquidationProximity(input.futures.liquidation); if (['danger', 'liquidated'].includes(q.level)) blocks.push({ code: 'LIQUIDATION_NEAR', text: q.message }); else if (q.level === 'warning') notes.push(q.message); }
  }
  return { exchange: ex, blocked: blocks.length > 0, mode: wantsLive ? 'live' : 'paper', blocks, notes, locks };
}

// 연결 가이드(서버 미연결 시 표시)
export const CONNECTION_GUIDE = Object.freeze([
  '고정 IP 실행 서버(Linux 워커 또는 PC 실행기 PC-Start.cmd)를 준비합니다.',
  'Vercel 환경변수 TRADE_GATEWAY_URL · TRADE_GATEWAY_TOKEN · TRADE_OPERATOR_TOKEN · TRADING_ALLOWED_ORIGIN 을 설정하면 /api/trading 이 configured:true 가 됩니다.',
  '거래소 API 키는 실행 서버에만 보관하고, 출금 권한은 끄며 허용 IP를 고정합니다.',
  '서버 기본값은 TRADING_ENABLED=false · UPBIT_LIVE_ENABLED=false · BITGET_LIVE_ENABLED=false · BITGET_DEMO=true 입니다.',
  '모의·데모 검증을 마친 뒤 사용자가 직접 서버 잠금을 열고 확인 문구를 입력해야만 실주문이 가능합니다.',
]);
