import { editions, playableYears } from '../editions';
import {
  DraftEngine,
  POSITIONS,
  type Position,
  type DraftState,
} from '../draft/engine';
import {
  validateBattingOrder,
  type BattingOrder,
} from '../draft/batting-order';

export const SAVE_KEY =
  import.meta.env?.MODE === 'simulation2'
    ? 'draftory.mlb.sim2.rank.v1'
    : 'draftory.mlb.game.v1';
export interface SavedGame {
  awaitingReplacement?: boolean;
  schemaVersion: '1.0.0' | '1.1.0';
  layouts?: (Position[] | null)[];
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
    (s.schemaVersion !== '1.0.0' && s.schemaVersion !== '1.1.0') ||
    !playableYears.includes(s.year) ||
    typeof s.catalogId !== 'string' ||
    (s.awaitingReplacement !== undefined &&
      typeof s.awaitingReplacement !== 'boolean') ||
    !isSeasonSeed(s.seed) ||
    BigInt(s.seed) > 4294967295n ||
    !isSeasonSeed(s.seasonSeed) ||
    !Array.isArray(s.picks) ||
    s.picks.length > 9 ||
    (s.schemaVersion === '1.0.0'
      ? s.layouts !== undefined
      : !Array.isArray(s.layouts) ||
        s.layouts.length !== s.picks.length ||
        s.layouts.some(
          (row, i) =>
            row !== null &&
            (!Array.isArray(row) ||
              row.length !== i + 1 ||
              new Set(row).size !== row.length ||
              row.some((pos) => !POSITIONS.includes(pos))),
        )) ||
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
  const draft = engine.replay(
    save.seed,
    save.picks,
    save.rerollRounds,
    save.layouts,
  );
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
    ...(draft.history.some((p) => p.layout)
      ? {
          schemaVersion: '1.1.0' as const,
          layouts: draft.history.map((p) => p.layout ?? null),
        }
      : { schemaVersion: '1.0.0' as const }),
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
    draft.history.slice(0, -1).map((p) => p.layout),
  );
}
