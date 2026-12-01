// V2.08 · 보조지표 검증 패널의 단순보유(비교 기준) 행 정리. 표시 전용(계산·주문 없음).
// 수치 출처: data/backtest/results-v207.json 의 holdTrain / holdValid (scripts/backtest-indicators.mjs).
(function (root) {
  const COINS = ['BTC', 'ETH', 'XRP', 'LINK', 'XLM', 'UNI', 'ONDO'];
  function median(a) {
    const x = a.filter((v) => v != null && Number.isFinite(v)).sort((p, q) => p - q);
    if (!x.length) return null;
    const m = x.length >> 1;
    return x.length % 2 ? x[m] : (x[m - 1] + x[m]) / 2;
  }
  function holdSummary(perCoin) {
    const v = Object.values(perCoin || {});
    return {
      coins: v.length,
      medReturn: median(v.map((r) => r.totalReturn)),
      medMdd: median(v.map((r) => r.mdd)),
      medCalmar: median(v.map((r) => r.calmar)),
    };
  }
  function holdCoinRows(holdTrain, holdValid, coins = COINS) {
    return coins.map((coin) => ({
      coin,
      train: (holdTrain && holdTrain[coin]) || null,
      valid: (holdValid && holdValid[coin]) || null,
    }));
  }
  function periodLabel(row) {
    if (!row || !row.start || !row.end) return null;
    return row.start + '~' + row.end;
  }
  root.CoinSignalIvpHold = { COINS, median, holdSummary, holdCoinRows, periodLabel };
})(typeof globalThis !== 'undefined' ? globalThis : window);
