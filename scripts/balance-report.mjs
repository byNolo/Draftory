// Run after balance-pass.mjs. Pair on offer seed, clustering all ten replays.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const compare = process.argv.includes('--prices');
const budgets = compare ? [65] : [60, 65, 70, 75, 80];
const pool = process.env.BALANCE_POOL ?? 'preview';
assert(
  ['preview', 'skills', 'repriced', 'remeasured', 'lighter'].includes(pool),
);
function readPool(pool) {
  return budgets.flatMap((b) => {
    const data = JSON.parse(
      readFileSync(
        'target/simulation-2/pass-' +
          (pool === 'preview' ? '' : pool + '-') +
          b +
          '.json',
        'utf8',
      ),
    );
    assert(data.every((x) => x.budget === b));
    return data;
  });
}
const rows = readPool(pool);
const baseline = compare ? readPool('skills') : rows;
for (const dataset of [rows, baseline])
  assert.equal(dataset.length, budgets.length * 1020);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const variance = (a) => {
  const m = mean(a);
  return a.reduce((v, x) => v + (x - m) ** 2, 0) / (a.length - 1);
};
const fmt = (x) => x.toFixed(2);
const policies = ['first', 'ops', 'value', 'ordered'];
function group(year, budget, policy, dataset = rows) {
  const g = dataset
    .filter(
      (r) => r.year === year && r.budget === budget && r.policy === policy,
    )
    .sort((a, b) => a.seed - b.seed);
  assert.equal(g.length, 85);
  g.forEach((r, i) => {
    assert.equal(r.seed, i + 1);
    assert.equal(r.wins.length, 10);
    assert(r.wins.every((w) => Number.isInteger(w) && w >= 0 && w <= 162));
    assert(r.spent <= budget && r.spent >= 0);
  });
  return g;
}
function paired(a, b) {
  const delta = a.map((r, i) => mean(r.wins) - mean(b[i].wins));
  return (
    fmt(mean(delta)) +
    ' +/- ' +
    fmt(1.99 * Math.sqrt(variance(delta) / delta.length))
  );
}
console.log(
  'year budget policy spent forced wins 82% 90% 95% 100% max withinSD betweenSD ' +
    (compare ? 'vsOldPrices' : 'vs65'),
);
for (const year of [2025, 2024, 2016]) {
  for (const budget of budgets)
    for (const policy of policies) {
      const g = group(year, budget, policy);
      const wins = g.flatMap((r) => r.wins);
      const within = mean(g.map((r) => variance(r.wins)));
      const between = Math.max(
        0,
        variance(g.map((r) => mean(r.wins))) - within / 10,
      );
      console.log(
        year,
        budget,
        policy,
        fmt(mean(g.map((r) => r.spent))),
        g.reduce((n, r) => n + r.forced, 0),
        fmt(mean(wins)),
        ...[82, 90, 95, 100].map((n) =>
          fmt((100 * wins.filter((w) => w >= n).length) / wins.length),
        ),
        Math.max(...wins),
        fmt(Math.sqrt(within)),
        fmt(Math.sqrt(between)),
        paired(g, group(year, 65, policy, baseline)),
      );
    }
  for (const [a, b] of [
    ['ops', 'first'],
    ['value', 'ops'],
    ['ordered', 'value'],
  ])
    console.log(
      'paired',
      year,
      a,
      b,
      paired(group(year, 65, a), group(year, 65, b)),
    );
}
