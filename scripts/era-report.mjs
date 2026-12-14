// Validate the ordered-strategy comparison for every released MLB season.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const root = 'target/simulation-2/';
const years = read('contracts/mlb-eras-v1.json').years;
assert.deepEqual(
  years,
  Array.from({ length: 26 }, (_, i) => 2025 - i),
);
const old = read('contracts/mlb-editions-v1.json').editions.map((e) => e.year);
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const fmt = (n) => n.toFixed(2);
const hashes = {};
console.log('| Year | Cards | Mean wins | 82+ | 90+ | Single-option rounds |');
console.log('| --- | ---: | ---: | ---: | ---: | ---: |');
for (const year of years) {
  const path = root + 'league/sim2-' + year + '.json';
  const b = read(path);
  const c = b.catalog;
  const players = new Map(c.players.map((p) => [p.id, p]));
  const teams = new Set(b.template.opponents.map((t) => t.id));
  assert.equal(teams.size, 30);
  assert.equal(c.year, year);
  assert.equal(c.defaultBudget, 65);
  assert.equal(players.size, c.players.length);
  assert.equal(b.template.config.defense.model.year, year);
  const results = root + 'schedule-' + year + '.json';
  const records = read(
    old.includes(year) && !existsSync(results)
      ? root + 'schedule-league.json'
      : results,
  ).filter((r) => r.year === year);
  assert.equal(records.length, 90);
  for (const [i, r] of records.entries()) {
    assert.equal(r.seed, 1001 + i);
    assert.equal(r.policy, 'ordered');
    assert.equal(r.budget, 65);
    assert.equal(r.order.length, 9);
    assert.equal(new Set(r.order).size, 9);
    assert.deepEqual(new Set(r.positions), new Set(r.order));
    assert.deepEqual(new Set(r.clubs), teams);
    assert.equal(
      r.spent,
      r.order.reduce((s, id) => s + players.get(id).price, 0),
    );
    assert(r.spent <= 65);
    assert.equal(r.results.length, 10);
    for (const [w, f, a] of r.results)
      assert(Number.isInteger(w) && w >= 0 && w <= 162 && f >= 0 && a >= 0);
  }
  const wins = records.flatMap((r) => r.results.map((v) => v[0]));
  const reach = (n) =>
    fmt((100 * wins.filter((w) => w >= n).length) / wins.length) + '%';
  console.log(
    '| ' +
      [
        year,
        players.size,
        fmt(mean(wins)),
        reach(82),
        reach(90),
        records.reduce((s, r) => s + r.forced, 0),
      ].join(' | ') +
      ' |',
  );
  hashes[year] = createHash('sha256').update(readFileSync(path)).digest('hex');
}
if (process.argv.includes('--verify'))
  assert.deepEqual(read('contracts/mlb-era-hashes-v1.json'), hashes);
if (process.argv.includes('--pin')) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(
    'contracts/mlb-era-hashes-v1.json',
    JSON.stringify(hashes, null, 2) + '\n',
  );
}
