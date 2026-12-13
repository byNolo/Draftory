import url2016 from '../generated/opponents-2016-v1.json?url';
import url2024 from '../../../../data/publications/opponents-2024-v1.json?url';
import url2025 from '../../../../data/publications/opponents-2025-v1.json?url';
import { parseOpponents, type OpponentPublication } from './opponents';

const pending = new Map<number, Promise<OpponentPublication>>();
export function loadOpponents(year = 2024) {
  const cached = pending.get(year);
  if (cached) return cached;
  const request = fetch(
    year === 2016 ? url2016 : year === 2025 ? url2025 : url2024,
  )
    .then(async (response) => {
      if (!response.ok)
        throw new Error('Opponent data unavailable. Retry the season.');
      const publication = await parseOpponents(await response.json());
      if (publication.year !== year)
        throw new Error('Opponent season mismatch.');
      return publication;
    })
    .catch((error: unknown) => {
      pending.delete(year);
      throw error;
    });
  pending.set(year, request);
  return request;
}
