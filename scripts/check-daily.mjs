// Run after the beta build and cargo build --release --example balance.
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { daily } from '../services/daily.ts';
import { DraftEngine, POSITIONS } from '../apps/web/src/mlb/draft/engine.ts';
import {
  registerPreview,
  previewSeason,
} from '../apps/web/src/mlb/simulation2.ts';
const assets = 'target/mlb-public/assets/';
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const counts = [],
  wins = [[], [], []];
for (let i = 0; i < 26; i++) {
  const { year, seed, season } = daily(Date.UTC(2026, 11, 22 + i, 12));
  const bundle = read(
    assets +
      readdirSync(assets).find((f) => f.startsWith('sim2-' + year + '-')),
  );
  const catalog = registerPreview(
    bundle.history
      ? undefined
      : read(
          (year === 2016 ? 'apps/web/src/generated' : 'data/publications') +
            '/mlb-draft-' +
            year +
            '-v2.json',
        ),
    bundle,
  );
  const engine = new DraftEngine(catalog).dailyBoard(seed);
  const offers = [];
  const inputs = [];
  for (let policy = 0; policy < 3; policy++) {
    let d = engine.start(seed);
    while (d.status !== 'complete') {
      const n = d.history.length;
      if (!policy) offers.push(d.offers);
      assert.deepEqual(d.offers, offers[n]);
      const legal = d.offers.filter((id) => engine.destinations(d, id).length);
      if (policy)
        legal.sort(
          (a, b) =>
            (engine.player(a).price - engine.player(b).price) *
            (policy === 1 ? 1 : -1),
        );
      d = engine.select(d, legal[0]);
    }
    const order = POSITIONS.map(
      (pos) => d.history.find((p) => p.position === pos).playerId,
    );
    inputs.push(JSON.stringify(previewSeason(year, d, order, season)));
  }
  assert.equal(new Set(offers.flat()).size, 27);
  let costs = [0];
  for (const round of offers)
    costs = costs
      .flatMap((cost) => round.map((id) => cost + engine.player(id).price))
      .filter((v) => v <= 65);
  counts.push(costs.length);
  const res = spawnSync('target/release/examples/balance', {
    input: inputs.join('\n') + '\n',
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, res.stderr);
  res.stdout
    .trim()
    .split('\n')
    .forEach((s, p) => wins[p].push(...JSON.parse(s)));
}
console.log('Legal lineups per day', Math.min(...counts), Math.max(...counts));
for (const w of wins)
  console.log(
    'Seasons, mean wins, winning, elite',
    w.length,
    w.reduce((a, b) => a + b, 0) / w.length,
    w.filter((n) => n >= 82).length,
    w.filter((n) => n >= 90).length,
  );
