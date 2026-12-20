// Offline, purposefully extreme roster substitutions. No new prices or ratings.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { POSITIONS } from '../apps/web/src/mlb/draft/engine.ts';
import {
  registerPreview,
  previewSeason,
} from '../apps/web/src/mlb/simulation2.ts';

const root = 'target/simulation-2/';
const hashes = JSON.parse(
  readFileSync('contracts/mlb-matchups-hashes-v1.json'),
);
function select(data) {
  const cards = data.catalog.players
    .filter((p) => p.pa >= 200)
    .map((p) => {
      const w = data.profiles[p.id].weights;
      const bases = w.single + 2 * w.double + 3 * w.triple + 4 * w.homeRun;
      return {
        ...p,
        bases,
        reach:
          w.single + w.double + w.triple + w.homeRun + w.walk + w.hitByPitch,
      };
    });
  const tests = [];
  // Choose by input probabilities alone, before running any seasons.
  for (const pos of ['DH', '1B', 'SS', 'CF']) {
    const pool = cards.filter((p) => p.positions.includes(pos));
    const range = (p) => data.skills[p.id].range[POSITIONS.indexOf(pos) - 1];
    const specialist = pos === 'SS' || pos === 'CF';
    const pairs = [];
    for (const a of pool)
      for (const b of pool) {
        if (specialist) {
          if (
            a.price === b.price &&
            range(a) > 0 &&
            range(b) <= 0 &&
            a.reach <= b.reach &&
            a.bases <= b.bases
          )
            pairs.push([a, b, range(a) - range(b)]);
        } else if (
          a.price <= 5 &&
          b.price >= 7 &&
          b.price <= 12 &&
          a.bases >= b.bases &&
          a.reach >= b.reach
        )
          pairs.push([a, b, a.reach - b.reach]);
      }
    if (!pairs.length) continue;
    const [a, b] = pairs.sort((x, y) => y[2] - x[2])[0];
    tests.push({ pos, a, b });
  }
  return tests;
}

for (const year of process.argv.slice(2).map(Number)) {
  const raw = readFileSync(root + 'matchups/sim2-' + year + '.json');
  assert.equal(createHash('sha256').update(raw).digest('hex'), hashes[year]);
  const data = JSON.parse(raw);
  registerPreview(
    data.history
      ? undefined
      : JSON.parse(
          readFileSync(
            (year === 2016 ? 'apps/web/src/generated' : 'data/publications') +
              '/mlb-draft-' +
              year +
              '-v2.json',
          ),
        ),
    data,
  );
  const rosters = JSON.parse(
    readFileSync(root + 'phase5-' + year + '.json'),
  ).filter((r) => r.policy === 'first');
  const cards = new Map(data.catalog.players.map((p) => [p.id, p]));
  const rows = [],
    lines = [];
  for (const { pos, a, b } of select(data)) {
    const results = [];
    for (const roster of rosters) {
      const original = roster.positions[POSITIONS.indexOf(pos)];
      if ([a, b].some((p) => roster.positions.includes(p.id))) continue;
      if (
        roster.spent - cards.get(original).price + Math.max(a.price, b.price) >
        65
      )
        continue;
      const seed = String(50000 + roster.seed * 10);
      results.push(seed);
      for (const candidate of [a, b]) {
        const replace = (id) => (id === original ? candidate.id : id);
        const history = roster.positions.map((id, i) => ({
          playerId: replace(id),
          position: POSITIONS[i],
        }));
        assert(
          history.every((p) =>
            cards.get(p.playerId).positions.includes(p.position),
          ),
        );
        const input = previewSeason(
          year,
          { catalogId: data.catalog.id, history },
          roster.order.map(replace),
          seed,
        );
        lines.push(JSON.stringify(input));
      }
      if (results.length === 10) break;
    }
    assert.equal(results.length, 10);
    rows.push({ year, pos, a: a.id, b: b.id, seeds: results });
  }
  assert(rows.some((r) => r.pos === 'DH'));
  const child = spawnSync('target/release/examples/balance', ['--audit'], {
    input: lines.join('\n') + '\n',
    encoding: 'utf8',
  });
  assert.equal(child.status, 0, child.stderr);
  const outputs = child.stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.equal(outputs.length, lines.length);
  for (const row of rows) row.pairs = row.seeds.map(() => outputs.splice(0, 2));
  writeFileSync(root + 'phase5-cards-' + year + '.json', JSON.stringify(rows));
  console.log(year, rows.length, lines.length * 10);
}
