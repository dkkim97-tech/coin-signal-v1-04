window.COIN_SIGNAL_VERSION = '2.08.1';
(function () {
  const path = decodeURIComponent(window.location.pathname || "");
  const params = new URLSearchParams(window.location.search);
  const isFuturesPath = /(^|\/)futures(\/|$)/i.test(path);
  const isFutures = isFuturesPath || params.get("mode") === "futures";
  let target;
  if (isFutures) {
    params.delete("mode");
    const query = params.toString();
    if (isFuturesPath) {
      const spotPath = path.replace(/(^|\/)futures(?=\/|$)/i, "") || "/";
      target = `${spotPath.startsWith("/") ? spotPath : `/${spotPath}`}${query ? `?${query}` : ""}`;
    } else {
      const fileName = path.split("/").filter(Boolean).pop() || "index.html";
      target = `${fileName}${query ? `?${query}` : ""}`;
    }
  } else {
    const isLocal = window.location.protocol === "file:" || /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);
    const fileName = path.split("/").filter(Boolean).pop() || "index.html";
    if (isLocal) {
      params.set("mode", "futures");
      target = `${fileName}?${params.toString()}`;
    } else {
      const spotPath = path === "/" ? "/" : path;
      target = `/futures${spotPath}${window.location.search}`;
    }
  }
  const header = document.querySelector("header");
  const actions = document.querySelector(".header-actions") || header;
  if (!header || !actions || document.querySelector("[data-investment-mode-switch]")) return;

  document.documentElement.dataset.investmentMode = isFutures ? "futures" : "spot";
  const style = document.createElement("style");
  style.textContent = `
    .investment-mode-row{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}
    .investment-mode-badge{display:inline-flex;align-items:center;gap:7px;padding:7px 11px;border-radius:999px;font-size:12px;font-weight:900;letter-spacing:.04em;border:1px solid rgba(114,242,189,.48);background:rgba(114,242,189,.10);color:#72f2bd}
    [data-investment-mode="futures"] .investment-mode-badge{border-color:rgba(255,176,92,.62);background:rgba(255,176,92,.13);color:#ffb05c}
    .investment-mode-link{display:inline-flex;align-items:center;justify-content:center;padding:10px 14px;border-radius:10px;text-decoration:none;font-weight:900;border:1px solid #ffb05c;background:rgba(255,176,92,.12);color:#ffca86;box-shadow:0 8px 24px rgba(0,0,0,.16)}
    .investment-mode-link:hover{background:#ffb05c;color:#231605}
    .futures-mode-notice{margin:0 auto 18px;max-width:1180px;padding:13px 16px;border:1px solid rgba(255,176,92,.42);border-radius:12px;background:linear-gradient(90deg,rgba(255,176,92,.13),rgba(255,176,92,.04));color:#e9ddd0;font-size:13px;line-height:1.65}
    .futures-mode-notice strong{color:#ffca86}
    .futures-title-tag{display:inline-flex;margin-left:8px;padding:4px 8px;border-radius:7px;background:#ffb05c;color:#241505;font-size:.45em;font-weight:950;vertical-align:middle}
    @media(max-width:800px){.investment-mode-row{justify-content:stretch}.investment-mode-link{width:100%}.investment-mode-badge{justify-content:center;flex:1}}
  `;
  document.head.appendChild(style);

  const row = document.createElement("div");
  row.className = "investment-mode-row";
  row.dataset.investmentModeSwitch = "true";
  row.innerHTML = `<span class="investment-mode-badge">${isFutures ? "비트겟 선물 앱" : "업비트 현물 앱"}</span><a class="investment-mode-link" href="${target}">${isFutures ? "현물 투자 앱으로 돌아가기 →" : "선물 투자 앱 열기 →"}</a>`;
  actions.prepend(row);

  if (isFutures) {
    const originalTitle = document.title;
    const futuresTitle = originalTitle.replace("코인 시그널", "코인 선물 시그널");
    document.title = futuresTitle === originalTitle ? `${originalTitle} · 선물 투자` : futuresTitle;
    const title = header.querySelector("h1");
    if (title) title.insertAdjacentHTML("beforeend", '<span class="futures-title-tag">선물</span>');
  }
})();

