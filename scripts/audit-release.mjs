// Fail closed if the public build contains the internal harness or stale shards.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root = 'target/mlb-public';
const assets = root + '/assets/';
const read = (name) => readFileSync(assets + name);
const names = readdirSync(assets);
const json = names.filter((n) => n.endsWith('.json'));
const manifests = json
  .filter((n) => n.startsWith('manifest-'))
  .map((n) => JSON.parse(read(n)));
const expected = new Set();
const editions = JSON.parse(
  readFileSync('contracts/mlb-editions-v1.json'),
).editions;
const sim2 = json.filter((n) => n.startsWith('sim2-'));
if (process.argv.includes('--simulation2') || sim2.length) {
  const years = JSON.parse(readFileSync('contracts/mlb-eras-v1.json')).years;
  const hashes = JSON.parse(
    readFileSync('contracts/mlb-matchups-hashes-v1.json'),
  );
  assert.equal(sim2.length, years.length);
  for (const year of years) {
    const legacy = editions.find((e) => e.year === year);
    const file = sim2.find((n) => n.startsWith('sim2-' + year + '-'));
    assert(file);
    const bytes = read(file);
    assert.equal(
      createHash('sha256').update(bytes).digest('hex'),
      hashes[year],
      'Unverified season ' + year,
    );
    assert.equal(
      file,
      'sim2-' +
        year +
        '-' +
        createHash('sha256').update(bytes).digest('hex').slice(0, 16) +
        '.json',
    );
    const bundle = JSON.parse(bytes);
    const statsFile = names.find((n) => n.startsWith('stats-' + year + '-'));
    assert(statsFile);
    expected.add(statsFile);
    const raw = read(statsFile);
    assert.equal(
      statsFile,
      'stats-' +
        year +
        '-' +
        createHash('sha256').update(raw).digest('hex').slice(0, 16) +
        '.json',
    );
    const stats = JSON.parse(raw);
    assert.equal(stats.year, year);
    assert.equal(stats.version, 1);
    assert.equal(
      Object.keys(stats.players).length,
      bundle.catalog.players.length,
    );
    for (const player of bundle.catalog.players) {
      assert(Number.isInteger(stats.players[player.id].opsPlus));
      const war = stats.players[player.id].war;
      assert.equal(war.source, 'Draftory estimate');
      assert(Number.isFinite(war.value));
    }
    if (legacy) assert.equal(bundle.catalogId, legacy.catalogId);
    else {
      assert.equal(bundle.source.year, year);
      assert.equal(bundle.template.config.defense.model.year, year);
      assert.equal(bundle.template.userTeam.id, 'draft:' + year);
      for (const p of bundle.catalog.players) {
        const player = bundle.history[p.id];
        assert(
          player.id === p.id &&
            player.year === year &&
            player.profileId === p.profileId,
        );
        assert(
          player.stints.length &&
            player.stints.every((s) =>
              bundle.opponentLabels.some(
                (team) => team.id === 'representative:' + year + ':' + s.teamId,
              ),
            ),
        );
        assert.equal(bundle.profiles[p.id].provenance.playerId, p.id);
        assert.equal(bundle.profiles[p.id].sampleOpportunities, p.pa);
      }
    }
    for (const { id, positions } of bundle.catalog.players) {
      const turns = bundle.skills[id].doublePlay;
      if (turns) {
        assert.equal(turns.length, 2);
        turns.forEach((row, i) => {
          assert.equal(row.length, 2);
          for (const value of row) {
            assert(Number.isInteger(value) && Math.abs(value) <= 80000);
            if (value) assert(positions.includes(['2B', 'SS'][i]));
          }
        });
      }
      const matrix = bundle.skills[id].outfieldArm;
      if (!matrix) continue;
      assert.equal(matrix.length, 3);
      matrix.forEach((row, i) => {
        assert.equal(row.length, 9);
        for (const value of row) {
          assert(Number.isInteger(value) && Math.abs(value) <= 25000);
          if (value) assert(positions.includes(['LF', 'CF', 'RF'][i]));
        }
      });
    }
    assert.equal(bundle.catalog.defaultBudget, 65);
    assert.equal(bundle.catalog.pricingPolicy, 'mlb-2.1-season-rank-v1');
    assert(
      bundle.catalog.players.every(
        ({ price, id }) =>
          bundle.skills?.[id] &&
          Number.isInteger(price) &&
          price >= 1 &&
          price <= 30,
      ),
    );
    assert.equal(bundle.catalog.year, year);
    assert.equal(bundle.template.schemaVersion, '1.6.0');
    assert.equal(bundle.template.modelVersion, 'full-league-162-v1');
    assert.equal(bundle.template.games, 162);
    assert.equal(bundle.template.pitchingEnvironment.mode, 'opponentStaffV1');
    assert.equal(bundle.template.userTeam.environment.staff, undefined);
    assert.equal(new Set(bundle.opponentLabels.map((t) => t.id)).size, 30);
    assert.equal(bundle.template.opponents.length, 30);
    const totals = bundle.opponentLabels.reduce(
      (sum, { staffCounts: c }) => [sum[0] + c.left, sum[1] + c.pa],
      [0, 0],
    );
    assert(Object.keys(bundle.matchups).length > 0);
    for (const [id, skills] of Object.entries(bundle.skills)) {
      if (skills.platoonWalk == null) continue;
      const m = bundle.matchups[id];
      assert(['L', 'R'].includes(m.bats) && Math.min(m.left, m.right) >= 20);
      assert(
        Number.isInteger(skills.platoonWalk) &&
          Math.abs(skills.platoonWalk) <= 100000,
      );
    }
    bundle.template.opponents.forEach((team, i) => {
      const label = bundle.opponentLabels[i];
      assert(label.staffCounts.pa > 0);
      assert.equal(
        team.environment.staff.leftDelta,
        Math.round(
          1e6 *
            (label.staffCounts.left / label.staffCounts.pa -
              totals[0] / totals[1]),
        ),
      );
      for (const key of ['strikeout', 'walk', 'homeRun']) {
        const multiplier = team.environment.staff[key];
        assert(
          Number.isInteger(multiplier) &&
            multiplier >= 500000 &&
            multiplier <= 1500000,
        );
      }
      assert(
        team.id.startsWith('representative:' + year + ':') &&
          team.id === label.id &&
          label.name &&
          label.abbreviation,
      );
      assert.equal(new Set(team.lineup.map((p) => p.profileId)).size, 9);
    });
    expected.add(file);
  }
}
assert.equal(manifests.length, editions.length);
for (const { year, catalogId, datasetId, pilotId, opponentId } of editions) {
  const manifest = manifests.find((m) => m.catalogId === catalogId);
  assert.equal(manifest.dataset.id, datasetId);
  assert.equal(manifest.dataset.year, year);
  for (const [prefix, id] of [
    ['mlb-draft-', catalogId],
    ['mlb-pilot-', pilotId],
    ['opponents-', opponentId],
  ]) {
    const file = json.find((n) => n.startsWith(prefix + year + '-'));
    assert.equal(JSON.parse(read(file)).id, id);
    expected.add(file);
  }
  for (const [player, digest] of Object.entries(manifest.players)) {
    const file = json.find((n) => n.startsWith(digest + '-'));
    assert(file);
    const bytes = read(file);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), digest);
    assert.equal(JSON.parse(bytes).player.id, player);
    expected.add(file);
  }
}
const chunks = names
  .filter((n) => n.endsWith('.js'))
  .map((n) => read(n).toString())
  .join('\n');
for (const file of sim2) assert(chunks.includes(file));
assert.doesNotMatch(
  chunks,
  /DeveloperHarness|Export session JSON|Local playtest tools|Season seed and model notes|Game seed:|defense-2024/,
);
assert.match(
  readFileSync(root + '/_headers', 'utf8'),
  /X-Robots-Tag: noindex, nofollow/,
);
for (const file of readdirSync(root))
  assert(
    ['index.html', '404.html', 'assets', '_headers', '.assetsignore'].includes(
      file,
    ),
    file,
  );
for (const file of names) {
  if (expected.has(file) || /^(manifest-|defense-2024-).*\.json$/.test(file))
    continue;
  assert(
    /^(game-|players-\d{4}-|season\.worker-|sim_wasm_bg-).+\.(js|css|wasm)$/.test(
      file,
    ),
    file,
  );
}
// Vite emits this asset from an internal static import even after tree shaking.
writeFileSync(root + '/.assetsignore', '/assets/defense-2024-*.json\n');
console.log('Verified MLB beta for', sim2.length || editions.length, 'seasons');
