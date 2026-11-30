# V2.08 · 시장 국면 판정

- 코드: `regime/regime.mjs`(순수 함수, 네트워크·DOM 없음), `regime/companion.mjs`(터틀 S2·MACD 2 표시), `regime/regime-panel.mjs`(화면)
- 사용: `calcRegime(ohlc, { now, emaGapAtr = 1, timelineDays = 60 })`
  - `ohlc`: `{timestamp, open, high, low, close}` 또는 `[날짜, 시가, 고가, 저가, 종가]` 배열(오래된 → 최근)
  - `complete:false` 이거나 `now` 기준 아직 안 끝난 봉은 계산에서 빼고 `pending`으로 돌려줌
  - 반환: `score, regime, rawRegime, direction, confirmed, label, guide, checks[5], warnings[], asOf, basis:'종가 기준', bars, pending, timeline[]`
- 점수 0~5, 4~5 추세장 / 2~3 전환 구간 / 0~1 박스권, 2일 연속 확정
- 보조 경고 기준
  - 추세 시작 가능: 현재 ADX > 25 이고 최근 10봉 안에 ADX < 20이 있었음
  - 변동성 축소, 돌파 대기: 현재 볼린저 폭이 최근 126봉 중 하위 20% 이하
  - RSI 참고(최근 20봉): 40~80 유지(최고 > 60) 상승 추세, 20~60 유지(최저 < 40) 하락 추세, 30~70 왕복 박스권
- 명세와 다른 점: EMA 정렬에 |EMA20−EMA121| ≥ 1×ATR14 조건을 넣었습니다. 순서만 비교하면 순수 사인파 박스에서도 단기 EMA가 진폭이 커서 늘 정렬로 잡혀(시험 결과 2~3점) 박스권 시험(0~1점)을 통과하지 못했습니다. BTC 3년 비율 영향: 추세장 45.9% → 44.6%, 전환 43.9% → 45.3%, 박스권 10.1% 그대로. `emaGapAtr: 0`으로 명세 그대로 돌릴 수 있습니다.
- 점검: `node scripts/regime-btc-check.mjs --fetch --out=docs/regime-btc-3y.md`
