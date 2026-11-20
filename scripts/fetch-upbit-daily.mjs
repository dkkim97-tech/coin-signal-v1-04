#!/usr/bin/env node
// 업비트 공개 API(GET, 키 불필요)로 KRW 마켓 일봉 전체 이력을 받아 data/backtest/KRW-<COIN>.json 으로 저장합니다.
// 사용: node scripts/fetch-upbit-daily.mjs [BTC,ETH,...] [--until=YYYY-MM-DD]
// - 오늘(진행 중) 일봉은 제외하고 '완성된' 일봉만 저장합니다. 일봉 경계는 업비트 기준 09:00 KST(00:00 UTC).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', 'data', 'backtest');
const args = process.argv.slice(2);
const coins = (args.find((a) => !a.startsWith('--')) || 'BTC,ETH,XRP,LINK,XLM,UNI,ONDO').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
const untilArg = (args.find((a) => a.startsWith('--until=')) || '').slice(8);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(out, { recursive: true });
const todayUtc = new Date().toISOString().slice(0, 10);
const until = untilArg || todayUtc; // until 날짜(UTC 기준 일봉 시작일) 미만만 저장

async function get(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    if (r.status === 429) { await sleep(1000 * (attempt + 1)); continue; }
    if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
    return r.json();
  }
  throw new Error('429 반복: ' + url);
}

for (const coin of coins) {
  const market = 'KRW-' + coin;
  const rows = new Map();
  let to = '';
  for (let page = 0; page < 60; page++) {
    const url = `https://api.upbit.com/v1/candles/days?market=${market}&count=200${to ? '&to=' + encodeURIComponent(to) : ''}`;
    const data = await get(url);
    if (!Array.isArray(data) || !data.length) break;
    for (const c of data) rows.set(c.candle_date_time_utc.slice(0, 10), c);
    const oldest = data[data.length - 1].candle_date_time_utc; // 'YYYY-MM-DDT00:00:00'
    to = oldest.replace('T', ' ');
    await sleep(130);
    if (data.length < 200) break;
  }
  const list = [...rows.values()]
    .filter((c) => c.candle_date_time_utc.slice(0, 10) < until)
    .sort((a, b) => a.candle_date_time_utc.localeCompare(b.candle_date_time_utc))
    .map((c) => [c.candle_date_time_utc.slice(0, 10), c.opening_price, c.high_price, c.low_price, c.trade_price, Math.round(c.candle_acc_trade_volume * 1e4) / 1e4, Math.round(c.candle_acc_trade_price)]);
  const payload = {
    market, source: 'https://api.upbit.com/v1/candles/days (공개 GET)', fetchedAtKST: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') + ' KST',
    fields: ['dateUTC', 'open', 'high', 'low', 'close', 'volume', 'valueKRW'], count: list.length,
    first: list[0]?.[0], last: list.at(-1)?.[0], candles: list,
  };
  fs.writeFileSync(path.join(out, market + '.json'), JSON.stringify(payload));
  console.log(market, list.length, payload.first, '→', payload.last);
}
