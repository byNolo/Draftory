import index from '../../../../contracts/mlb-editions-v1.json' with { type: 'json' };
export const editions = index.editions;
export function edition(year: number) {
  const selected = editions.find((e) => e.year === year);
  if (!selected) throw new Error('Unknown MLB edition');
  return selected;
}
