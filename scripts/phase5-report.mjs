// Print summaries only. All per-draft and player artifacts stay in target/.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = 'target/simulation-2/';
const load = (path) => JSON.parse(readFileSync(root + path + '.json'));
const hashes = JSON.parse(
  readFileSync('contracts/mlb-matchups-hashes-v1.json'),
);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const fmt = (xs) => xs.map((x) => x.toFixed(2)).join(' ');
const interval = (xs) => {
  const avg = mean(xs);
  if (xs.length === 1) return [avg];
  return [
    avg,
    1.96 * Math.sqrt(mean(xs.map((x) => (x - avg) ** 2)) / (xs.length - 1)),
  ];
};
const rates = (rows) => {
  const games = rows.flatMap((r) => r.results);
  return [0, 1, 2]
    .map((i) => mean(games.map((g) => g[i])))
    .concat(
      ...[82, 90].map((n) => 100 * mean(games.map((g) => Number(g[0] >= n)))),
      mean(rows.map((r) => r.spent)),
      100 * mean(rows.map((r) => Number(r.spent === 65))),
      100 * mean(rows.map((r) => Number(r.forced > 0))),
    );
};
const policies = ['first', 'ops', 'value', 'ordered', 'neutral'];
const all = Object.fromEntries(policies.map((p) => [p, []]));
const pairs = [];
const pools = [];
const years =
  process.argv.length > 2
    ? process.argv.slice(2).map(Number)
    : Object.keys(hashes).map(Number);
