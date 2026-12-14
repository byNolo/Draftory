// Match a legal infield swap with unchanged batters, hitting order and error ratios.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DraftEngine } from '../apps/web/src/mlb/draft/engine.ts';
import {
  previewSeason,
  registerPreview,
} from '../apps/web/src/mlb/simulation2.ts';
import init, {
  simulate_season_summary_json as simulate,
} from '../apps/web/src/wasm/sim_wasm.js';
await init({
  module_or_path: readFileSync('apps/web/src/wasm/sim_wasm_bg.wasm'),
});
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const positions = ['1B', '2B', '3B', 'SS'];
for (const year of [2025, 2024, 2016]) {
  const dir = year === 2016 ? 'apps/web/src/generated' : 'data/publications';
  const bundle = read('target/simulation-2/skills/sim2-' + year + '.json');
  const engine = new DraftEngine(
    registerPreview(read(dir + '/mlb-draft-' + year + '-v2.json'), bundle),
  );
  let matched = false;
  for (let i = 1; i <= 100 && !matched; i++) {
    let draft = engine.start(String(i));
    while (draft.status === 'drafting')
      draft = engine.select(draft, draft.offers[0]);
    const ids = draft.history.map((p) => p.playerId);
    const coverage = (d) =>
      d.history.reduce(
        (sum, p) =>
          sum +
          (bundle.skills[p.playerId].range[positions.indexOf(p.position)] ?? 0),
        0,
      );
    for (const p of draft.history) {
      if (!positions.includes(p.position)) continue;
      for (const to of engine.destinations(draft, p.playerId)) {
        if (!positions.includes(to) || to === p.position) continue;
        const swap = engine.move(draft, p.playerId, to);
        const shift = coverage(swap) - coverage(draft);
        if (Math.abs(shift) < 500) continue;
        const pair = [draft, swap].map((d) => previewSeason(year, d, ids, '1'));
        assert.deepEqual(pair[0].userTeam, pair[1].userTeam);
        for (const input of pair)
          for (const f of input.config.defense.assignments)
            f.errorRatio = 1000000;
        let different = 0;
        for (let seed = 1; seed <= 10; seed++) {
          const [a, b] = pair.map((input) =>
            JSON.parse(
              simulate(JSON.stringify({ ...input, seed: String(seed) })),
            ),
          );
          if (a.runsAllowed !== b.runsAllowed) different++;
        }
        assert(different > 0);
        console.log(
          year,
          i,
          engine.player(p.playerId).name,
          p.position,
          to,
          shift,
          different,
        );
        matched = true;
        break;
      }
      if (matched) break;
    }
  }
  assert(matched, 'No matching infield swap');
}
