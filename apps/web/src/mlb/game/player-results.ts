import type { BattingLine, SeasonBatting } from '../../workers/protocol';
import { simulatedRates, rate, type HistoricalBatting } from './batting';

export function withOps<
  T extends Pick<HistoricalBatting, 'avg' | 'obp' | 'slg'>,
>(line: T) {
  return {
    ...line,
    ops: line.obp === null || line.slg === null ? null : line.obp + line.slg,
  };
}

export function seasonLine(stats: BattingLine) {
  const { avg, obp, slg, ops } = withOps(simulatedRates(stats));
  return {
    OPS: ops,
    AVG: avg,
    HR: stats.homeRuns,
    RBI: stats.runsBattedIn,
    H: stats.hits,
    R: stats.runs,
    SB: stats.stolenBases ?? 0,
    OBP: obp,
    SLG: slg,
    PA: stats.plateAppearances,
    AB: stats.atBats,
    '2B': stats.doubles,
    '3B': stats.triples,
    BB: stats.walks,
    SO: stats.strikeouts,
    HBP: stats.hitByPitch,
    CS: stats.caughtStealing ?? 0,
    'Picked off': stats.pickedOff ?? 0,
    SH: stats.sacrificeHits ?? 0,
    SF: stats.sacrificeFlies ?? 0,
  };
}
export type Line = ReturnType<typeof seasonLine>;
export type Stat = keyof Line;
export const rateStats = ['AVG', 'OBP', 'SLG', 'OPS'] as const;
export function formatted(line: Line, key: Stat) {
  return rateStats.some((k) => key === k) ? rate(line[key]) : String(line[key]);
}
export function visibleStats(
  totals: Line,
  version: SeasonBatting['schemaVersion'],
) {
  return (Object.keys(totals) as Stat[]).filter((key) => {
    if (key === 'Picked off') return version === '1.3.0';
    if (key === 'SB' || key === 'CS')
      return version === '1.2.0' || version === '1.3.0';
    if (key === 'SH' || key === 'SF') return version !== '1.0.0';
    return true;
  });
}

export interface SeasonRow {
  id: string;
  name: string;
  slot: number;
  position: string;
  price: number;
  line: Line;
  history?: HistoricalBatting;
}
const categories = [
  ['Team MVP', 'OPS'],
  ['Slugger', 'HR'],
  ['Hits leader', 'H'],
  ['Run producer', 'RBI'],
  ['Steals leader', 'SB'],
] as const;

export function teamAwards(rows: SeasonRow[], keys: Stat[]) {
  return categories.flatMap(([title, key]) => {
    if (!keys.includes(key)) return [];
    const best = Math.max(...rows.map((r) => r.line[key] ?? -Infinity));
    if (!Number.isFinite(best) || best <= 0) return [];
    return [{ title, key, winners: rows.filter((r) => r.line[key] === best) }];
  });
}
export function sortedRows(
  rows: SeasonRow[],
  key: Stat | null,
  descending: boolean,
) {
  if (!key) return rows;
  return [...rows].sort((a, b) => {
    const x = a.line[key],
      y = b.line[key];
    if (x === y) return a.slot - b.slot;
    if (x === null) return 1;
    if (y === null) return -1;
    return descending ? y - x : x - y;
  });
}
