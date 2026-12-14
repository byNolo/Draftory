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
interface Bundle {
  catalog: Catalog;
  catalogId: string;
  profiles: Record<string, SeasonInput['profiles'][number]>;
  field: Record<string, Partial<Record<Position, Fielding>>>;
  running: Record<string, Running>;
  template: SeasonInput;
}

// One isolated preview build per set of measured catalogs.
const editions = new Map<number, Bundle>();
export async function previewCatalog(original: Catalog) {
  const year = original.year;
  const response = await fetch('/sim2-' + year + '.json');
  if (!response.ok) throw new Error('Simulation 2.0 data unavailable');
  const bundle: Bundle = await response.json();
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
    throw new Error('Incompatible Simulation 2.0 data');
  editions.set(year, bundle);
  return catalog;
}

export function previewSkills(year: number, id: string, pos: Position) {
  const data = editions.get(year);
  if (!data) return null;
  const field = data.field[id][pos];
  const running = data.running[id];
  return {
    field:
      pos === 'DH'
        ? 'DH'
        : field?.status !== 'observed'
          ? 'Neutral'
          : field.errorRatio < 1000000
            ? 'Fewer errors'
            : field.errorRatio > 1000000
              ? 'More errors'
              : 'Neutral',
    running: running.observed
      ? ((100 * (running.sb + running.cs)) / 1000000).toFixed(1) + '%'
      : 'League avg',
  };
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
    userTeam: { id: template.userTeam.id, lineup },
    profiles: Object.values(data.profiles)
      .filter((p) => used.has(p.id))
      .sort((a, b) => (a.id < b.id ? -1 : 1)),
  };
}
