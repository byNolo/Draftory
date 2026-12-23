import type { Daily } from '../../../../../services/daily';
export type { Daily };
export const recordKey = 'draftory.daily.record';
export function records() {
  try {
    const r = JSON.parse(localStorage.getItem(recordKey) ?? 'null');
    if (Number.isInteger(r?.id) && Array.isArray(r.wins))
      return r as {
        id: number;
        wins: number[];
        best: number;
        streak: number;
        game: string;
        result: unknown;
      };
  } catch {
    /* Storage is optional for Classic */
  }
  return {
    id: 0,
    wins: [] as number[],
    best: 0,
    streak: 0,
    game: '',
    result: null,
  };
}
export function finish(
  day: Daily,
  game: string,
  result: unknown,
  wins: number,
) {
  const last = records();
  if (last.id >= day.id)
    throw Error('Already played. Reload to see your official result.');
  const streak = last.id === day.id - 1 ? last.streak + 1 : 1;
  localStorage.setItem(
    recordKey,
    JSON.stringify({
      id: day.id,
      wins: [...last.wins, wins],
      streak,
      best: Math.max(streak, last.best),
      game,
      result,
    }),
  );
}
