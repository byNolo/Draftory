import { editions } from '../editions';
import { DraftEngine, type DraftState } from '../draft/engine';
import {
  validateBattingOrder,
  type BattingOrder,
} from '../draft/batting-order';

export const SAVE_KEY = 'draftory.mlb.game.v1';
export interface SavedGame {
  schemaVersion: '1.0.0';
  year: number;
  catalogId: string;
  seed: string;
  picks: string[];
  rerollRounds: number[];
  battingOrder: BattingOrder;
  seasonSeed: string;
  defenseEnabled: boolean;
}

export function isSeasonSeed(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^(0|[1-9][0-9]{0,19})$/.test(value) &&
    BigInt(value) <= 18446744073709551615n
  );
}

export function parseSave(raw: string): SavedGame {
  const s = JSON.parse(raw) as SavedGame;
  if (
    !s ||
    s.schemaVersion !== '1.0.0' ||
    !editions.some((e) => e.year === s.year) ||
    typeof s.catalogId !== 'string' ||
    !isSeasonSeed(s.seed) ||
    BigInt(s.seed) > 4294967295n ||
    !isSeasonSeed(s.seasonSeed) ||
    !Array.isArray(s.picks) ||
    s.picks.length > 9 ||
    s.picks.some((p) => typeof p !== 'string') ||
    new Set(s.picks).size !== s.picks.length ||
    !Array.isArray(s.rerollRounds) ||
    s.rerollRounds.length > 3 ||
    !Array.isArray(s.battingOrder) ||
    s.battingOrder.length > 9 ||
    typeof s.defenseEnabled !== 'boolean' ||
    (s.defenseEnabled && !editions.some((e) => e.year === s.year && e.defense))
  )
    throw new Error('This saved game is incompatible.');
  return s;
}

export function restoreSave(engine: DraftEngine, save: SavedGame) {
  if (engine.catalog.id !== save.catalogId || engine.catalog.year !== save.year)
    throw new Error('The saved historical publication has changed.');
  const draft = engine.replay(save.seed, save.picks, save.rerollRounds);
  const order =
    draft.status === 'complete'
      ? validateBattingOrder(draft, save.battingOrder)
      : [];
  return { draft, order };
}

export function saveGame(
  engine: DraftEngine,
  draft: DraftState,
  order: BattingOrder,
  seasonSeed: string,
  defenseEnabled: boolean,
): SavedGame {
  return {
    schemaVersion: '1.0.0',
    year: engine.catalog.year,
    catalogId: engine.catalog.id,
    seed: draft.seed,
    picks: draft.history.map((p) => p.playerId),
    rerollRounds: draft.rerollRounds ?? [],
    battingOrder: order,
    seasonSeed,
    defenseEnabled,
  };
}

export function undoPick(engine: DraftEngine, draft: DraftState): DraftState {
  if (!draft.history.length) return draft;
  const picks = draft.history.slice(0, -1).map((p) => p.playerId);
  return engine.replay(
    draft.seed,
    picks,
    (draft.rerollRounds ?? []).filter((round) => round <= picks.length),
  );
}