console.log(
  'Year ordered W RS RA 82% 90% spent atCap% forced% firstW opsW valueW neutralW',
);
for (const year of years) {
  const raw = readFileSync(root + 'matchups/sim2-' + year + '.json');
  assert.equal(createHash('sha256').update(raw).digest('hex'), hashes[year]);
  const b = JSON.parse(raw);
  // Inspect the published league-average transitions before player adjustments.
  const cells = b.template.config.contextualModel.cells;
  const advances = [
    ['single', 1, 3],
    ['single', 2, 4],
    ['double', 1, 4],
  ].map(([event, base, target]) => {
    const situations = cells.filter(
      (c) => c.event === event && c.baseMask === base,
    );
    assert.equal(situations.length, 3);
    return mean(
      situations.map((c) => {
        assert.equal(
          c.choices.reduce((n, x) => n + x.weight, 0),
          1000000,
        );
        return (
          c.choices
            .filter((x) => x.destinations[base] === target)
            .reduce((n, x) => n + x.weight, 0) / 10000
        );
      }),
    );
  });
  console.log('running', year, fmt(advances));
  const cards = new Map(b.catalog.players.map((p) => [p.id, p]));
  const reach = ({ weights: w }) =>
    (w.single + w.double + w.triple + w.homeRun + w.walk + w.hitByPitch) / 1e6;
  const drafts = load('phase5-' + year);
  assert.equal(drafts.length, 450);
  const rows = {};
  for (const policy of policies) {
    const r = drafts.filter((x) => x.policy === policy);
    assert.equal(r.length, 90);
    for (const [i, d] of r.entries()) {
      assert.equal(d.year, year);
      assert.equal(d.seed, 1001 + i);
      assert.equal(d.budget, 65);
      assert.equal(
        d.spent,
        d.order.reduce((s, id) => s + cards.get(id).price, 0),
      );
      assert(d.spent <= 65);
      assert.equal(new Set(d.clubs).size, 30);
      assert.equal(new Set(d.order).size, 9);
      assert.equal(d.results.length, 10);
      assert(
        d.results.every(
          (g) =>
            g.length === 3 &&
            g.every(Number.isInteger) &&
            g[0] >= 0 &&
            g[0] <= 162,
        ),
      );
    }
    rows[policy] = r;
    all[policy].push(...r);
  }
  pools.push({
    year,
    size: cards.size,
    small: b.catalog.players.filter((p) => p.pa < 200).length,
    pool: mean(b.catalog.players.map((p) => reach(b.profiles[p.id]))),
    first: mean(rows.first.map((r) => r.user)),
    ordered: mean(rows.ordered.map((r) => r.user)),
    opponents: mean(rows.ordered.map((r) => r.opposition)),
  });
  // Demand exact parity with the original 2.5 evaluation.
  assert.deepEqual(rows.ordered, load('matchups-pass-' + year));
  const comparisons = load('phase5-cards-' + year);
  assert(comparisons.some((r) => r.pos === 'DH'));
  for (let i = 0; i < 90; i++) {
    for (const p of ['value', 'neutral'])
      assert.deepEqual(rows.ordered[i].positions, rows[p][i].positions);
    assert.deepEqual(rows.neutral[i].order, rows.ordered[i].order);
  }
  console.log(
    year,
    fmt(rates(rows.ordered)),
    fmt(['first', 'ops', 'value', 'neutral'].map((p) => rates(rows[p])[0])),
  );
  for (const { pos, a, b: other, seeds, pairs: observations } of comparisons) {
    const left = cards.get(a),
      right = cards.get(other);
    assert(left.positions.includes(pos) && right.positions.includes(pos));
    assert.equal(new Set(seeds).size, 10);
    assert.equal(observations.length, 10);
    const diffs = observations.map(([x, y]) => {
      assert.equal(x.length, 10);
      assert.equal(y.length, 10);
      return [0, 1, 2].map((k) => mean(x.map((g, i) => g[k] - y[i][k])));
    });
    const [wins, rs, ra] = [0, 1, 2].map((k) => mean(diffs.map((d) => d[k])));
    pairs.push({
      pos,
      year,
      left,
      right,
      wins,
      rs,
      ra,
      margin: interval(diffs.map((d) => d[0]))[1],
    });
  }
}
console.log('Policy W RS RA 82% 90% spent atCap% forced%');
for (const p of policies) console.log(p, fmt(rates(all[p])));
for (const p of ['first', 'ops', 'value', 'neutral']) {
  const delta = all.ordered.map((r, i) =>
    mean(r.results.map((g, j) => g[0] - all[p][i].results[j][0])),
  );
  console.log('ordered minus', p, fmt(interval(delta)));
}
console.log(
  'Draft simulations',
  all.first.length * 50,
  'substitutions',
  pairs.length * 200,
);
for (const pos of ['DH', '1B', 'SS', 'CF']) {
  const group = pairs
    .filter((p) => p.pos === pos)
    .sort((a, b) => b.wins - a.wins);
  if (!group.length) continue;
  console.log(
    pos,
    group.length,
    'W ±95%, RS RA prices',
    fmt([
      ...interval(group.map((p) => p.wins)),
      ...['rs', 'ra'].map((k) => mean(group.map((p) => p[k]))),
      ...['left', 'right'].map((k) => mean(group.map((p) => p[k].price))),
    ]),
  );
  for (const p of group)
    console.log(
      'pair',
      pos,
      p.year,
      p.left.name,
      p.left.price,
      'vs',
      p.right.name,
      p.right.price,
      fmt([p.wins, p.margin, p.rs, p.ra]),
    );
}

console.log(
  'Year pool size, <200 PA, reach rates per 1,000 PA: pool, first, ordered, opponents',
);
for (const p of pools)
  console.log(
    'pool',
    p.year,
    p.size,
    p.small,
    fmt([p.pool, p.first, p.ordered, p.opponents].map((n) => 1000 * n)),
  );
for (const p of policies.slice(0, 4)) {
  const rows = all[p];
  const meets = (k) =>
    100 * mean(rows.map((r) => Number(mean(r.results.map((g) => g[0])) >= k)));
  console.log(
    p,
    'draft means >=82, >=90, spent <=55 (%)',
    fmt([
      meets(82),
      meets(90),
      100 * mean(rows.map((r) => Number(r.spent <= 55))),
    ]),
  );
}
