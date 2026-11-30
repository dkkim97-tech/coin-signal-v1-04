// V2.08.3 · '전체 수치' 표를 상단 '수익률 표시 연도 기간'(시작 연도 ~ 종료 연도)에 맞춰 다시 계산한다.
// 계산식은 기존과 같다: 수익률 = 기간 직전 종가 기준 자산 대비 기간 마지막 자산(comparisonRowsForPeriod와 동일),
// 거래·승률·PF = 기간 안에 청산된 거래로 기존 요약과 같은 식(trades.length, 이익 거래/전체, 총이익/총손실),
// MDD = 기간 시작 자산을 고점 기준으로 한 고점 대비 최대 낙폭. 전체 기간이면 기존 요약값을 그대로 쓴다.
(function (root) {
  const DAY = 86_400_000;
  function years(result) { const set = new Set(); for (const item of result.series || []) for (const p of item.equityCurve || []) { const y = new Date(p.timestamp).getUTCFullYear(); if (Number.isFinite(y)) set.add(y); } return [...set].sort((a, b) => a - b); }
  function bounds(result, fromSel, toSel) {
    if (fromSel === "ALL" && toSel === "ALL") return null;
    const ys = years(result); if (!ys.length) return null;
    const from = fromSel === "ALL" ? ys[0] : Number(fromSel), to = toSel === "ALL" ? ys.at(-1) : Number(toSel);
    const a = Math.min(from, to), b = Math.max(from, to);
    return { start: Date.UTC(a, 0, 1), end: Date.UTC(b + 1, 0, 1) - 1, fromYear: a, toYear: b };
  }
  const day = (ts) => new Date(ts).toISOString().slice(0, 10);
  function periodRow(row, series, range) {
    const points = (series?.equityCurve || []).map((p) => ({ timestamp: p.timestamp, equity: Number.isFinite(p.equity) ? p.equity : Number.isFinite(p.return) ? (series.initialEquity || 1) * (1 + p.return) : null }))
      .filter((p) => Number.isFinite(p.timestamp) && Number.isFinite(p.equity)).sort((x, y) => x.timestamp - y.timestamp);
    const inPeriod = points.filter((p) => p.timestamp >= range.start && p.timestamp <= range.end);
    const prior = points.filter((p) => p.timestamp < range.start).at(-1), first = prior || inPeriod[0], last = inPeriod.at(-1);
    if (!first || !last || !(first.equity > 0)) return { ...row, noData: true, periodFrom: null, periodTo: null };
    let peak = first.equity, maxDrawdown = 0;
    for (const p of inPeriod) { peak = Math.max(peak, p.equity); maxDrawdown = Math.max(maxDrawdown, peak > 0 ? Math.max(0, 1 - p.equity / peak) : 0); }
    const trades = (series?.trades || []).filter((t) => Number.isFinite(t.timestamp) && t.timestamp >= range.start && t.timestamp <= range.end);
    const wins = trades.filter((t) => t.pnl > 0), losses = trades.filter((t) => t.pnl < 0);
    const grossProfit = wins.reduce((s, t) => s + t.pnl, 0), grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
    return { ...row, totalReturn: last.equity / first.equity - 1, maxDrawdown, completedTrades: trades.length, winRate: trades.length ? wins.length / trades.length : 0,
      grossProfit, grossLoss, profitFactor: grossLoss ? grossProfit / grossLoss : null, periodFrom: day(inPeriod[0].timestamp), periodTo: day(last.timestamp),
      lateStart: inPeriod[0].timestamp - range.start > 3 * DAY };
  }
  function periodSummaryRows(result, fromSel = "ALL", toSel = "ALL") {
    const summaries = result?.summaries || [], range = bounds(result, fromSel, toSel);
    if (!range) return { range: null, rows: summaries.map((row) => ({ ...row, periodFrom: String(row.from).slice(0, 10), periodTo: String(row.to).slice(0, 10) })) };
    const byKey = new Map((result.series || []).map((s) => [`${s.market}|${s.strategy}`, s]));
    return { range, rows: summaries.map((row) => periodRow(row, byKey.get(`${row.market}|${row.strategy}`), range)) };
  }
  root.CoinSignalSummaryPeriod = { periodSummaryRows, bounds };
})(globalThis);
