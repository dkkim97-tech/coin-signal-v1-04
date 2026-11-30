// V2.08.4 · 상단 우측 정사각형 아이콘 버튼(업데이트·화면 캡처 복사·화면 캡처 PDF 저장)과 같은 크기 버튼 줄.
// 메인·코인별 분석·반감기 상관관계 창 공통. 버튼의 기능·클릭 처리는 그대로 두고, 위치·이름(title/aria-label)·진행 상태(data-state)만 붙인다.
(function headerIconButtons(){
  const ROW='.investment-mode-badge,.investment-mode-link,.rate-dashboard-button,.back-link,.back-button,#app-release-notes,.rc-launch';
  const defs=[['refresh','.header-actions .update-button, .header-actions #refresh-latest-data','업데이트'],['copy','.header-actions .copy-button','화면 캡처 복사'],['pdf','.header-actions .pdf-button','화면 캡처 PDF 저장']];
  function stateOf(btn){
    const t=(btn.textContent||'').trim();
    if(btn.classList.contains('is-error')||/실패|제한/.test(t))return 'error';
    if(/완료/.test(t))return 'done';
    if(btn.disabled||/중…|중\.\.\.|중 \d|전환…|\d+\/\d+/.test(t))return 'busy';
    return 'idle';
  }
  function sync(btn,name){
    const t=(btn.textContent||'').trim().replace(/^[↻✓]\s*/,''),s=stateOf(btn);
    btn.dataset.state=s;
    const label=s==='idle'||t===name?name:`${name} · ${t}`;
    if(btn.title!==label)btn.title=label;
    if(btn.getAttribute('aria-label')!==label)btn.setAttribute('aria-label',label);
  }
  // 코인별 분석 페이지: 본문 위쪽 '최신 자료 갱신' 줄의 버튼·상태·이동 링크를 상단 버튼 영역으로 옮긴다(요소 그대로 이동, 기능 동일).
  function adoptUpdateRow(actions){
    const row=document.querySelector('.data-update-row'); if(!row||row.dataset.adopted)return;
    const refresh=row.querySelector('#refresh-latest-data'), status=row.querySelector('#latest-data-status'), back=row.querySelector('.back-link');
    if(refresh)actions.prepend(refresh);
    if(back)actions.appendChild(back);
    if(status){status.classList.add('hdr-note');actions.appendChild(status);}
    row.dataset.adopted='true';
    if(!row.querySelector('*'))row.hidden=true;
  }
  function layout(actions){
    const n=actions.querySelectorAll(ROW).length; if(n)actions.style.setProperty('--hdr-cols',String(n));
    for(const [icon,sel,name] of defs){
      const btn=document.querySelector(sel); if(!btn||btn.dataset.iconButton)continue;
      btn.dataset.iconButton='true'; btn.dataset.icon=icon; btn.classList.add('icon-square');
      sync(btn,name);
      new MutationObserver(()=>sync(btn,name)).observe(btn,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['disabled','class']});
    }
    const live=actions.querySelector('.update-status,#latest-data-status'); if(live&&!live.hasAttribute('aria-live'))live.setAttribute('aria-live','polite');
  }
  function init(){
    const actions=document.querySelector('body > header .header-actions'); if(!actions||actions.dataset.iconLayout)return;
    actions.dataset.iconLayout='true';
    adoptUpdateRow(actions); layout(actions);
    new MutationObserver(()=>layout(actions)).observe(actions,{childList:true,subtree:true});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true}); else init();
})();
