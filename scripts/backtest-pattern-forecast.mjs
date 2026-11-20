#!/usr/bin/env node
// pattern-forecast.js 의 '유사 패턴 분석'(최근 60봉 → 다음 봉 상승/보합/하락 확률) 적중률을 일봉으로 워크포워드 측정합니다.
// 앱 코드를 바꾸지 않고, pattern-forecast.js 에서 calculate 와 보조 함수 원문을 그대로 잘라 vm 에서 실행합니다.
// 각 날짜 t 에서 t까지의 일봉만 넣어 예측 → t+1 종가 변화로 채점(미래 데이터 미사용).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const src = fs.readFileSync(path.join(root, 'pattern-forecast.js'), 'utf8');
function grab(name) {
  const i = src.indexOf(`function ${name}(`); if (i < 0) throw Error('missing ' + name);
  let j = src.indexOf('{', i), depth = 0;
  for (let k = j; k < src.length; k++) { if (src[k] === '{') depth++; else if (src[k] === '}') { depth--; if (!depth) return src.slice(i, k + 1); } }
}
const code = ['calculate', 'patternWindowStats', 'standardDeviation', 'candleFeatures', 'clamp', 'average'].map(grab).join('\n') + '\nthis.calculate = calculate;';
const ctx = {}; vm.createContext(ctx); vm.runInContext(code, ctx);
const COINS = (process.argv[2] || 'BTC,ETH,XRP,LINK,XLM,UNI,ONDO').split(',');
const STEP_TRAIN = Number(process.env.STEP_TRAIN || 3), STEP_VALID = Number(process.env.STEP_VALID || 1);
const TRAIN = [Date.parse('2018-05-01'), Date.parse('2023-12-31')], VALID = [Date.parse('2024-01-01'), Infinity];
const out = { generatedAtKST: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') + ' KST', method: '각 날짜까지의 일봉으로 calculate(d1) 실행 → 최댓값 방향(상승/보합/하락) vs 다음 날 종가 변화(±0.2% 기준)', stepTrain: STEP_TRAIN, stepValid: STEP_VALID, coins: {} };
for (const coin of COINS) {
  const raw = JSON.parse(fs.readFileSync(path.join(root, 'data/backtest', `KRW-${coin}.json`), 'utf8'));
  const candles = raw.candles.map(([d, o, h, l, c, v]) => [Date.parse(d), o, h, l, c, v]);
  const recs = [];
  for (const [name, [a, b], step] of [['train', TRAIN, STEP_TRAIN], ['valid', VALID, STEP_VALID]]) {
    for (let t = 200; t < candles.length - 1; t += 1) {
      if (candles[t][0] < a || candles[t][0] > b) continue;
      if ((t % step) !== 0) continue;
      let r; try { r = ctx.calculate(candles.slice(0, t + 1), 'd1'); } catch { continue; }
      const next = candles[t + 1][4] / candles[t][4] - 1, th = r.threshold;
      const actual = next > th ? 'up' : next < -th ? 'down' : 'flat';
      const pred = r.up >= r.down && r.up >= r.flat ? 'up' : r.down >= r.up && r.down >= r.flat ? 'down' : 'flat';
      recs.push({ set: name, t: candles[t][0], up: r.up, down: r.down, flat: r.flat, pred, actual, next });
    }
  }
  out.coins[coin] = recs;
  const v = recs.filter((x) => x.set === 'valid');
  console.log(coin, 'train', recs.length - v.length, 'valid', v.length, 'acc', (v.filter((x) => x.pred === x.actual).length / v.length).toFixed(3));
}
fs.writeFileSync(path.join(root, 'data/backtest/pattern-forecast-raw.json'), JSON.stringify(out));
