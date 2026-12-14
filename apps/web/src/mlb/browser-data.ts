import {
  DataError,
  object,
  parseDataset,
  parseProfile,
  type Player,
  type PlayerDataClient,
  type Transfer,
} from '../lib/api/player-data';
import { SessionCache } from '../lib/api/session-cache';
import { hash } from './season-input';
import { loadPublishedCatalog } from './draft/catalog';
import { historicalBatting } from './game/batting';

// Vite emits content-addressed static assets; only visible/selected players load.
const assets = import.meta.glob<Record<string, string>>(
  '../generated/players-*.ts',
  { import: 'default' },
);
export type SeasonData = Pick<
  PlayerDataClient,
  'dataset' | 'player' | 'profiles'
>;

export class BrowserPlayerData implements SeasonData {
  private cache = new SessionCache();
  readonly transfers: Transfer[] = [];
  constructor(private readonly year = 2024) {}

  private async read(path: string): Promise<unknown> {
    const index = await assets[`../generated/players-${this.year}.ts`]?.();
    const url = index?.[path];
    if (!url)
      throw new DataError(
        'missingPublication',
        'Player data is missing from this build. Rebuild the browser publication.',
      );
    const started = performance.now();
    let response: Response;
    try {
      response = await fetch(url);
    } catch {
      throw new DataError(
        'unavailable',
        'Historical player data could not be loaded. Check your connection, then retry.',
      );
    }
    if (!response.ok)
      throw new DataError(
        'unavailable',
        'Historical player data could not be loaded. Please retry.',
      );
    const bytes = await response.arrayBuffer();
    this.transfers.push({
      path: url,
      method: 'GET',
      bytes: bytes.byteLength,
      ms: performance.now() - started,
    });
    try {
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new DataError(
        'invalidPublication',
        'Historical player data could not be read. Reload the latest app and retry.',
      );
    }
  }

  private publication(id: string) {
    return this.cache.get(`manifest:${id}`, async () => {
      // Resolve the catalog first; never silently substitute another dataset.
      const catalog = await loadPublishedCatalog(this.year);
      if (catalog.datasetId !== id)
        throw new DataError('datasetMismatch', 'Unknown historical season.');
      const root = `./browser-${catalog.year}`;
      const manifest = object(await this.read(`${root}/manifest.json`));
      const dataset = parseDataset(manifest.dataset);
      const players = object(manifest.players);
      if (
        manifest.schemaVersion !== '1.0.0' ||
        manifest.catalogId !== catalog.id ||
        manifest.sourceSqlSha256 !== catalog.sourceSqlSha256 ||
        dataset.id !== id ||
        dataset.sourceId !== catalog.sourceId ||
        dataset.profileCount !== catalog.players.length ||
        Object.keys(players).length !== catalog.players.length
      )
        throw new DataError(
          'datasetMismatch',
          'Historical publication differs from the draft catalog.',
        );
      return { root, dataset, players, catalog };
    });
  }

  async dataset(id: string) {
    return (await this.publication(id)).dataset;
  }

  private entry(dataset: string, id: string) {
    return this.cache.get(`player:${dataset}:${id}`, async () => {
      const publication = await this.publication(dataset);
      const expected = publication.catalog.players.find((p) => p.id === id);
      const digest = publication.players[id];
      if (
        !expected ||
        typeof digest !== 'string' ||
        !/^[a-f0-9]{64}$/.test(digest)
      )
        throw new DataError(
          'playerNotFound',
          'Player is not part of this historical season.',
        );
      const body = object(
        await this.read(`${publication.root}/${digest}.json`),
      );
      if (body.schemaVersion !== '1.0.0' || (await hash(body)) !== digest)
        throw new DataError(
          'invalidPublication',
          'Historical player data failed its integrity check.',
        );
      const profile = parseProfile(body.profile);
      const player = object(body.player) as unknown as Player;
      if (
        profile.id !== expected.profileId ||
        profile.provenance.playerId !== id ||
        profile.provenance.sourceId !== publication.catalog.sourceId
      )
        throw new DataError(
          'profileMismatch',
          'Historical profile belongs to another player.',
        );
      historicalBatting(player, expected, publication.catalog.year);
      return { player, profile };
    });
  }

  async player(dataset: string, id: string) {
    return (await this.entry(dataset, id)).player;
  }

  async profiles(dataset: string, ids: string[]) {
    const publication = await this.publication(dataset);
    return Promise.all(
      [...new Set(ids)].map(async (id) => {
        const player = publication.catalog.players.find(
          (p) => p.profileId === id,
        );
        if (!player)
          throw new DataError(
            'profileNotFound',
            'Selected profile is unavailable.',
          );
        return (await this.entry(dataset, player.id)).profile;
      }),
    );
  }
}
