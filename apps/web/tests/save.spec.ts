import { outcome } from '../src/mlb/game/challenge';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { DraftEngine, type Catalog } from '../src/mlb/draft/engine';
import {
  defaultBattingOrder,
  moveBatter,
} from '../src/mlb/draft/batting-order';
import {
  parseSave,
  restoreSave,
  saveGame,
  undoPick,
} from '../src/mlb/game/save';

const engine = new DraftEngine(
  JSON.parse(
    readFileSync('data/publications/mlb-draft-2024-v2.json', 'utf8'),
  ) as Catalog,
);

test('save restoration replays picks and rerolls, preserves order and rejects tampering', () => {
  let draft = engine.start('20261027');
  draft = engine.reroll(draft);
  draft = engine.select(draft, draft.offers[0]);
  const partial = parseSave(
    JSON.stringify(saveGame(engine, draft, [], '18446744073709551615', false)),
  );
  expect(restoreSave(engine, partial).draft).toEqual(draft);
  while (draft.status !== 'complete')
    draft = engine.select(draft, draft.offers[0]);
  const base = defaultBattingOrder(draft);
  const order = moveBatter(base, base[0], 8);
  const saved = saveGame(engine, draft, order, '18446744073709551615', false);
  expect(restoreSave(engine, parseSave(JSON.stringify(saved)))).toEqual({
    draft,
    order,
  });
  expect(() =>
    restoreSave(engine, { ...saved, catalogId: 'changed' }),
  ).toThrow();
  expect(() =>
    restoreSave(engine, { ...saved, battingOrder: order.slice(1) }),
  ).toThrow();
  expect(() => restoreSave(engine, { ...saved, rerollRounds: [99] })).toThrow();
  for (const value of [
    null,
    {},
    { ...saved, schemaVersion: '99' },
    { ...saved, seasonSeed: '18446744073709551616' },
    { ...saved, picks: [saved.picks[0], saved.picks[0]] },
  ])
    expect(() => parseSave(JSON.stringify(value))).toThrow();
});

test('undo preserves earlier picks and restores the offers and budget of the replaced round', () => {
  let draft = engine.start('42');
  const empty = draft;
  expect(undoPick(engine, empty)).toEqual(empty);
  draft = engine.select(draft, draft.offers[0]);
  draft = engine.reroll(draft);
  const before = draft;
  draft = engine.select(draft, draft.offers[0]);
  expect(undoPick(engine, draft)).toEqual(before);
  while (draft.status !== 'complete')
    draft = engine.select(draft, draft.offers[0]);
  const undone = undoPick(engine, draft);
  expect(undone.history).toEqual(draft.history.slice(0, -1));
  expect(undone.remainingBudget).toBe(
    draft.remainingBudget + draft.history[8].price,
  );
  expect(undone.offers).toEqual(draft.history[8].offers);
});

test('a winning season starts at 82 and elite starts at 90', () => {
  expect([81, 82, 89, 90].map(outcome)).toEqual([
    'Season complete',
    'Winning season',
    'Winning season',
    '90-win challenge complete',
  ]);
});
