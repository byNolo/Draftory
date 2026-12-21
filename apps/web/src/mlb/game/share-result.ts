import type { SeasonSummary, SeasonBatting } from '../../workers/protocol';
import {
  formatted,
  teamAwards,
  visibleStats,
  seasonLine,
  type SeasonRow,
} from './player-results';
import { outcome } from './challenge';

// A public snapshot only. Never serialize the draft, seeds, dashboard or URL parameters.
export function shareResult(
  year: number,
  summary: SeasonSummary,
  batting: SeasonBatting,
  rows: SeasonRow[],
) {
  const keys = visibleStats(seasonLine(batting.totals), batting.schemaVersion);
  const awards = teamAwards(rows, keys);
  const lineup = rows.map((row) => ({
    slot: row.slot,
    position: row.position,
    name: row.name,
    price: row.price,
    stats: (['OPS', 'H', 'HR', 'RBI', 'SB'] as const)
      .filter((key) => keys.includes(key))
      .map((key) => ({
        key,
        value: formatted(row.line, key),
        leader: awards.some((a) => a.key === key && a.winners.includes(row)),
      })),
  }));
  const record = summary.wins + '–' + summary.losses;
  const diff =
    (summary.runDifferential > 0 ? '+' : '') + summary.runDifferential;
  const label = outcome(summary.wins);
  const highlights = awards.map((a) => ({
    title: a.title,
    names: a.winners.map((r) => r.name),
    value: formatted(a.winners[0].line, a.key) + ' ' + a.key,
  }));
  const text = [
    '**Draftory · ' + year + ' MLB · ' + record + '**',
    label + ' · ' + diff + ' run differential',
    '',
    ...highlights.map(
      (a) => '**' + a.title + '** · ' + a.names.join(' / ') + ' · ' + a.value,
    ),
    '',
    '**Batting order**',
    ...lineup.map(
      (r) =>
        r.slot + '. ' + r.position + ' · ' + r.name + ' · ' + r.price + ' cr',
    ),
    '',
    'Play Draftory: https://draftory-mlb.draftory.workers.dev/',
  ].join('\n');
  return {
    year,
    record,
    diff,
    label,
    lineup,
    highlights,
    text,
    scored: summary.runsScored,
    allowed: summary.runsAllowed,
    spent: lineup.reduce((sum, r) => sum + r.price, 0),
    filename:
      'draftory-' + year + '-' + summary.wins + '-' + summary.losses + '.png',
  };
}
export type ShareResult = ReturnType<typeof shareResult>;
