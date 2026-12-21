// Compare fixed seeds and actual legal re-drafts under research quotes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (name) =>
  JSON.parse(
    readFileSync('target/simulation-2/' + name + '-2025.json', 'utf8'),
  );
const prices = read('study');
const cards = read('matchups/sim2').catalog.players;
const top = cards.filter((p) => p.price >= 15).map((p) => p.id);
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const base = read('phase5').filter((r) => r.policy === 'ordered');
assert.deepEqual(read('study-live-current'), base);
const data = { 'live-current': base };
const record = (r) => mean(r.results.map((g) => g[0]));
function compare(rows, control) {
  const changes = rows.map((r, i) => record(r) - record(control[i]));
  const avg = mean(changes);
  const half =
    1.96 *
    Math.sqrt(mean(changes.map((x) => (x - avg) ** 2)) / (rows.length - 1));
  return [avg, half];
}
console.log(
  'variant wins 82% 90% spent forcedDrafts topPicks changedTeams delta halfWidth',
);
for (const name of [
  'live-current',
  'live-linear-14',
  'pooled-current',
  'pooled-linear-18',
  'pooled-linear-14',
  'pooled-linear-13',
]) {
  const rows = data[name] ?? read('study-' + name);
  data[name] = rows;
  assert.equal(rows.length, 90);
  let changed = 0;
  for (const [i, r] of rows.entries()) {
    assert.equal(r.seed, 1001 + i);
    assert.equal(r.budget, 65);
    assert.equal(r.policy, 'ordered');
    assert.equal(r.results.length, 10);
    assert.equal(new Set(r.order).size, 9);
    assert.deepEqual(r.clubs, base[i].clubs);
    assert.equal(
      r.spent,
      r.order.reduce((s, id) => s + prices[name][id], 0),
    );
    assert(r.spent <= 65);
    if ([...r.order].sort().join() !== [...base[i].order].sort().join())
      changed++;
  }
  const games = rows.flatMap((r) => r.results.map((g) => g[0]));
  console.log(
    name,
    ...[
      mean(games),
      ...[82, 90].map(
        (goal) => 100 * mean(games.map((w) => Number(w >= goal))),
      ),
      mean(rows.map((r) => r.spent)),
      rows.filter((r) => r.forced).length,
      rows.flatMap((r) => r.order).filter((id) => top.includes(id)).length,
      changed,
      ...compare(rows, base),
    ].map((x) => x.toFixed(2)),
  );
}
for (const cap of [18, 14, 13])
  console.log(
    'curve only on pooled ranks',
    cap,
    ...compare(data['pooled-linear-' + cap], data['pooled-current']).map((x) =>
      x.toFixed(2),
    ),
  );
