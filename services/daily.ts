const eastern = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});
function date(now: number) {
  const [month, day, year] = eastern.format(now).split('/').map(Number);
  return Date.UTC(year, month - 1, day);
}
export function daily(now: number) {
  const day = date(now);
  const id = 1 + (day - Date.UTC(2026, 11, 22)) / 86400000;
  const years = Array.from({ length: 26 }, (_, i) => 2000 + i);
  let rng = Math.floor((id - 1) / 26) >>> 0;
  function draw() {
    rng = (Math.imul(1664525, rng) + 1013904223) >>> 0;
    return rng;
  }
  for (let i = 25; i > 0; i--) {
    const j = Math.floor((draw() / 4294967296) * (i + 1));
    [years[i], years[j]] = [years[j], years[i]];
  }
  // The next Eastern midnight is either 04:00 or 05:00 UTC.
  let reset = day + 28 * 3600000;
  if (date(reset) === day) reset += 3600000;
  rng = id >>> 0;
  for (let i = 0; i < 5; i++) draw();
  return {
    id,
    year: years[(((id - 1) % 26) + 26) % 26],
    seed: String(draw()),
    season: String(draw()),
    now,
    reset,
  };
}
export type Daily = ReturnType<typeof daily>;
