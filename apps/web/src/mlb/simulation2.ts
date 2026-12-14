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
  advance: number;
  range: number[];
  catcher: number;
}
interface Bundle {
  leagueId?: string;
  opponentLabels?: { id: string; name: string; abbreviation: string }[];
  skills?: Record<string, Skills>;
  catalog: Catalog;
  catalogId: string;
  profiles: Record<string, SeasonInput['profiles'][number]>;
  field: Record<string, Partial<Record<Position, Fielding>>>;
  running: Record<string, Running>;
  template: SeasonInput;
}

declare const __MLB_BUNDLES__: Record<number, string>;
const editions = new Map<number, Bundle>();
export async function previewCatalog(original: Catalog) {
  const year = original.year;
  const response = await fetch(__MLB_BUNDLES__[year]);
  if (!response.ok) throw new Error('Simulation 2.1 data unavailable');
  const bundle: Bundle = await response.json();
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
    bundle.template.modelVersion !== 'full-league-162-v1' ||
    bundle.template.opponents.length !== 30 ||
    bundle.opponentLabels?.length !== 30 ||
    bundle.opponentLabels.some(
      (team, i) => team.id !== bundle.template.opponents[i].id,
    )
  )
    throw new Error('Incomplete MLB schedule');
  return registerPreview(original, bundle);
}

export function registerPreview(original: Catalog, bundle: Bundle) {
  const year = original.year;
  const catalog = bundle.catalog;
  if (
    bundle.catalogId !== original.id ||
    catalog.year !== year ||
    catalog.datasetId !== original.datasetId ||
    catalog.players.length !== original.players.length ||
    catalog.players.some(
      (p, i) =>
        p.id !== original.players[i].id ||
        p.profileId !== original.players[i].profileId ||
        !bundle.profiles[p.id] ||
        !bundle.running[p.id],
    )
  )
    throw new Error('Incompatible Simulation 2.1 data');
  editions.set(year, bundle);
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
  const coverage =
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
  return {
    advance:
      advance > 0
        ? 'Takes extra bases'
        : advance < 0
          ? 'Holds more often'
          : 'Average running',
    field:
      pos === 'DH'
        ? 'DH'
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
