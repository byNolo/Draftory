// From repo root with the release balance example. BALANCE_POOL selects
// the archived 2.0 preview, current 2.1 skills or a repriced comparison.
import { readFileSync, writeFileSync } from 'node:fs';
import { spawn, fork } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import assert from 'node:assert/strict';
import {
  DEFAULTS,
  DraftEngine,
  POSITIONS,
  openPositions,
} from '../apps/web/src/mlb/draft/engine.ts';
import {
  registerPreview,
  previewSeason,
} from '../apps/web/src/mlb/simulation2.ts';

const root = 'target/simulation-2';
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const budgets = [60, 65, 70, 75, 80];
const pool = process.env.BALANCE_POOL ?? 'preview';
assert(
  ['preview', 'skills', 'repriced', 'remeasured', 'lighter'].includes(pool),
);
const generated = 'apps/web/src/generated';
const era = Number(process.argv[3] ?? process.env.ERA_YEAR);
const modes = ['staff', 'outfield', 'turns', 'matchups'].filter(
  (mode) => process.env[mode.toUpperCase() + '_COMPARE'] === '1',
);
if (modes.length) assert(era && modes.length === 1);
const comparison = modes[0];
const study = process.env.CURVE_STUDY;
if (study) {
  assert(
    comparison === 'matchups' && era === 2025 && process.env.PHASE5 !== '1',
  );
  assert(/^(live|pooled)-(current|linear-[0-9]+)$/.test(study));
}
const phase5 = process.env.PHASE5 === '1';
if (phase5) assert(comparison === 'matchups');
const audit = era ? 'league' : process.env.SCHEDULE_AUDIT;
if (era) assert(read('contracts/mlb-eras-v1.json').years.includes(era));
if (audit)
  assert(
    ['live', 'rotate', 'equal', 'league'].includes(audit) &&
      pool === 'lighter' &&
      process.argv[2] === '65',
  );
