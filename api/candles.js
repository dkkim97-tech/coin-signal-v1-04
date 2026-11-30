const TIMEFRAMES = {
  day: { endpoint: "days", milliseconds: 86400000 },
  week: { endpoint: "weeks", milliseconds: 604800000 },
  240: { endpoint: "minutes/240", milliseconds: 14400000 },
  60: { endpoint: "minutes/60", milliseconds: 3600000 },
};

const ALLOWED_MARKETS = new Set(["BTC", "ETH", "XRP", "SOL", "ADA", "DOGE", "AVAX", "DOT", "XLM", "UNI", "LINK", "ONDO"].map((symbol) => `KRW-${symbol}`));

export default async function handler(request, response) {
  if (request.method !== "GET") return response.status(405).json({ error: "GET 요청만 지원합니다." });
  const market = String(request.query.market || "");
  const timeframe = String(request.query.timeframe || "day");
  const requestedCount = Math.min(2000, Math.max(80, Math.floor(Number(request.query.count) || 200)));
  const config = TIMEFRAMES[timeframe];
  if (!ALLOWED_MARKETS.has(market) || !config) return response.status(400).json({ error: "지원하지 않는 종목 또는 봉 주기입니다." });

  try {
    const rows = new Map();
    const fetchTarget = requestedCount + 1;
    let to = null;
    while (rows.size < fetchTarget) {
      const amount = Math.min(200, fetchTarget - rows.size);
      const query = new URLSearchParams({ market, count: String(amount) });
      if (to) query.set("to", to);
      let upstream;
      for (let attempt = 0; attempt < 4; attempt++) { // 업비트 공개 API 호출 제한(429)이면 잠시 쉬고 재시도
        if (attempt) await new Promise((ok) => setTimeout(ok, 350 * attempt));
        upstream = await fetch(`https://api.upbit.com/v1/candles/${config.endpoint}?${query}`, { signal: AbortSignal.timeout(8000), headers: { Accept: "application/json", "User-Agent": "coin-signal-v1.16" } });
        if (upstream.status !== 429) break;
      }
      if (!upstream.ok) throw new Error(`Upbit ${upstream.status}`);
      const page = await upstream.json();
      if (!Array.isArray(page) || !page.length) break;
      for (const candle of page) {
        const timestamp = Date.parse(`${candle.candle_date_time_utc}Z`);
        if (!Number.isFinite(timestamp)) continue;
        rows.set(timestamp, { timestamp, open: Number(candle.opening_price), high: Number(candle.high_price), low: Number(candle.low_price), close: Number(candle.trade_price), volume: Number(candle.candle_acc_trade_volume) });
      }
      const oldest = page.at(-1)?.candle_date_time_utc;
      if (!oldest || page.length < amount) break;
      to = new Date(Date.parse(`${oldest}Z`) - 1).toISOString().replace(".000Z", "Z");
      if (rows.size < fetchTarget) await new Promise((resolve) => setTimeout(resolve, 125));
    }

    const candles = [...rows.values()].filter((candle) => candle.timestamp + config.milliseconds <= Date.now() && candle.open > 0 && candle.high > 0 && candle.low > 0 && candle.close > 0).sort((a, b) => a.timestamp - b.timestamp).slice(-requestedCount);
    response.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=300");
    // V2.08: pending=1이면 진행 중인 봉을 따로 돌려줍니다(계산에는 쓰지 않고 '미확정' 표시용). 기본 응답은 그대로입니다.
    if (request.query.pending === "1") {
      const open = [...rows.values()].filter((candle) => candle.timestamp + config.milliseconds > Date.now() && candle.close > 0).sort((a, b) => a.timestamp - b.timestamp).at(-1) || null;
      return response.status(200).json({ market, timeframe, requestedCount, candles, pending: open ? { ...open, complete: false } : null });
    }
    return response.status(200).json({ market, timeframe, requestedCount, candles });
  } catch (error) {
    return response.status(502).json({ error: `Upbit 시세 연결 실패: ${String(error?.message || error)}` });
  }
}
