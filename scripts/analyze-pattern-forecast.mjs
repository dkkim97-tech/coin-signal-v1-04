#!/usr/bin/env node
// pattern-forecast-raw.json(워크포워드 예측 기록)을 채점하고, 확신도 기준을 학습 구간에서 고른 뒤 검증 구간에서 확인합니다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const raw = JSON.parse(fs.readFileSync(path.join(root, 'data/backtest/pattern-forecast-raw.json'), 'utf8'));
const all = Object.entries(raw.coins).flatMap(([coin, recs]) => recs.map((r) => ({ coin, ...r })));
const conf = (r) => Math.max(r.up, r.down, r.flat), margin = (r) => Math.abs(r.up - r.down);
function score(recs) {
  const n = recs.length, acc3 = n ? recs.filter((r) => r.pred === r.actual).length / n : null;
  const dir = recs.filter((r) => r.pred !== 'flat'), dirHit = dir.length ? dir.filter((r) => (r.pred === 'up') === (r.next > 0)).length / dir.length : null;
  const upShare = n ? recs.filter((r) => r.next > 0).length / n : null;
  return { n, acc3, dirN: dir.length, dirHit, upShare };
}
const GRID = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6];
const out = { method: raw.method, stepTrain: raw.stepTrain, stepValid: raw.stepValid, baseline: {}, grid: [], perCoinValid: {} };
for (const set of ['train', 'valid']) out.baseline[set] = score(all.filter((r) => r.set === set));
for (const g of GRID) {
  const f = (r) => r.pred !== 'flat' && margin(r) >= g;
  const tr = all.filter((r) => r.set === 'train' && f(r)), va = all.filter((r) => r.set === 'valid' && f(r));
  out.grid.push({ minMargin: g, train: score(tr), valid: score(va), trainCoverage: tr.length / all.filter((r) => r.set === 'train').length, validCoverage: va.length / all.filter((r) => r.set === 'valid').length });
}
// 선택: 학습 방향 적중률 최대(학습 커버리지 ≥ 20%)
const cand = out.grid.filter((g) => g.trainCoverage >= 0.2).sort((a, b) => b.train.dirHit - a.train.dirHit)[0];
out.chosen = cand.minMargin;
const base = out.grid[0];
// 단순 기준: 같은 표본에서 '항상 하락' 또는 '항상 상승'으로 찍었을 때의 적중률(더 높은 쪽)
const naive = (recs) => { const n = recs.length; if (!n) return null; const up = recs.filter((r) => r.next > 0).length / n; return Math.max(up, 1 - up); };
const chosenValid = all.filter((r) => r.set === 'valid' && r.pred !== 'flat' && margin(r) >= cand.minMargin);
out.naiveValidChosen = naive(chosenValid); out.naiveValidAll = naive(all.filter((r) => r.set === 'valid' && r.pred !== 'flat'));
out.adopted = cand.minMargin !== 0 && cand.valid.dirHit > base.valid.dirHit + 0.02 && cand.valid.dirHit > out.naiveValidChosen + 0.02 && cand.valid.dirN >= 200;
for (const coin of Object.keys(raw.coins)) {
  const v = all.filter((r) => r.set === 'valid' && r.coin === coin);
  out.perCoinValid[coin] = { all: score(v), chosen: score(v.filter((r) => r.pred !== 'flat' && margin(r) >= cand.minMargin)) };
}
const res = path.join(root, 'data/backtest/results-v207.json');
const R = JSON.parse(fs.readFileSync(res, 'utf8')); R.patternForecast = out; fs.writeFileSync(res, JSON.stringify(R, null, 1));
const f = (x) => x == null ? '—' : (x * 100).toFixed(1) + '%';
console.log('기준(3분류 정확도) 학습', f(out.baseline.train.acc3), '검증', f(out.baseline.valid.acc3), '| 방향 적중 학습', f(out.baseline.train.dirHit), '검증', f(out.baseline.valid.dirHit), '| 검증 상승일 비율', f(out.baseline.valid.upShare));
out.grid.forEach((g) => console.log(' 마진≥', g.minMargin, '학습', f(g.train.dirHit), g.train.dirN, '검증', f(g.valid.dirHit), g.valid.dirN, '커버', f(g.validCoverage)));
console.log('선택', out.chosen, '채택', out.adopted, '단순기준(선택 표본)', f(out.naiveValidChosen), '단순기준(전체)', f(out.naiveValidAll));
