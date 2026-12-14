import index from '../../../../contracts/mlb-editions-v1.json' with { type: 'json' };
import eras from '../../../../contracts/mlb-eras-v1.json' with { type: 'json' };
export const editions = index.editions;
export const playableYears =
  import.meta.env?.MODE === 'simulation2'
    ? eras.years
    : editions.map((e) => e.year);
export const isArchiveYear = (year: number) =>
  playableYears.includes(year) && !editions.some((e) => e.year === year);
export function edition(year: number) {
  const selected = editions.find((e) => e.year === year);
  if (!selected) throw new Error('Unknown MLB edition');
  return selected;
}