if (window.__HALVING_DATA__) {
  const extension = document.createElement('script');
  extension.src = '/halving-latest-costs.js?v=2.02';
  document.body.appendChild(extension);
}
(function publishAppVersion(){
  const version=window.COIN_SIGNAL_VERSION;
  function updateLabels(){
    document.title=/V\d+\.\d+(?:\.\d+)?/i.test(document.title)?document.title.replace(/V\d+\.\d+(?:\.\d+)?/ig,'V'+version):document.title+' · 앱 V'+version;
    const header=document.querySelector('header');
    if(header){const walker=document.createTreeWalker(header,NodeFilter.SHOW_TEXT);let node;while((node=walker.nextNode()))if(!(node.parentElement&&node.parentElement.closest('#app-release-notes'))&&/V2\.0[18](?:\.\d+)?\b/i.test(node.nodeValue))node.nodeValue=node.nodeValue.replace(/V2\.0[18](?:\.\d+)?\b/ig,'V'+version);}
    document.querySelectorAll('.tc-kicker').forEach(el=>{el.textContent='COIN SIGNAL · V'+version;});
    if(!header||document.getElementById('app-release-notes'))return;
    const notes=document.createElement('details');notes.id='app-release-notes';notes.style.cssText='border:1px solid #3b6858;border-radius:9px;padding:10px 14px;color:#d9eee4;background:#10251d;font-size:12px;line-height:1.7;max-width:560px';
    notes.innerHTML=`<summary style="cursor:pointer;font-weight:800">앱 V${version} · 업데이트 내역</summary><div class="app-notes-body"><p style="margin:8px 0">2026-12-01 V2.08.1</p><ul style="padding-left:18px;margin:0 0 8px"><li>상단 버튼 크기 통일: 업데이트·화면 캡처 복사·화면 캡처 PDF 저장은 우측 상단 정사각형 아이콘 버튼, 나머지 버튼은 같은 크기로 한 줄(좁은 화면은 2열)</li><li>선물 화면 안내 박스와 기존 앱 안내 박스 2개 삭제</li><li>전체 수치 표가 ‘수익률 표시 연도 기간’(시작 연도~종료 연도)에 맞춰 기간·거래·수익률·MDD·승률·PF 다시 계산</li><li>업비트 시세 호출 제한(429) 시 잠시 쉬고 다시 조회</li><li>BTC 등 코인별 분석 창과 비트코인 반감기 상관관계 창도 같은 버튼 정렬 적용</li></ul><p style="margin:8px 0">2026-11-30 V2.08</p><ul style="padding-left:18px;margin:0 0 8px"><li>시장 국면 판정(추세장·전환 구간·박스권) 자산 카드·배지·세부 항목·최근 60일 색 띠 추가</li><li>국면과 터틀 S2·MACD 2 신호 함께 표시 (주문 연결 없음)</li></ul><p style="margin:8px 0">2026-11-20 V2.07</p><ul style="padding-left:18px;margin:0 0 8px"><li>업비트 서버 실행기에 V2.07 채택 전략(MACD 1·2 V2.07, 터틀 S2 V2.07) 추가</li><li>업비트 리스크 한도 추가: 1회 주문 금액·하루 주문 횟수·당일 손실 중지·최소 주문 금액, 킬스위치</li><li>보조지표 학습/검증 백테스트 결과 패널 (업비트 공개 일봉)</li></ul><p style="margin:8px 0">2026-10-28 업데이트</p><ul style="padding-left:18px;margin:0"><li>현물·선물 거래 관리 영역 전체를 제목으로 접기·펼치기 (입력값 유지)</li><li>12종목 봉차트·MACD 휠 기간 연동 직접 로딩, 미세 스크롤 확대·축소 및 표시 날짜 범위 안내</li><li>Windows PC 전용 실행기: 시작 시 OFF·절전 감지·미체결 취소 후 종료 및 설정 안내</li><li>유사 패턴·다음 봉 확률 분석을 최근 60봉으로 확대 (최근 5봉 가중치 ×3 유지)</li>
      <li>단순 보유·EMA 35일과 MACD 전략을 12종목에서 비교</li>
      <li>최근 180일·360일 비용 반영 추천 팝업: 수익률·최대 낙폭·선정 이유</li>
      <li>반감기 중첩 차트: 최신 일봉·현재가 잠정 끝점, 비용 설정 유지 및 새로고침 반영</li>
      <li>봉차트·MACD 휠 확대/축소, 드래그 이동, 시간축 동기화</li>
      <li>봉차트 가격축의 억 단위를 소수점 두 자리로 표시 (1.00억)</li>
      <li>업비트 현물·비트겟 선물 자동매매 연결 코드와 서버 설치 구성 준비. 실거래에는 별도 서버·API 연결 필요</li>
    </ul></div>`;
    (header.querySelector('.header-actions')||header).appendChild(notes);
  }
  updateLabels();
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',updateLabels,{once:true});
})();
