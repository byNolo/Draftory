// Run after scripts/check-balance.mjs --freeze. One matched set per model.
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import init, {
  simulate_season_dashboard_json as simulate,
} from '../apps/web/src/wasm/sim_wasm.js';
await init({
  module_or_path: readFileSync('apps/web/src/wasm/sim_wasm_bg.wasm'),
});
const root = 'target/simulation-2';
const mode = process.argv[2] ?? 'beta';
assert.match(mode, /^[a-z0-9-]+$/);
const read = (dir, file) =>
  JSON.parse(readFileSync(`${root}/${dir}/${file}`, 'utf8'));
const fields = [
  'plateAppearances',
  'hits',
  'homeRuns',
  'groundedIntoDoublePlays',
  'stolenBases',
  'caughtStealing',
  'pickedOff',
  'sacrificeHits',
  'sacrificeFlies',
];
const files = readdirSync(root + '/beta')
  .filter((f) => f.endsWith('.json'))
  .sort();
assert.equal(files.length, 150);
for (const year of [2025, 2024, 2016]) {
  const rows = [];
  for (const file of files.filter((f) => f.startsWith(year + '-'))) {
    const original = read('beta', file),
      input = read(mode, file);
    const identities = (t) => [t.id, ...t.lineup.map((b) => b.id)];
    const teams = (s) => [s.userTeam, ...s.opponents].map(identities);
    assert.deepEqual(teams(input), teams(original));
    assert.equal(input.seed, original.seed);
    const json = JSON.stringify(input);
    const output = simulate(json);
    assert.equal(output, simulate(json));
    const result = JSON.parse(output);
    assert.equal(result.wins + result.losses, 162);
    const games = result.dashboard.games;
    assert.equal(games.length, 162);
    assert.equal(games.filter((g) => g.won).length, result.wins);
    assert.equal(games.at(-1).wins, result.wins);
    if (process.argv.includes('--native')) {
      const binary =
        'target/release/examples/project_season' +
        (process.platform === 'win32' ? '.exe' : '');
      const native = execFileSync(binary, [`${root}/${mode}/${file}`], {
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
      });
      assert.deepEqual(JSON.parse(native), result, file);
    }
    const { batters, totals } = result.batting;
    assert.deepEqual(
      batters.map((b) => b.batterId).sort(),
      identities(input.userTeam).slice(1).sort(),
    );
    assert.equal(totals.runs, result.runsScored);
    for (const field of ['sacrificeHits', 'sacrificeFlies']) {
      assert.equal(
        games.reduce((sum, g) => sum + (g[field]?.[0] ?? 0), 0),
        totals[field] ?? 0,
      );
    }
    for (const field of fields)
      assert.equal(
        totals[field] ?? 0,
        batters.reduce((sum, b) => sum + (b.stats[field] ?? 0), 0),
      );
    rows.push({
      ...totals,
      runsAllowed: result.runsAllowed,
      wins: result.wins,
    });
  }
  assert.equal(rows.length, 50);
  const average = (k) =>
    Number(
      (
        rows.reduce((s, r) => s + (r[k] ?? 0), 0) /
        rows.length /
        (k === 'wins' ? 1 : 162)
      ).toFixed(4),
    );
  console.log(
    JSON.stringify({
      mode,
      year,
      ...Object.fromEntries(
        ['wins', 'runs', 'runsAllowed', ...fields].map((k) => [k, average(k)]),
      ),
    }),
  );
}
