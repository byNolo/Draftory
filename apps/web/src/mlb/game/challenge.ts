import { RULES, REROLL_RULES, type DraftState } from '../draft/engine';
import { edition, isArchiveYear } from '../editions';

export const PREVIOUS_KEY =
  import.meta.env?.MODE === 'simulation2'
    ? 'draftory.mlb.sim2.rank.previous.v1'
    : 'draftory.mlb.previous.v1';
export type Attempt = {
  challenge: string;
  wins: number;
  differential: number;
  picks: string[];
};
export function challengeId(
  year: number,
  draft: DraftState,
  seasonSeed: string,
  defense: boolean,
) {
  return JSON.stringify([
    isArchiveYear(year) ? { year } : edition(year),
    ...(import.meta.env?.MODE === 'simulation2'
      ? [
          draft.catalogId,
          'opportunity-nine-inning-v1',
          'full-league-162-v1',
          'opponentStaffV1',
          'outfieldHoldsV1',
          'doublePlayV1',
          'staffHandV1',
        ]
      : []),
    RULES,
    REROLL_RULES,
    draft.rngVersion,
    draft.config,
    draft.seed,
    seasonSeed,
    defense,
  ]);
}
export function readPrevious(): Attempt | undefined {
  try {
    const value = JSON.parse(
      localStorage.getItem(PREVIOUS_KEY) ?? 'null',
    ) as Attempt | null;
    if (
      value &&
      typeof value.challenge === 'string' &&
      Number.isInteger(value.wins) &&
      value.wins >= 0 &&
      value.wins <= 162 &&
      Number.isSafeInteger(value.differential) &&
      Array.isArray(value.picks) &&
      value.picks.length === 9 &&
      value.picks.every((p) => typeof p === 'string')
    )
      return value;
  } catch {
    /* Optional comparison is unavailable. */
  }
}
export function outcome(wins: number) {
  return wins >= 90
    ? '90-win challenge complete'
    : wins >= 82
      ? 'Winning season'
      : 'Season complete';
}
