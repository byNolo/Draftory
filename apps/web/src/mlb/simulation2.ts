import type { OpponentLabel } from './game/SeasonDashboard';
import type { Player } from '../lib/api/player-data';
import type { Catalog, DraftState, Position } from './draft/engine';
import type { SeasonInput } from './season-input';

interface Running {
  sb: number;
  cs: number;
  opportunities: number;
  observed: boolean;
}
interface Fielding {
  battingProfileId: string;
  playerId: string;
  position: Position;
  errorRatio: number;
  status: string;
}
interface Skills {
  platoonWalk?: number;
  advance: number;
  range: number[];
  catcher: number;
  outfieldArm?: number[][];
  doublePlay?: number[][];
}
export type BattingSource = Pick<
  Player,
  'id' | 'profileId' | 'year' | 'stints'
>;
export interface HistoricalMetrics {
  opsPlus: number | null;
  war?: {
    value: number;
    source: 'Draftory estimate';
  };
}
interface Bundle {
  matchups?: Record<
    string,
    { bats: 'L' | 'R' | 'S'; left: number; right: number }
  >;
  metrics?: Record<string, HistoricalMetrics>;
  history?: Record<string, BattingSource>;
  leagueId?: string;
  opponentLabels?: OpponentLabel[];
  source?: { year: number };
  skills?: Record<string, Skills>;
  catalog: Catalog;
  catalogId: string;
  profiles: Record<string, SeasonInput['profiles'][number]>;
  field: Record<string, Partial<Record<Position, Fielding>>>;
  running: Record<string, Running>;
  template: SeasonInput;
}

declare const __MLB_STATS__: Record<number, string>;
export function historicalMetrics(year: number, id: string) {
  const data = editions.get(year)?.metrics?.[id];
  if (
    data?.war &&
    (!Number.isFinite(data.war.value) ||
      data.war.source !== 'Draftory estimate')
  )
    return { opsPlus: data.opsPlus };
  return data;
}
async function loadMetrics(year: number) {
  try {
    const response = await fetch(__MLB_STATS__[year]);
    if (!response.ok) return;
    const data = await response.json();
    if (data.version === 1 && data.year === year)
      return data.players as Record<string, HistoricalMetrics>;
  } catch {
    // Missing display stats must never prevent a draft.
    return;
  }
}
declare const __MLB_BUNDLES__: Record<number, string>;
const editions = new Map<number, Bundle>();
export function archivedBatting(year: number, id: string) {
  const data = editions.get(year);
  const player = data?.history?.[id];
  if (!player) return undefined;
  return {
    ...player,
    stints: player.stints.map((stint) => ({
      ...stint,
      teamName:
        data?.opponentLabels?.find(
          (t) => t.id === 'representative:' + year + ':' + stint.teamId,
        )?.name ?? stint.teamId,
    })),
  };
}
export async function previewCatalog(
  year: number,
  original?: Catalog,
  active?: () => boolean,
) {
  if (!__MLB_BUNDLES__[year]) throw new Error('Unknown edition');
  const [response, metrics] = await Promise.all([
    fetch(__MLB_BUNDLES__[year]),
    loadMetrics(year),
  ]);
  if (!response.ok) throw new Error('Simulation 2.5 data unavailable');
  const bundle: Bundle = await response.json();
  if (metrics) bundle.metrics = metrics;
  if (
    bundle.catalog.pricingPolicy !== 'mlb-2.1-season-rank-v1' ||
    bundle.catalog.defaultBudget !== 65
  )
    throw new Error('Unexpected draft pricing');
  if (
    !bundle.skills ||
    bundle.catalog.players.some((p) => !bundle.skills?.[p.id])
  )
    throw new Error('Missing player abilities');
  if (
    !bundle.leagueId ||
    bundle.template.pitchingEnvironment.mode !== 'opponentStaffV1' ||
    bundle.template.modelVersion !== 'full-league-162-v1' ||
    bundle.template.opponents.length !== 30 ||
    bundle.opponentLabels?.length !== 30 ||
    bundle.opponentLabels.some(
      (team, i) => team.id !== bundle.template.opponents[i].id,
    )
  )
    throw new Error('Incomplete MLB schedule');
  if (!original) {
    if (
      bundle.catalog.year !== year ||
      bundle.source?.year !== year ||
      bundle.catalog.players.some((p) => {
        const card = bundle.history?.[p.id];
        return (
          !card ||
          card.year !== year ||
          card.id !== p.id ||
          card.profileId !== p.profileId
        );
      })
    )
      throw new Error('Mismatched historical season');
  }
  // A late response from the previous mode must not evict the active season.
  if (active && !active()) throw new DOMException('Draft closed', 'AbortError');
  return registerPreview(original, bundle);
}

