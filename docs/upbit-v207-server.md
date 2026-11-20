# V2.07 · 업비트 서버 실행기 (전략·리스크 한도 이식)

V2.07 채택 전략과 리스크 한도를 **기존 고정 IP 워커(`server/main.mjs`)** 에 넣었습니다. 별도 로컬 실행기(`scripts/upbit-local-runner.mjs`, `trading/upbit-auto.mjs`, `trading/upbit-client.mjs`)는 이 저장소에 포함하지 않으며, 테스트가 그 파일이 없는지 확인합니다. 한 업비트 계좌에는 이 워커 하나만 주문합니다.

## 실행 흐름 (기존 그대로)

1. Vercel `api/trading.js` → 워커 `POST /command`(Bearer `TRADE_GATEWAY_TOKEN`) → `Controller`.
2. 실행 조건: `TRADING_ENABLED=true` **그리고** `UPBIT_LIVE_ENABLED=true` **그리고** 화면에서 자동매매 ON. 기본값은 모두 꺼짐이라 주문을 보내지 않습니다. 꺼져 있어도 미리보기(조회 전용)는 할 수 있습니다.
3. 미리보기(preview) → 30초 유효 견적 → 시작(arm) → 15초마다 `tick()`.
4. 주문마다 직전에 계좌·미체결을 다시 조회하고, 전체/종목 한도·가용 잔고를 확인한 뒤 지정가(GTC 사다리 또는 IOC)로 보냅니다. 쓰기 요청은 재시도하지 않고, 응답이 애매하면 조회로 확정합니다.
5. 외부(앱이 낸 것이 아닌) 미체결이 있으면 그 종목은 주문을 멈춥니다(미체결 보류).
6. SQLite 배타 잠금으로 같은 장부를 두 프로세스가 열 수 없습니다.

## V2.07에서 추가된 것

| 항목 | 위치 | 동작 |
|---|---|---|
| 전략 21 `MACD 1 V2.07` | `trading/strategies.mjs`, `trading/decision.mjs` | MACD1 + 거래량 진입 필터 + 변동성 3% 비중 조절 |
| 전략 22 `MACD 2 V2.07` | 〃 | MACD2 + RSI>50 진입 필터 + 변동성 3% |
| 전략 23 `터틀 S2 V2.07` | 〃 | 55/20 돌파 + 변동성 4% |
| 신호 엔진 | `trading/signals-v207.mjs` | 백테스트와 같은 코드. 완성 일봉 종가로 판정 |
| 1회 주문 상한 | `server/risk.mjs` `capPlan` | 분할 주문 1건 금액을 줄이기만 함 |
| 하루 주문 횟수 | `Controller.submit` | KST 날짜 기준 전송 건수(`sentAt`) |
| 당일 손실 중지 | `Controller.observeDay/submit` | 그날 첫 평가액 대비 하락 시 신규 매수 차단 |
| 최소 주문 금액 | `capPlan`, `submit` | 업비트 최소(5,000원)와 설정값 중 큰 값 |
| 킬스위치 | `Controller.halted` | 모든 활성화 조건보다 우선. 다음 틱에 앱 미체결 취소 |
| 실행기 1개 | `server/pc-runtime.mjs` | PC 실행기에서 업비트 실행 불가 |

V2.07 전략은 D−5·80% 선행 사다리를 쓰지 않습니다. 목표 비중(0~100%, 연속값)이 바뀐 날만 `CONFIRMED`가 되어 기존 완료 주문 규칙(현재가 ±0.3% 보호 지정가 IOC 5분할, 호가 단위 반올림, 같은 날 재시도 25건 상한)으로 맞춥니다. 시작 직후는 `INITIAL`로 현재 목표에 한 번 맞춥니다.

## 설정 (실행 서버 `deploy/.env`)

```
RISK_MAX_ORDER_KRW=200000
RISK_MAX_DAILY_ORDERS=20
RISK_DAILY_LOSS_PCT=5
RISK_MIN_ORDER_KRW=5000
TRADING_KILL_SWITCH=false
```

잘못된 값(최소 주문 5,000원 미만, 상한 < 최소, 횟수 1~200 밖, 손실 0~50% 밖)이면 워커가 시작하지 않습니다.
예산은 기존 "계좌 전체 한도"(`limits.total`), 종목별 보유 상한은 기존 "종목 한도"(`limits.symbols`)를 그대로 씁니다.

## 테스트

`npm test` → `test/v207-upbit-executor.test.mjs`가 목 거래소(`test/fixtures/upbit-mock.mjs`, JWT 서명·query_hash 검증, IOC 체결 흉내)로 기본값 무주문, 서명된 IOC 주문·호가 단위·1회 상한, 중복 방지, 하루 횟수, 당일 손실, 킬스위치, 외부 미체결 보류, PC 실행기 업비트 차단을 확인합니다. 실거래소와 실제 키는 쓰지 않습니다.

## 한계

- 당일 손실 기준은 "그날 처음 조회된 평가액"이라 입출금이 손익처럼 보이고, 첫 조회 전에 생긴 손실은 반영되지 않습니다.
- 하루 횟수·손실 한도에 걸리면 종목이 `ERROR`가 되어 다음 날 자동으로 풀리지 않습니다. 화면에서 중지 후 다시 시작해야 합니다(보수적 선택).
- 실제 업비트 계좌로는 검증하지 않았습니다. 실주문 전 소액으로 미리보기·`scripts/check-trading.mjs --upbit --private`(주문 전송 없음)을 먼저 확인하세요.
