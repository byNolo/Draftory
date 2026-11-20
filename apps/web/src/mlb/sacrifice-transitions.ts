import { DataError, object, parseProfile } from '../lib/api/player-data';
import { hash } from './season-input';

// Explicit diagnostic input only. Full-PA weights must be prepared offline from
// verified historical counts; old published weights cannot be relabeled here.
export async function validateSacrificeSeason(supplied: unknown) {
  const input = object(supplied);
  const config = object(input.config);
  const model = object(config.contextualModel);
  const context = object(input.pitchingEnvironment);
  const { id, ...body } = model;
  if (
    input.schemaVersion !== '1.3.0' ||
    input.gameSchemaVersion !== '1.5.0' ||
    input.rulesVersion !== 'sacrifice-nine-inning-v1' ||
    config.advancementPolicy !== 'retrosheet-sacrifice-v1' ||
    'defense' in config ||
    model.modelVersion !== 'retrosheet-sacrifice-transitions-v1' ||
    id !== 'sacrifice-transitions:' + (await hash(body)) ||
    !Array.isArray(input.profiles) ||
    !input.profiles.length
  )
    throw new DataError(
      'incompatibleInput',
      'Sacrifice mode requires a verified joint model and full-PA preparation; defense is incompatible.',
    );
  for (const value of input.profiles) {
    const profile = parseProfile(value);
    const { id: profileId, ...profileBody } = profile;
    if (
      profile.modelVersion !== 'lahman-sacrifice-contact-adapter-v1' ||
      profile.provenance.transformationVersion !== profile.modelVersion ||
      profile.provenance.contextId !== context.contextId ||
      profileId !== 'prepared:' + (await hash(profileBody))
    )
      throw new DataError(
        'incompatibleInput',
        'Sacrifice profiles must use the verified full-PA policy and context.',
      );
  }
  // Rust remains authoritative for geometry, identities, probability mass and versions.
  return input;
}