export function registerPreview(original: Catalog | undefined, bundle: Bundle) {
  const catalog = bundle.catalog;
  if (
    (original &&
      (bundle.catalogId !== original.id ||
        catalog.year !== original.year ||
        catalog.datasetId !== original.datasetId ||
        catalog.players.length !== original.players.length ||
        catalog.players.some(
          (p, i) =>
            p.id !== original.players[i].id ||
            p.profileId !== original.players[i].profileId,
        ))) ||
    (!original && !bundle.history) ||
    catalog.players.some((p) => !bundle.profiles[p.id] || !bundle.running[p.id])
  )
    throw new Error('Incompatible Simulation 2.5 data');
  editions.clear();
  editions.set(catalog.year, bundle);
  return catalog;
}

export function previewSkills(year: number, id: string, pos: Position) {
  const data = editions.get(year);
  if (!data) return null;
  const field = data.field[id][pos];
  const running = data.running[id];
  const skills = data.skills?.[id];
  const index = ['1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'].indexOf(pos);
  const range = skills?.range[index] ?? 0;
  const arm = skills?.catcher ?? 0;
  const advance = skills?.advance ?? 0;
  const holds =
    skills?.outfieldArm?.[index - 4]?.reduce((sum, n) => sum + n, 0) ?? 0;
  const turn =
    pos === '2B'
      ? skills?.doublePlay?.[0]
      : pos === 'SS'
        ? skills?.doublePlay?.[1]
        : undefined;
  const delta = turn?.reduce((sum, n) => sum + n, 0) ?? 0;
  const skillLabel = pos === 'SS' ? 'feed' : 'pivot';
  const turnLabel =
    delta === 0
      ? ''
      : ' · ' + (delta > 0 ? 'Plus ' : 'Below-average ') + skillLabel;
  const baseCoverage =
    pos === 'C'
      ? arm > 0
        ? 'Strong arm'
        : arm < 0
          ? 'Weaker arm'
          : 'Average arm'
      : range > 0
        ? 'Plus range'
        : range < 0
          ? 'Less range'
          : 'Average range';
  const coverage = baseCoverage + turnLabel;
  return {
    matchup: data.matchups?.[id],
    walkSplit: skills?.platoonWalk,
    advance:
      advance > 0
        ? 'Takes extra bases'
        : advance < 0
          ? 'Holds more often'
          : 'Average running',
    field:
      pos === 'DH'
        ? 'DH'
        : index >= 4
          ? coverage +
            (holds > 0
              ? ' · Holds runners'
              : holds < 0
                ? ' · Allows extra bases'
                : ' · Average arm')
          : field?.status !== 'observed'
            ? coverage
            : field.errorRatio < 1000000
              ? coverage + ' · Fewer errors'
              : field.errorRatio > 1000000
                ? coverage + ' · More errors'
                : coverage,
    running: running.observed
      ? ((100 * (running.sb + running.cs)) / 1000000).toFixed(1) + '%'
      : 'League avg',
  };
}

export function leagueOpponents(year: number) {
  const data = editions.get(year);
  if (!data?.leagueId || !data.opponentLabels)
    throw new Error('Missing MLB clubs');
  return { id: data.leagueId, opponents: data.opponentLabels };
}

export function previewSeason(
  year: number,
  draft: DraftState,
  order: readonly string[],
  seed: string,
) {
  const data = editions.get(year);
  if (!data || data.catalog.id !== draft.catalogId)
    throw new Error('Preview catalog mismatch');
  const template = data.template;
  const defense = template.config.defense!;
  const assignments = defense.assignments.map(({ position }) => {
    const pick = draft.history.find((p) => p.position === position)!;
    const record = data.field[pick.playerId][pick.position];
    if (
      !record ||
      record.playerId !== pick.playerId ||
      record.position !== pick.position ||
      record.battingProfileId !== data.profiles[pick.playerId].id
    )
      throw new Error('Invalid fielding assignment');
    return record;
  });
  const lineup = order.map((id) => ({
    id: 'draft:' + year + ':' + id,
    profileId: data.profiles[id].id,
    running: data.running[id],
    skills: data.skills?.[id],
  }));
  const used = new Set(
    [lineup, ...template.opponents.map((t) => t.lineup)]
      .flat()
      .map((b) => b.profileId),
  );
  return {
    ...template,
    seed,
    config: { ...template.config, defense: { ...defense, assignments } },
    userTeam: { ...template.userTeam, lineup },
    profiles: Object.values(data.profiles)
      .filter((p) => used.has(p.id))
      .sort((a, b) => (a.id < b.id ? -1 : 1)),
  };
}
