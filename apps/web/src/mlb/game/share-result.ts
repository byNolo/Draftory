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
  daily?: { title: string; practice: boolean; streak: number },
  games?: readonly { score: readonly number[] }[],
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
  const url =
    typeof location === 'undefined' ? '/' : location.origin + location.pathname;
  const spent = lineup.reduce((sum, r) => sum + r.price, 0);
  const blocks =
    games?.length === 162
      ? Array.from({ length: 9 }, (_, i) => {
          const wins = games
            .slice(i * 18, i * 18 + 18)
            .filter((g) => g.score[0] > g.score[1]).length;
          return wins > 9 ? '🟩' : wins === 9 ? '🟨' : '🟥';
        }).join('')
      : '';
  const text = daily
    ? [
        '**Draftory ' + daily.title + ' · ' + year + ' MLB · ' + record + '**',
        label +
          ' · ' +
          spent +
          '/65 credits' +
          (daily.practice ? '' : ' · ' + daily.streak + '-day streak'),
        blocks,
        'Can you beat my team? ' + url + '#daily',
      ].join('\n')
    : [
        '**Draftory · ' + year + ' MLB · ' + record + '**',
        label + ' · ' + diff + ' run differential',
        '',
        ...highlights.map(
          (a) =>
            '**' + a.title + '** · ' + a.names.join(' / ') + ' · ' + a.value,
        ),
        '',
        '**Batting order**',
        ...lineup.map(
          (r) =>
            r.slot +
            '. ' +
            r.position +
            ' · ' +
            r.name +
            ' · ' +
            r.price +
            ' cr',
        ),
        '',
        'Play Draftory: ' + url,
      ].join('\n');
  return {
    year,
    daily,
    record,
    diff,
    label,
    lineup,
    highlights,
    text,
    scored: summary.runsScored,
    allowed: summary.runsAllowed,
    spent,
    filename:
      'draftory-' +
      (daily ? daily.title.replaceAll(' ', '-') + '-' : '') +
      year +
      '-' +
      summary.wins +
      '-' +
      summary.losses +
      '.png',
  };
}
export type ShareResult = ReturnType<typeof shareResult>;
