import { outcome, type Attempt } from './challenge';
import SeasonDashboard, { type OpponentLabel } from './SeasonDashboard';
import { rate, simulatedRates } from './batting';
import type { SeasonSuccess, BattingLine } from '../../workers/protocol';
import { DraftEngine, type DraftState } from '../draft/engine';
import type { BattingOrder } from '../draft/batting-order';

function Cells({
  stats,
  sacrifices,
  running,
  pickoffs,
}: {
  stats: BattingLine;
  sacrifices: boolean;
  running: boolean;
  pickoffs: boolean;
}) {
  const r = simulatedRates(stats);
  return (
    <>
      <td>{stats.plateAppearances}</td>
      <td>{stats.atBats}</td>
      <td>{stats.hits}</td>
      <td>{stats.doubles}</td>
      <td>{stats.triples}</td>
      <td>{stats.homeRuns}</td>
      <td>{stats.walks}</td>
      <td>{stats.strikeouts}</td>
      <td>{stats.runsBattedIn}</td>
      <td>{stats.runs}</td>
      {running && (
        <>
          <td>{stats.stolenBases ?? 0}</td>
          <td>{stats.caughtStealing ?? 0}</td>
        </>
      )}
      {pickoffs && <td>{stats.pickedOff ?? 0}</td>}
      {sacrifices && (
        <>
          <td>{stats.sacrificeHits ?? 0}</td>
          <td>{stats.sacrificeFlies ?? 0}</td>
        </>
      )}
      <td>{rate(r.avg)}</td>
      <td>{rate(r.obp)}</td>
      <td>{rate(r.slg)}</td>
      <td>{rate(r.obp === null || r.slg === null ? null : r.obp + r.slg)}</td>
    </>
  );
}
export default function SeasonResults({
  result,
  engine,
  draft,
  order,
  previous,
  onRedraft,
}: {
  previous?: Attempt;
  onRedraft: () => void;
  result: SeasonSuccess & {
    opponents?: OpponentLabel[];
    errorAvoidance?: boolean;
  };
  engine: DraftEngine;
  draft: DraftState;
  order: BattingOrder;
}) {
  const { summary: s, batting: b } = result;
  const best = result.dashboard?.games.reduce((a, g) =>
    g.score[0] - g.score[1] > a.score[0] - a.score[1] ? g : a,
  );
  const clincher = result.dashboard?.games.find((game) => game.wins === 90);
  const clinchOpponent = result.opponents?.find(
    (team) => team.id === clincher?.opponentId,
  );
  if (!b || !['1.0.0', '1.1.0', '1.2.0', '1.3.0'].includes(b.schemaVersion))
    throw new Error('Missing batting projection.');
  const rows = order.map((id) => {
    const pick = draft.history.find((p) => p.playerId === id)!;
    const player = engine.player(pick.playerId);
    const box = b.batters.find(
      (p) => p.batterId === `draft:${engine.catalog.year}:${player.id}`,
    )!;
    return { position: pick.position, pick, player, stats: box.stats };
  });
  return (
    <section aria-label="Simulated season results" className="results">
      <nav className="dashboard-nav" aria-label="Season dashboard">
        <a href="#season-overview">Overview</a>
        <a href="#season-batting">Player statistics</a>
        <a href="#opponent-summary">By opponent</a>
        <a href="#season-schedule">Game results</a>
        <a href="#next-season">Play again</a>
      </nav>
      <div className="scoreboard" id="season-overview">
        <p className="eyebrow">{outcome(s.wins)}</p>
        <h2 tabIndex={-1} data-screen-title>
          {s.wins}
          <span>–</span>
          {s.losses}
        </h2>
        <p>
          {clincher
            ? `Win 90 came in game ${clincher.gameNumber}${clinchOpponent ? ' against ' + clinchOpponent.name : ''}.`
            : s.wins >= 82
              ? `${90 - s.wins} more to reach 90.`
              : `${82 - s.wins} ${s.wins === 81 ? 'win' : 'wins'} short of a winning season.`}{' '}
          <span className="sr-only">
            simulated {engine.catalog.year} environment
          </span>
        </p>
        {!clincher && best?.won && (
          <p className="highlight">
            Biggest win · {best.score[0]}–{best.score[1]} vs.{' '}
            {
              result.opponents?.find((t) => t.id === best.opponentId)
                ?.abbreviation
            }{' '}
            in game {best.gameNumber}
          </p>
        )}
        <div className="score-metrics">
          <div>
            <strong>{s.runsScored}</strong>
            <span>Runs scored</span>
          </div>
          <div>
            <strong>{s.runsAllowed}</strong>
            <span>Runs allowed</span>
          </div>
          <div>
            <strong>
              {s.runDifferential > 0 ? '+' : ''}
              {s.runDifferential}
            </strong>
            <span>Run differential</span>
          </div>
        </div>
        <p className="team-rate-summary">
          Team batting: AVG {rate(simulatedRates(b.totals).avg)} · OBP{' '}
          {rate(simulatedRates(b.totals).obp)} · SLG{' '}
          {rate(simulatedRates(b.totals).slg)}
        </p>
      </div>
      <section aria-label="Team awards" className="awards">
        <h3>Team awards</h3>
        <div>
          {(
            [
              ['Team MVP', 'ops', 'OPS'],
              ['Slugger', 'homeRuns', 'HR'],
              ['Hits leader', 'hits', 'H'],
              ['Run producer', 'runsBattedIn', 'RBI'],
              ...(['1.2.0', '1.3.0'].includes(b.schemaVersion)
                ? [['Steals leader', 'stolenBases', 'SB'] as const]
                : []),
            ] as const
          ).map(([title, field, unit]) => {
            const values = rows.map(({ stats }) => {
              if (field !== 'ops') return stats[field] ?? 0;
              const { obp, slg } = simulatedRates(stats);
              return obp === null || slg === null ? -Infinity : obp + slg;
            });
            const best = Math.max(...values);
            if (
              !Number.isFinite(best) ||
              (field === 'stolenBases' && best === 0)
            )
              return null;
            return (
              <article key={field}>
                <div>
                  <svg aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M6 3h12v6a6 6 0 0 1-12 0zM6 5H2q0 7 5 7m11-7h4q0 7-5 7M12 15v5m-5 1h10" />
                  </svg>
                  {title}
                </div>
                <strong>
                  {rows
                    .filter((_, i) => values[i] === best)
                    .map((r) => r.player.name)
                    .join(' · ')}
                </strong>
                <span>
                  {field === 'ops' ? rate(best) : best} {unit}
                  {field === 'ops' ? ' · Team high' : ''}
                </span>
              </article>
            );
          })}
        </div>
      </section>
      <div className="rematch">
        <div>
          {previous ? (
            <>
              <strong>
                Previous record {previous.wins}–{162 - previous.wins}
              </strong>
              <div>
                Run differential {previous.differential} → {s.runDifferential} ·{' '}
                {
                  draft.history.filter(
                    (p, i) => p.playerId !== previous.picks[i],
                  ).length
                }{' '}
                of 9 picks changed
              </div>
            </>
          ) : (
            <>
              <strong>Think you can beat {s.wins} wins?</strong>
              <div>Try different picks on the same challenge.</div>
            </>
          )}
        </div>
        <button className="primary" onClick={onRedraft}>
          Redraft this challenge
        </button>
      </div>
      <p className="model-label">
        {result.dashboard?.defenseModelId
          ? ['1.2.0', '1.3.0'].includes(b.schemaVersion)
            ? b.schemaVersion === '1.3.0'
              ? 'Position-specific fielding · Baserunning'
              : 'Infield error avoidance · Steals of second'
            : 'Experimental error avoidance on'
          : 'Your defense: neutral'}{' '}
        ·{' '}
        {b.schemaVersion === '1.3.0'
          ? 'Opponent team defense'
          : 'Opponent defense: neutral'}{' '}
        ·{' '}
        {b.schemaVersion === '1.3.0'
          ? 'Opponent pitching by team'
          : 'Standardized pitching'}
      </p>
      <h3 id="season-batting">Season batting</h3>

      <div
        className="batting-scroll"
        role="region"
        aria-label="Season batting table, scroll for all statistics"
        tabIndex={0}
      >
        <table>
          <caption className="sr-only">
            Simulated player and team batting totals
          </caption>
          <thead>
            <tr>
              <th scope="col">Player</th>
              {[
                'PA',
                'AB',
                'H',
                '2B',
                '3B',
                'HR',
                'BB',
                'SO',
                'RBI',
                'R',
                ...(['1.2.0', '1.3.0'].includes(b.schemaVersion)
                  ? ['SB', 'CS']
                  : []),
                ...(b.schemaVersion === '1.3.0' ? ['Picked off'] : []),
                ...(b.schemaVersion !== '1.0.0' ? ['SH', 'SF'] : []),
                'AVG',
                'OBP',
                'SLG',
                'OPS',
              ].map((k) => (
                <th scope="col" key={k}>
                  {k}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ player, position, pick, stats }, index) => (
              <tr key={player.id}>
                <th scope="row">
                  {index + 1}. {player.name}
                  <small>
                    {position} · {pick.price} credits
                  </small>
                </th>
                <Cells
                  stats={stats}
                  pickoffs={b.schemaVersion === '1.3.0'}
                  running={['1.2.0', '1.3.0'].includes(b.schemaVersion)}
                  sacrifices={b.schemaVersion !== '1.0.0'}
                />
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Team totals</th>
              <Cells
                stats={b.totals}
                pickoffs={b.schemaVersion === '1.3.0'}
                running={['1.2.0', '1.3.0'].includes(b.schemaVersion)}
                sacrifices={b.schemaVersion !== '1.0.0'}
              />
            </tr>
          </tfoot>
        </table>
      </div>
      {result.dashboard && (
        <SeasonDashboard
          key={s.seed}
          year={engine.catalog.year}
          dashboard={result.dashboard}
          opponents={result.opponents ?? []}
        />
      )}
      <details className="rules">
        <summary>How to read these results</summary>
        <p>
          AVG is batting average, OBP measures how often a hitter reaches base
          and SLG measures total bases per at-bat. OPS adds OBP and SLG.
        </p>
        <p>
          Fixed lineups play a synthetic schedule. An opponent may share a
          hitter with you. This model tends to produce extra hits and double
          plays and less scoring variation than real baseball.
        </p>
      </details>
    </section>
  );
}
