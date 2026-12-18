// Compare identical published drafts, rosters, opponents and replay seeds.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = 'target/simulation-2/';
const load = (name) => JSON.parse(readFileSync(root + name + '.json', 'utf8'));
const hashes = {};
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const all = [];
const years = JSON.parse(readFileSync('contracts/mlb-eras-v1.json')).years;
const old = JSON.parse(readFileSync('contracts/mlb-editions-v1.json')).editions;
const outfield = process.argv.includes('--outfield');
const turns = process.argv.includes('--turns');
assert(!(turns && outfield));
const controls = JSON.parse(
  readFileSync(
    turns
      ? 'contracts/mlb-outfield-hashes-v1.json'
      : outfield
        ? 'contracts/mlb-staff-hashes-v1.json'
        : 'contracts/mlb-era-hashes-v1.json',
  ),
);
const hash = (name) =>
  createHash('sha256')
    .update(readFileSync(root + name + '.json'))
    .digest('hex');
function describe(pairs) {
  const wins = pairs.flatMap((p) => p.results.map((g) => g[0]));
  const delta = pairs.map((p) =>
    mean(p.results.map((g, j) => g[0] - p.before[j][0])),
  );
  const diff = mean(delta);
  const margin =
    1.96 *
    Math.sqrt(mean(delta.map((d) => (d - diff) ** 2)) / (pairs.length - 1));
  return [
    mean(wins),
    diff,
    margin,
    ...[82, 90].map((n) => 100 * mean(wins.map((w) => Number(w >= n)))),
    ...[1, 2].map((i) =>
      mean(
        pairs.flatMap((p) => p.results.map((g, j) => g[i] - p.before[j][i])),
      ),
    ),
  ]
    .map((x) => x.toFixed(2))
    .join(' ');
}
console.log('Year wins change margin 82% 90% RSchange RAchange');
for (const year of years) {
  const ref =
    (turns ? 'outfield' : outfield ? 'pitching' : 'league') + '/sim2-' + year;
  assert.equal(hash(ref), controls[year]);
  const source = load(ref);
  const path =
    (turns ? 'turns' : outfield ? 'outfield' : 'pitching') + '/sim2-' + year;
  const next = load(path);
  hashes[year] = hash(path);
  assert.equal(next.template.pitchingEnvironment.mode, 'opponentStaffV1');
  if (turns) {
    assert.notEqual(next.leagueId, source.leagueId);
    next.leagueId = source.leagueId;
    for (const s of Object.values(next.skills)) delete s.doublePlay;
  } else if (outfield) {
    assert.notEqual(next.leagueId, source.leagueId);
    next.leagueId = source.leagueId;
    for (const bundle of [source, next]) {
      for (const skill of Object.values(bundle.skills)) {
        delete skill.advance;
        delete skill.outfieldArm;
      }
      for (const team of [
        bundle.template.userTeam,
        ...bundle.template.opponents,
      ]) {
        for (const player of team.lineup) delete player.skills.advance;
      }
    }
  } else {
    next.template.pitchingEnvironment.mode = 'leagueAverage';
    next.leagueId = source.leagueId;
    for (const label of next.opponentLabels) {
      const { pa, walk, k, hr } = label.staffCounts;
      assert(
        pa > 0 && walk + k + hr <= pa && [walk, k, hr].every((n) => n >= 0),
      );
      delete label.staffCounts;
    }
    for (const team of next.template.opponents) {
      assert(team.environment.staff);
      delete team.environment.staff;
    }
  }
  assert.deepEqual(source, next);
  if ((outfield || turns) && process.argv.includes('--assets-only')) continue;
  const previous = turns
    ? load('outfield-pass-' + year)
    : outfield
      ? load('staff-pass-' + year)
      : load(
          'schedule-' + (old.some((e) => e.year === year) ? 'league' : year),
        ).filter((r) => r.year === year);
  const rows = load(
    (turns ? 'turns-pass-' : outfield ? 'outfield-pass-' : 'staff-pass-') +
      year,
  );
  assert.equal(previous.length, 90);
  assert.equal(rows.length, 90);
  const pairs = rows.map(({ results, ...r }, i) => {
    const { results: before, ...beforeDraft } = previous[i];
    assert.deepEqual(r, beforeDraft);
    assert.equal(results.length, 10);
    assert.equal(before.length, 10);
    return { results, before };
  });
  all.push(...pairs);
  console.log(year, describe(pairs));
}
if (all.length) {
  console.log('All', describe(all));
  const baseline = all.flatMap(({ before }) => before.map((game) => game[0]));
  console.log(
    'Control wins, 82%, 90%',
    mean(baseline).toFixed(2),
    ...[82, 90].map((n) =>
      (100 * mean(baseline.map((w) => Number(w >= n)))).toFixed(2),
    ),
  );
}
const manifest = turns
  ? 'contracts/mlb-turns-hashes-v1.json'
  : outfield
    ? 'contracts/mlb-outfield-hashes-v1.json'
    : 'contracts/mlb-staff-hashes-v1.json';
if (process.argv.includes('--verify'))
  assert.deepEqual(hashes, JSON.parse(readFileSync(manifest)));
else if (process.argv.includes('--pin'))
  writeFileSync(manifest, JSON.stringify(hashes, null, 2) + '\n');
