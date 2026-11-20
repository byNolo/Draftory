import url from '../../../../../data/publications/mlb-draft-2024-v2.json?url';
import url2025 from '../../../../../data/publications/mlb-draft-2025-v2.json?url';
import { hash } from '../season-input';
import {
  DEFAULTS,
  DraftEngine,
  DraftError,
  eligible,
  POSITIONS,
  type Catalog,
} from './engine';

export const CATALOG_ID =
  'draft-catalog:cbfacb05ccb10ad266e115074e56193a74e529355ce7ed2706b04aefef9e724c';
export const PLAYTEST_BUDGET = 65;
export async function parseCatalog(
  value: unknown,
  year = 2024,
): Promise<Catalog> {
  if (!value || typeof value !== 'object')
    throw new DraftError('Invalid offer catalog');
  const c = value as Catalog;
  const { id, ...body } = c;
  if (
    id !==
      (year === 2025
        ? 'draft-catalog:d98827374e6a640f05d037efda6c8b5614aacbbf526f3deb4f5d605ff3e75191'
        : CATALOG_ID) ||
    id !== 'draft-catalog:' + (await hash(body)) ||
    c.schemaVersion !== '2.0.0' ||
    c.year !== year ||
    c.pricingPolicy !== 'm8c2-elite-1-30-smoothed-v1' ||
    c.defaultBudget !== PLAYTEST_BUDGET ||
    c.eligibilityPolicy !== 'observed-10-universal-dh-v1'
  )
    throw new DraftError(
      'Offer catalog digest/version differs from this build',
    );
  const engine = new DraftEngine(c);
  for (const p of c.players)
    if (
      JSON.stringify(p.positions) !==
      JSON.stringify(POSITIONS.filter((pos) => eligible(p, pos, DEFAULTS)))
    )
      throw new DraftError('Catalog eligibility differs from observed games');
  return engine.catalog;
}
export async function loadCatalog(year = 2024): Promise<Catalog> {
  const response = await fetch(year === 2025 ? url2025 : url);
  if (!response.ok)
    throw new DraftError(`Offer catalog unavailable (${response.status})`);
  return parseCatalog(await response.json(), year);
}
