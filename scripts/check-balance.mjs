// Run from repository root after building WASM and browser publications.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import init, {
  simulate_season_summary_json as simulate,
} from '../apps/web/src/wasm/sim_wasm.js';
import { DraftEngine, POSITIONS } from '../apps/web/src/mlb/draft/engine.ts';
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const avg = (xs) =>
  Number((xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2));
await init({
  module_or_path: readFileSync('apps/web/src/wasm/sim_wasm_bg.wasm'),
});
const preview = process.argv.includes('--simulation2');
const yearArgument = process.argv.slice(2).find((arg) => /^\d{4}$/.test(arg));
// Freeze actual legal teams before a model comparison; never change live publications.
const freeze = process.argv.includes('--freeze');
assert(
  !(preview && freeze),
  'Never overwrite beta benchmarks with a candidate',
);
const root = 'target/simulation-2/beta';
if (freeze) mkdirSync(root, { recursive: true });
const generated = 'apps/web/src/generated';
for (const { year, catalogId } of read('contracts/mlb-editions-v1.json')
  .editions) {
  if (yearArgument && String(year) !== yearArgument) continue;
  const dir = year === 2016 ? generated : 'data/publications';
  const catalog = read(`${dir}/mlb-draft-${year}-v2.json`);
  assert.equal(catalog.id, catalogId);
  let build;
  let measured = catalog;
  if (preview) {
    const bundle = read(`target/simulation-2/preview/sim2-${year}.json`);
    const adapter = await import('../apps/web/src/mlb/simulation2.ts');
    measured = adapter.registerPreview(catalog, bundle);
    build = adapter.previewSeason;
  }
  const engine = new DraftEngine(measured);
  const pilot = read(
    year === 2024
      ? `${generated}/mlb-pilot-2024.json`
      : `${dir}/mlb-pilot-${year}-v1.json`,
  );
  const opponents = read(`${dir}/opponents-${year}-v1.json`);
  const folder = `${generated}/browser-${year}`;
  const players = new Map(
    Object.entries(read(folder + '/manifest.json').players).map(([id, key]) => {
      const { player, profile } = read(folder + '/' + key + '.json');
      function total(stat) {
        return player.stints.reduce((n, s) => {
          assert(Number.isInteger(s.counts[stat]));
          return n + s.counts[stat];
        }, 0);
      }
      const ab = total('AB'),
        h = total('H'),
        free = total('BB') + total('HBP');
      const ops =
        (h + free) / (ab + free + total('SF')) +
        (h + total('2B') + 2 * total('3B') + 3 * total('HR')) / ab;
      assert(Number.isFinite(ops));
      return [id, { profile, ops }];
    }),
  );
  const teamId = 'draft:' + year;
  for (const [strategy, score] of Object.entries({
    first: () => 0,
    cheapest: (id) => -engine.player(id).price,
    expensive: (id) => engine.player(id).price,
    ops: (id) => players.get(id).ops,
    reroll: (id) => players.get(id).ops,
  })) {
    const wins = [],
      spent = [];
    let forced = 0;
    for (let i = 1; i <= (freeze ? 10 : preview ? 20 : 100); i++) {
      let draft = engine.start(String(i));
      while (draft.status === 'drafting') {
        if (strategy === 'reroll' && engine.canReroll(draft)) {
          draft = engine.reroll(draft);
          continue;
        }
        if (draft.offers.length === 1) forced++;
        draft = engine.select(
          draft,
          [...draft.offers].sort((a, b) => score(b) - score(a))[0],
        );
      }
      const picks = draft.history.map((p) => p.playerId);
      assert.equal(new Set(picks).size, 9);
      assert(draft.remainingBudget >= 0);
      assert.deepEqual(
        engine.replay(draft.seed, picks, draft.rerollRounds),
        draft,
      );
      spent.push(draft.config.budget - draft.remainingBudget);
      const profiles = new Map(opponents.profiles.map((p) => [p.id, p]));
      const lineup = POSITIONS.map((position) => {
        const id = draft.history.find((p) => p.position === position).playerId;
        const { profile } = players.get(id);
        profiles.set(profile.id, profile);
        return { id: teamId + ':' + id, profileId: profile.id };
      });
      const input = {
        ...pilot.season,
        userLineupKind: 'synthetic',
        userTeam: { id: teamId, lineup },
        opponentSetKind: opponents.opponentSetKind,
        opponents: opponents.opponents.map((t) => ({
          id: t.id,
          lineup: t.lineup.map(({ id, profileId }) => ({ id, profileId })),
        })),
        profiles: [...profiles.values()].sort((a, b) => (a.id < b.id ? -1 : 1)),
      };
      if (freeze) {
        writeFileSync(
          `${root}/${year}-${strategy}-${i}.json`,
          JSON.stringify({ ...input, seed: String(i * 10) }),
        );
        continue;
      }
      const candidate = preview
        ? build(
            year,
            draft,
            POSITIONS.map(
              (position) =>
                draft.history.find((p) => p.position === position).playerId,
            ),
            '0',
          )
        : input;
      for (let j = 0; j < (preview ? 5 : 10); j++) {
        const json = JSON.stringify({ ...candidate, seed: String(i * 10 + j) });
        const output = simulate(json);
        if (j === 0) assert.equal(simulate(json), output);
        const result = JSON.parse(output);
        assert.equal(result.wins + result.losses, 162);
        wins.push(result.wins);
      }
    }
    if (freeze) continue;
    console.log(
      JSON.stringify({
        year,
        strategy,
        seasons: wins.length,
        spent: avg(spent),
        forced,
        wins: avg(wins),
        min: Math.min(...wins),
        max: Math.max(...wins),
        winning: wins.filter((n) => n >= 82).length,
        elite: wins.filter((n) => n >= 90).length,
      }),
    );
  }
}
