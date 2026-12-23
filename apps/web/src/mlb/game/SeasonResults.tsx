import ShareSeason from './ShareSeason';
import { shareResult } from './share-result';
import { outcome, type Attempt } from './challenge';
import SeasonDashboard, { type OpponentLabel } from './SeasonDashboard';
import { rate, simulatedRates, type HistoricalBatting } from './batting';
import type { SeasonSuccess } from '../../workers/protocol';
import { DraftEngine, type DraftState } from '../draft/engine';
import type { BattingOrder } from '../draft/batting-order';

import PlayerResults from './PlayerResults';
import { seasonLine } from './player-results';
export default function SeasonResults({
  result,
  engine,
  draft,
  order,
  history,
  previous,
  daily,
  onRedraft,
}: {
  daily?: { title: string; practice: boolean; streak: number };
  previous?: Attempt;
  onRedraft: () => void;
  result: SeasonSuccess & {
    opponents?: OpponentLabel[];
    errorAvoidance?: boolean;
  };
  engine: DraftEngine;
  draft: DraftState;
  order: BattingOrder;
  history: Record<string, HistoricalBatting>;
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
  const rows = order.map((id, index) => {
    const pick = draft.history.find((p) => p.playerId === id)!;
    const player = engine.player(pick.playerId);
    const box = b.batters.find(
      (p) => p.batterId === `draft:${engine.catalog.year}:${player.id}`,
    )!;
    return {
      id,
      slot: index + 1,
      position: pick.position,
      price: pick.price,
      name: player.name,
      line: seasonLine(box.stats),
      history: history[id],
    };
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
        <ShareSeason
          key={s.seed}
          result={shareResult(
            engine.catalog.year,
            s,
            b,
            rows,
            daily,
            result.dashboard?.games,
          )}
        />
      </div>
      <PlayerResults
        key={s.seed}
        rows={rows}
        batting={b}
        year={engine.catalog.year}
      />
      {!daily && (
        <div className="rematch">
          <div>
            {previous ? (
              <>
                <strong>
                  Previous record {previous.wins}–{162 - previous.wins}
                </strong>
                <div>
                  Run differential {previous.differential} → {s.runDifferential}{' '}
                  ·{' '}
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
      )}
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
      </details>
    </section>
  );
}
