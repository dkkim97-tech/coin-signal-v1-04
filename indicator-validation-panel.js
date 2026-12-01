// V2.07 · 보조지표 학습/검증 백테스트 결과 패널 (data/backtest/results-v207.json 표시 전용, 계산·주문 없음)
(function () {
  const root = document.getElementById('indicator-validation-v207');
  if (!root) return;
  const body = root.querySelector('[data-ivp-body]');
  if (!document.getElementById('ivp-style')) { const st = document.createElement('style'); st.id = 'ivp-style'; st.textContent = '.ivp-wrap{overflow-x:auto;max-width:100%;margin:8px 0}.ivp-table{min-width:720px}.ivp-table td,.ivp-table th{text-align:right;white-space:nowrap}.ivp-table td:first-child,.ivp-table th:first-child,.ivp-table td.ivp-label{text-align:left}.ivp-table td.ivp-label{white-space:normal;min-width:220px;max-width:300px}#indicator-validation-v207 details summary{cursor:pointer;color:var(--muted);font-size:13px}.ivp-table tr.ivp-bench td{font-weight:700}.ivp-bench-tag{font-weight:600;color:var(--muted)}'; document.head.appendChild(st); }
  const pct = (x, d = 1) => (x == null || !Number.isFinite(x) ? '—' : (x >= 0 && d !== 0 ? '' : '') + (x * 100).toFixed(d) + '%');
  const sgn = (x) => (x == null || !Number.isFinite(x) ? '—' : (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%');
  const num = (x) => (x == null || !Number.isFinite(x) ? '—' : x.toFixed(2));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NAMES = { MACD1: 'MACD 1', MACD2: 'MACD 2', MACD3: 'MACD 3', MACD4: 'MACD 4 (숏 포함·참고)', MACD5: 'MACD 5 (숏·2배·참고)', TURTLE_S1: '터틀 S1 (20/10)', TURTLE_S2: '터틀 S2 (55/20)' };
  const pretty = (label) => String(label || '').replace(/^\S+ · /, '').replace(/\{fast:(\d+),slow:(\d+)\}/, 'MACD $1/$2').replace(/\{entry:(\d+)\}/, '진입 $1일').replace(/\{exit:(\d+)\}/, '청산 $1일').replace(/\{entry:(\d+),exit:(\d+)\}/, '진입 $1일·청산 $2일')
    .replace('rsi50(진입)', 'RSI>50 확인 후 진입').replace('rsi70(진입)', 'RSI<70일 때만 진입').replace('vol(진입)', '거래량>20일 평균일 때 진입').replace('bbNotUpper(진입)', '볼린저 상단 아래에서만 진입').replace('bbMid(진입)', '볼린저 중심선 위에서 진입')
    .replace(/sma200\(상시\)/, '종가>SMA200일 때만 보유').replace(/sma200\(진입\)/, '종가>SMA200일 때 진입').replace(/변동성(\d+)%/, 'ATR 기준 변동성 $1% 맞춤 비중');
  function cell(v) { return `<td>${sgn(v.medReturn)}</td><td>${pct(v.medMdd)}</td><td>${pct(v.medWin)}</td><td>${num(v.medCalmar)}</td>`; }
  function render(R) {
    const rows = Object.entries(R.strategies).map(([k, s]) => {
      const pick = s.adopted ? (s.trackA && s.trackA.label === s.adopted ? s.trackA : s.trackB) : (s.trackA || s.trackB);
      const status = s.adopted ? '<strong style="color:var(--mint)">채택</strong>' : pick ? '미채택(검증 미통과)' : '후보 없음(학습 조건 미충족)';
      const note = k === 'MACD3' && s.adopted ? '<br><span class="ivp-note">MACD 2 개선안과 같은 규칙(12/26)이 되어 앱·실행기에서는 MACD2_V207 하나로 제공</span>' : '';
      return `<tr><td>${esc(NAMES[k] || k)}</td>${cell(s.baseline.valid)}<td class="ivp-label">${pick ? esc(pretty(pick.label)) : '—'}${note}</td>${pick ? cell(pick.valid) : '<td colspan="4">—</td>'}<td class="ivp-label">${status}${pick ? `<br><span class="ivp-note">칼마 기준 이상 ${pick.coinsBetterOrEqual}/${s.baseline.perCoinValid ? Object.keys(s.baseline.perCoinValid).length : 7}코인</span>` : ''}</td></tr>`;
    }).join('');
    const detail = Object.entries(R.strategies).filter(([, s]) => s.adopted).map(([k, s]) => {
      const pick = s.trackA && s.trackA.label === s.adopted ? s.trackA : s.trackB;
      const coins = Object.keys(s.baseline.perCoinValid);
      return `<details style="margin-top:10px"><summary>${esc(NAMES[k])} → ${esc(pretty(pick.label))} · 코인별 검증 구간</summary><div class="ivp-wrap"><table class="ivp-table"><thead><tr><th>코인</th><th>기간</th><th>수익률 기준→개선</th><th>MDD 기준→개선</th><th>적중률 기준→개선</th><th>거래 수</th></tr></thead><tbody>${coins.map((c) => { const b = s.baseline.perCoinValid[c], p = pick.perCoinValid[c]; return `<tr><td>${c}</td><td>${b.start}~${b.end}</td><td>${sgn(b.totalReturn)} → ${sgn(p.totalReturn)}</td><td>${pct(b.mdd)} → ${pct(p.mdd)}</td><td>${pct(b.winRate)} → ${pct(p.winRate)}</td><td>${b.trades} → ${p.trades}</td></tr>`; }).join('')}</tbody></table></div></details>`;
    }).join('');
    const pre = R.preForecast ? Object.entries(R.preForecast).map(([k, v]) => { const g = v.grid[0]; return `<tr><td class="ivp-label">${esc(NAMES[k] || k)} D−5·80%</td><td>${pct(g.train.rate)} (${g.train.elig}일)</td><td>${pct(g.valid.rate)} (${g.valid.elig}일)</td><td class="ivp-label">${v.adopted ? '채택' : '기준 유지(상향 후보가 학습에서 더 낫지 않음)'}</td></tr>`; }).join('') : '';
    const pf = R.patternForecast;
    const pfRow = pf ? `<tr><td>유사 패턴(60봉) 다음 날 방향</td><td>${pct(pf.baseline.train.dirHit)} (${pf.baseline.train.dirN}건)</td><td>${pct(pf.baseline.valid.dirHit)} (${pf.baseline.valid.dirN}건) · 항상 한 방향 ${pct(pf.naiveValidAll)}</td><td class="ivp-label">${pf.adopted ? '채택' : '미채택 — 단순 기준과 차이 없음'}</td></tr>` : '';
    const holdApi = (typeof globalThis !== 'undefined' && globalThis.CoinSignalIvpHold) || (typeof window !== 'undefined' && window.CoinSignalIvpHold);
    const holdHtml = (() => {
      if (!R.holdValid && !R.holdTrain) return '';
      const coins = (holdApi && holdApi.COINS) || ['BTC', 'ETH', 'XRP', 'LINK', 'XLM', 'UNI', 'ONDO'];
      const rows = holdApi ? holdApi.holdCoinRows(R.holdTrain, R.holdValid, coins) : coins.map((coin) => ({ coin, train: (R.holdTrain || {})[coin] || null, valid: (R.holdValid || {})[coin] || null }));
      const period = (row) => (holdApi && holdApi.periodLabel(row)) || (row && row.start && row.end ? row.start + '~' + row.end : null);
      const cells = (row) => row ? `<td>${esc(period(row))}</td><td>${sgn(row.totalReturn)}</td><td>${pct(row.mdd)}</td><td>${num(row.calmar)}</td>` : '<td>—</td><td>—</td><td>—</td><td>—</td>';
      const bodyRows = rows.map((r) => `<tr><td>${esc(r.coin)}</td>${cells(r.train)}${cells(r.valid)}</tr>`).join('');
      const sT = holdApi ? holdApi.holdSummary(R.holdTrain) : null;
      const sV = holdApi ? holdApi.holdSummary(R.holdValid) : null;
      const med = (s) => s && s.coins ? `<td>${s.coins}코인 중앙값</td><td>${sgn(s.medReturn)}</td><td>${pct(s.medMdd)}</td><td>${num(s.medCalmar)}</td>` : '<td>—</td><td>—</td><td>—</td><td>—</td>';
      const medRow = (sT || sV) ? `<tr class="ivp-bench"><td>중앙값</td>${med(sT)}${med(sV)}</tr>` : '';
      return `
      <h3 style="margin-top:16px">단순보유 <span class="ivp-bench-tag">(비교 기준 · 전략 순위에 포함하지 않음)</span></h3>
      <p class="ivp-note">같은 학습·검증 구간에 첫 유효봉의 다음 날 시가에 매수해 마지막 종가까지 보유한 결과입니다. 수수료 0.05%·슬리피지 0.08%는 위 전략과 같습니다. 거래는 1건이라 적중률은 표시하지 않습니다.</p>
      <div class="ivp-wrap"><table class="ivp-table"><thead><tr><th rowspan="2">코인</th><th colspan="4">학습 구간</th><th colspan="4">검증 구간</th></tr><tr><th>기간</th><th>수익률</th><th>MDD</th><th>칼마</th><th>기간</th><th>수익률</th><th>MDD</th><th>칼마</th></tr></thead><tbody>${bodyRows}${medRow}</tbody></table></div>`;
    })();
        body.innerHTML = `
      <p class="ivp-note">검증 구간 ${esc(R.windows.valid)} · 학습 구간 ${esc(R.windows.train)} · 수수료 0.05%·슬리피지 0.08% · 종가 판정→다음 날 시가 체결 · 7코인 중앙값(UNI·ONDO는 상장 후 200일 이후만). 적중률 = 진입~청산 한 번의 거래가 이익으로 끝난 비율. 칼마 = CAGR ÷ MDD. 후보 ${R.candidatesTestedTotal}개 시험 · 생성 ${esc(R.generatedAtKST)}.</p>
      <div class="ivp-wrap"><table class="ivp-table"><thead><tr><th rowspan="2">전략</th><th colspan="4">기준 (검증 구간)</th><th rowspan="2">개선 후보(학습 구간에서 선택)</th><th colspan="4">후보 (검증 구간)</th><th rowspan="2">판정</th></tr><tr><th>수익률</th><th>MDD</th><th>적중률</th><th>칼마</th><th>수익률</th><th>MDD</th><th>적중률</th><th>칼마</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${detail}
      ${holdHtml}
      <h3 style="margin-top:16px">예측 신호 적중률</h3>
      <div class="ivp-wrap"><table class="ivp-table"><thead><tr><th>예측</th><th>학습</th><th>검증</th><th>판정</th></tr></thead><tbody>${pre}${pfRow}</tbody></table></div>
      <p class="ivp-note">채택 규칙: 검증 구간에서 칼마 중앙값이 기준보다 높고, 과반 코인에서 칼마가 기준 이상이며, 적중률 중앙값이 5%p 넘게 떨어지지 않을 때만 채택. MACD 4·5의 숏은 선물식 계산이며 펀딩비·청산은 빠져 있습니다. 재현: <code>node scripts/fetch-upbit-daily.mjs && node scripts/backtest-indicators.mjs</code></p>`;
  }
  fetch('/data/backtest/results-v207.json', { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(render)
    .catch((e) => { body.innerHTML = `<p class="ivp-note">검증 결과를 불러오지 못했습니다: ${esc(e.message)}</p>`; });
})();
