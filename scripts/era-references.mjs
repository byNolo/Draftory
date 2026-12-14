// Freeze legal valuation rosters without shipping the bootstrap prices.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { DraftEngine, POSITIONS } from '../apps/web/src/mlb/draft/engine.ts';
import {
  previewSeason,
  registerPreview,
} from '../apps/web/src/mlb/simulation2.ts';
const year = Number(process.argv[2]);
const root = 'target/simulation-2';
const path = root + '/skills/sim2-' + year + '.json';
const bundle = JSON.parse(readFileSync(path, 'utf8'));
const engine = new DraftEngine(registerPreview(undefined, bundle));
mkdirSync(root + '/paired', { recursive: true });
function ops(id) {
  const total = (k) =>
    bundle.history[id].stints.reduce((n, s) => n + s.counts[k], 0);
  const ab = total('AB'),
    h = total('H'),
    free = total('BB') + total('HBP');
  return (
    (h + free) / (ab + free + total('SF')) +
    (h + total('2B') + 2 * total('3B') + 3 * total('HR')) / ab
  );
}
for (const [strategy, score] of Object.entries({
  first: () => 0,
  cheapest: (id) => -engine.player(id).price,
  ops,
})) {
  for (let i = 1; i <= 8; i++) {
    let draft = engine.start(String(i));
    while (draft.status === 'drafting')
      draft = engine.select(
        draft,
        [...draft.offers].sort((a, b) => score(b) - score(a))[0],
      );
    const order = POSITIONS.map(
      (pos) => draft.history.find((p) => p.position === pos).playerId,
    );
    const input = previewSeason(year, draft, order, String(i * 10));
    writeFileSync(
      root + '/paired/' + year + '-' + strategy + '-' + i + '.json',
      JSON.stringify(input),
    );
    if (strategy === 'first' && i === 1) bundle.template = input;
  }
}
writeFileSync(path, JSON.stringify(bundle));
