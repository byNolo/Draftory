// Replay original valuation rosters and seeds through the current season adapter.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { POSITIONS } from '../apps/web/src/mlb/draft/engine.ts';
import {
  previewSeason,
  registerPreview,
} from '../apps/web/src/mlb/simulation2.ts';
const year = Number(process.argv[2]);
const root = 'target/simulation-2';
const raw = readFileSync(root + '/matchups/sim2-' + year + '.json');
assert.equal(
  createHash('sha256').update(raw).digest('hex'),
  JSON.parse(readFileSync('contracts/mlb-matchups-hashes-v1.json'))[year],
);
const bundle = JSON.parse(raw);
const original = bundle.history
  ? undefined
  : JSON.parse(
      readFileSync(
        (year === 2016 ? 'apps/web/src/generated' : 'data/publications') +
          '/mlb-draft-' +
          year +
          '-v2.json',
      ),
    );
const catalog = registerPreview(original, bundle);
mkdirSync(root + '/paired25', { recursive: true });
for (const strategy of ['first', 'cheapest', 'ops']) {
  for (let n = 1; n <= 8; n++) {
    const name = year + '-' + strategy + '-' + n + '.json';
    const base = JSON.parse(readFileSync(root + '/paired/' + name));
    const ids = base.userTeam.lineup.map((p) =>
      p.id.slice(('draft:' + year + ':').length),
    );
    const history = ids.map((playerId, i) => ({
      playerId,
      position: POSITIONS[i],
    }));
    const next = previewSeason(
      year,
      { catalogId: catalog.id, history },
      ids,
      base.seed,
    );
    assert.equal(next.opponents.length, 30);
    assert.deepEqual(
      next.userTeam.lineup.map((p) => p.profileId),
      base.userTeam.lineup.map((p) => p.profileId),
    );
    assert.deepEqual(
      next.config.defense.assignments.map((p) => p.playerId),
      base.config.defense.assignments.map((p) => p.playerId),
    );
    writeFileSync(root + '/paired25/' + name, JSON.stringify(next));
  }
}