const count = audit ? 90 : 85;
async function run(budget) {
  const child = spawn(
    'target/release/examples/balance',
    audit ? ['--audit'] : [],
    {
      stdio: ['pipe', 'pipe', 'inherit'],
    },
  );
  const done = once(child, 'close');
  const rows = [];
  let index = 0;
  createInterface({ input: child.stdout }).on('line', (line) => {
    const wins = JSON.parse(line);
    assert.equal(wins.length, 10);
    if (audit) rows[index++].results = wins;
    else rows[index++].wins = wins;
  });
  for (const year of era ? [era] : [2025, 2024, 2016]) {
    const bundle = read(
      root +
        '/' +
        (comparison === 'staff'
          ? 'pitching'
          : (comparison ?? (audit === 'league' ? 'league' : pool))) +
        '/sim2-' +
        year +
        '.json',
    );
    // Hold the draft heuristic fixed when measuring a change to runner ratings.
    const prior =
      comparison && comparison !== 'staff'
        ? read(root + '/pitching/sim2-' + year + '.json')
        : bundle;
    const reference =
      audit === 'equal'
        ? Object.values(read(root + '/lighter/sim2-2025.json').profiles)[0]
            .weights
        : undefined;
    const clubs =
      audit === 'rotate' ? read(root + '/audit-' + year + '.json') : [];
    const catalog = registerPreview(
      bundle.history
        ? undefined
        : read(
            (year === 2016 ? generated : 'data/publications') +
              '/mlb-draft-' +
              year +
              '-v2.json',
          ),
      bundle,
    );
    if (study) {
      // Private in-memory catalog copy from disk. Keep identities and tiers fixed.
      const prices = read(root + '/study-' + year + '.json')[study];
      assert.equal(Object.keys(prices).length, catalog.players.length);
      for (const player of catalog.players) player.price = prices[player.id];
    }
    const engine = new DraftEngine(catalog, { ...DEFAULTS, budget });
    const dir = generated + '/browser-' + year + '/';
    const stats = new Map(
      Object.entries(bundle.history ?? read(dir + 'manifest.json').players).map(
        ([id, key]) => {
          const total = (k) =>
            readPlayer.stints.reduce((n, s) => n + s.counts[k], 0);
          const readPlayer =
            bundle.history?.[id] ?? read(dir + key + '.json').player;
          const hits = total('H'),
            free = total('BB') + total('HBP'),
            ab = total('AB');
          const obp = (hits + free) / (ab + free + total('SF'));
          const slg =
            (hits + total('2B') + 2 * total('3B') + 3 * total('HR')) / ab;
          assert(Number.isFinite(obp + slg));
          return [id, { obp, slg, ops: obp + slg }];
        },
      ),
    );
    const ops = (id) => stats.get(id).ops;
    // Scouting heuristic only. Never consult a simulated outcome to select a hitter.
    const defense = (id, pos) => {
      const error =
        1 - (bundle.field[id][pos]?.errorRatio ?? 1000000) / 1000000;
      if (!bundle.skills) return error;
      const skill = bundle.skills[id];
      const zone = ['1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'].indexOf(pos);
      return (
        error +
        (pos === 'C'
          ? skill.catcher / 400000
          : (skill.range[zone] ?? 0) / 10000)
      );
    };
    const running = (id) =>
      bundle.skills
        ? prior.skills[id].advance / 10000000 +
          (bundle.running[id].sb - 2 * bundle.running[id].cs) / 10000000
        : 0;
    for (let n = 0; n < count; n++) {
      const seed = (audit ? 1001 : 1) + n;
      // Each club appears 27 times in 90 nine-team schedules.
      if (audit === 'rotate')
        bundle.template.opponents = Array.from(
          { length: 9 },
          (_, i) => clubs[(n * 9 + i * 7) % 30],
        );
      for (const strategy of audit && !phase5
        ? ['value']
        : ['first', 'ops', 'value']) {
        let d = engine.start(String(seed)),
          forced = 0;
        while (d.status === 'drafting') {
          const slots = openPositions(d);
          const allowance = d.remainingBudget / slots.length;
          const score = (id) => {
            if (strategy === 'first') return 0;
            if (strategy === 'ops') return ops(id);
            const p = engine.player(id);
            const flexible = p.positions.filter(
              (pos) => slots.includes(pos) && pos !== 'DH',
            ).length;
            return (
              ops(id) +
              running(id) +
              0.04 * defense(id, slots[0]) +
              0.005 * Math.max(0, flexible - 1) -
              (slots.length === 1 ? 0 : 0.01 * Math.max(0, p.price - allowance))
            );
          };
          forced += Number(d.offers.length === 1);
          d = engine.select(
            d,
            [...d.offers].sort((a, b) => score(b) - score(a))[0],
          );
        }
        if (strategy === 'value') {
          // Take improving legal swaps, keeping the same nine hitters.
          for (const { playerId: id } of d.history) {
            const from = d.history.find((p) => p.playerId === id).position;
            const gain = (to) => {
              const other = d.history.find((p) => p.position === to).playerId;
              return (
                defense(id, to) +
                defense(other, from) -
                defense(id, from) -
                defense(other, to)
              );
            };
            const best = engine
              .destinations(d, id)
              .sort((a, b) => gain(b) - gain(a))[0];
            if (best && gain(best) > 0) d = engine.move(d, id, best);
          }
        }
        const lineup = POSITIONS.map(
          (pos) => d.history.find((p) => p.position === pos).playerId,
        );
        assert.equal(new Set(lineup).size, 9);
        assert(d.remainingBudget >= 0);
        for (const policy of strategy === 'value'
          ? phase5
            ? ['value', 'ordered', 'neutral']
            : ['value', 'ordered']
          : [strategy]) {
          if (audit && !phase5 && policy !== 'ordered') continue;
          const order = [...lineup];
          if (policy === 'ordered' || policy === 'neutral') {
            order.sort((a, b) => ops(b) - ops(a));
            const lead = order
              .slice(0, 5)
              .sort((a, b) => stats.get(b).obp - stats.get(a).obp)[0];
            order.splice(order.indexOf(lead), 1);
            order.unshift(lead);
            const power = order
              .slice(2, 5)
              .sort((a, b) => stats.get(b).slg - stats.get(a).slg)[0];
            order.splice(order.indexOf(power), 1);
            order.splice(3, 0, power);
          }
          if (bundle.skills) {
            assert.deepEqual(
              engine.replay(
                d.seed,
                d.history.map((p) => p.playerId),
                d.rerollRounds,
                d.history.map((p) => p.layout),
              ),
              d,
            );
          }
          rows.push({
            year,
            budget,
            seed,
            policy,
            forced,
            spent: budget - d.remainingBudget,
          });
          const input = previewSeason(year, d, order, String(seed * 10));
          if (policy === 'neutral') {
            // Synthetic control. Leave all hitting, running and staff inputs intact.
            input.config.defense.assignments =
              input.config.defense.assignments.map((a) => ({
                ...a,
                errorRatio: 1000000,
              }));
            for (const batter of input.userTeam.lineup) {
              const { advance, platoonWalk } = batter.skills;
              batter.skills = {
                advance,
                platoonWalk,
                catcher: 0,
                range: Array(7).fill(0),
              };
            }
          }
          if (audit) {
            const weights = new Map(
              input.profiles.map((p) => [p.id, p.weights]),
            );
            const rates = (players) =>
              players.reduce((sum, b) => {
                const w = weights.get(b.profileId);
                return (
                  sum +
                  w.single +
                  w.double +
                  w.triple +
                  w.homeRun +
                  w.hitByPitch +
                  w.walk
                );
              }, 0) /
              players.length /
              1e6;
            Object.assign(rows.at(-1), {
              order,
              positions: lineup,
              clubs: input.opponents.map((team) => team.id),
              user: rates(input.userTeam.lineup),
              opposition: rates(input.opponents.flatMap((t) => t.lineup)),
            });
            // Synthetic negative control only. Keep all other inputs intact.
            if (reference)
              input.profiles = input.profiles.map((p) => ({
                ...p,
                weights: reference,
              }));
          }
          if (!child.stdin.write(JSON.stringify(input) + '\n'))
            await once(child.stdin, 'drain');
        }
      }
    }
    console.log(year, budget, 'season inputs queued', rows.length * 10);
  }
  child.stdin.end();
  assert.equal((await done)[0], 0);
  assert.equal(index, (era ? 1 : 3) * (phase5 ? 5 : audit ? 1 : 4) * count);
  writeFileSync(
    audit
      ? root +
          (study
            ? '/study-' + study + '-'
            : phase5
              ? '/phase5-'
              : comparison
                ? '/' + comparison + '-pass-'
                : '/schedule-') +
          (era || audit) +
          '.json'
      : root +
          '/pass-' +
          (pool === 'preview' ? '' : pool + '-') +
          budget +
          '.json',
    JSON.stringify(rows),
  );
}
if (process.argv[2]) {
  const budget = Number(process.argv[2]);
  assert(budgets.includes(budget));
  await run(budget);
} else
  await Promise.all(
    budgets.map(async (b) => {
      const [code] = await once(fork(process.argv[1], [String(b)]), 'exit');
      assert.equal(code, 0);
    }),
  );
