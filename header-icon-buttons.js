// V2.08.1 · 상단 우측 정사각형 아이콘 버튼(업데이트·화면 캡처 복사·화면 캡처 PDF 저장).
// 버튼의 기능·클릭 처리는 그대로 두고, 이름(title/aria-label)과 진행 상태(data-state)만 붙인다.
(function headerIconButtons(){
  const defs=[['.header-actions .update-button','업데이트'],['.header-actions .copy-button','화면 캡처 복사'],['.header-actions .pdf-button','화면 캡처 PDF 저장']];
  function stateOf(btn){
    const t=(btn.textContent||'').trim();
    if(btn.classList.contains('is-error')||/실패|제한/.test(t))return 'error';
    if(/완료/.test(t))return 'done';
    if(btn.disabled||/중…|중\.\.\.|전환…|\d+\/\d+/.test(t))return 'busy';
    return 'idle';
  }
  function sync(btn,name){
    const t=(btn.textContent||'').trim(),s=stateOf(btn);
    btn.dataset.state=s;
    const label=s==='idle'?name:`${name} · ${t.replace(/^[↻✓]\s*/,'')}`;
    if(btn.title!==label)btn.title=label;
    if(btn.getAttribute('aria-label')!==label)btn.setAttribute('aria-label',label);
  }
  function init(){
    for(const [sel,name] of defs){
      const btn=document.querySelector(sel); if(!btn||btn.dataset.iconButton)continue;
      btn.dataset.iconButton='true'; btn.classList.add('icon-square');
      sync(btn,name);
      new MutationObserver(()=>sync(btn,name)).observe(btn,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['disabled','class']});
    }
    const live=document.querySelector('.header-actions .update-status'); if(live&&!live.hasAttribute('aria-live'))live.setAttribute('aria-live','polite');
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true}); else init();
})();
