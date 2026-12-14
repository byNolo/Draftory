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
  assert.equal(sim2.length, editions.length);
  for (const { year, catalogId } of editions) {
    const file = sim2.find((n) => n.startsWith('sim2-' + year + '-'));
    assert(file);
    const bytes = read(file);
    assert.equal(
      file,
      'sim2-' +
        year +
        '-' +
        createHash('sha256').update(bytes).digest('hex').slice(0, 16) +
        '.json',
    );
    const bundle = JSON.parse(bytes);
    assert.equal(bundle.catalogId, catalogId);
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
    assert.equal(new Set(bundle.opponentLabels.map((t) => t.id)).size, 30);
    assert.equal(bundle.template.opponents.length, 30);
    bundle.template.opponents.forEach((team, i) => {
      const label = bundle.opponentLabels[i];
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
console.log('Verified MLB beta for', editions.map((e) => e.year).join(', '));
