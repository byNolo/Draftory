// Compare complete paired drafts. Ten replays of one roster are one cluster.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const fmt = (x) => x.toFixed(2);
const load = (mode) =>
  JSON.parse(
    readFileSync('target/simulation-2/schedule-' + mode + '.json', 'utf8'),
  );
const live = load('live');
console.log('year mode wins scored allowed 82+% 90+% pairedChange +/-95%');
for (const mode of [
  'live',
  'rotate',
  'equal',
  ...(process.argv.includes('--league') ? ['league'] : []),
]) {
  const rows = load(mode);
  assert.equal(rows.length, 270);
  for (const year of [2016, 2024, 2025]) {
    const counts = new Map();
    const group = rows.filter((r) => r.year === year);
    assert.equal(group.length, 90);
    const delta = group.map((r, i) => {
      const original = live.find((o) => o.year === year && o.seed === r.seed);
      assert.equal(r.seed, 1001 + i);
      for (const key of ['order', 'positions', 'user', 'spent', 'forced'])
        assert.deepEqual(r[key], original[key]);
      assert.equal(new Set(r.clubs).size, mode === 'league' ? 30 : 9);
      if (mode === 'league')
        assert(original.clubs.every((c) => r.clubs.includes(c)));
      else if (mode !== 'rotate') assert.deepEqual(r.clubs, original.clubs);
      for (const club of r.clubs) counts.set(club, (counts.get(club) ?? 0) + 1);
      assert.equal(r.results.length, 10);
      return mean(r.results.map(([w], j) => w - original.results[j][0]));
    });
    assert.equal(counts.size, ['rotate', 'league'].includes(mode) ? 30 : 9);
    for (const count of counts.values())
      assert.equal(count, mode === 'rotate' ? 27 : 90);
    const games = group.flatMap((r) => r.results);
    const avg = mean(delta);
    const margin =
      1.99 *
      Math.sqrt(mean(delta.map((x) => (x - avg) ** 2)) / (delta.length - 1));
    console.log(
      year,
      mode,
      ...[0, 1, 2].map((i) => fmt(mean(games.map((g) => g[i])))),
      ...[82, 90].map((n) =>
        fmt(100 * mean(games.map(([w]) => Number(w >= n)))),
      ),
      fmt(avg),
      fmt(margin),
    );
  }
}
