import { historicalMetrics, previewSkills } from '../simulation2';
import { useState } from 'react';
import {
  DraftEngine,
  openPositions,
  type Position,
  REROLL_LIMIT,
  type DraftState,
} from '../draft/engine';
import { rate, type HistoricalBatting } from './batting';
type RosterProps = { engine: DraftEngine; draft: DraftState };
export function OfferCards({
  engine,
  draft,
  stats,
  busy,
  onPick,
  onReroll,
}: RosterProps & {
  stats: Record<string, HistoricalBatting>;
  busy: boolean;
  onPick: (id: string, position: Position) => void;
  onReroll: () => void;
}) {
  const [choices, setChoices] = useState<Record<string, Position>>({});
  const target = openPositions(draft)[0];
  const remaining = REROLL_LIMIT - (draft.rerollRounds?.length ?? 0);
  const available = engine.canReroll(draft);
  return (
    <>
      <div className="offers">
        {draft.offers.map((id) => {
          const p = engine.player(id),
            s = stats[id];
          const slots = engine.destinations(draft, id);
          const slot = slots.includes(choices[id]) ? choices[id] : target;
          const advanced = historicalMetrics(engine.catalog.year, id);
          const skills =
            import.meta.env.MODE === 'simulation2'
              ? previewSkills(engine.catalog.year, id, slot)
              : null;
          const occupant = draft.history.find((p) => p.position === slot);
          return (
            <article className="offer" key={id}>
              <div className="card-top">
                <span className="position-tag">{p.positions.join(' · ')}</span>
                <div className="price">
                  <strong>{p.price}</strong>
                  <span>credits</span>
                </div>
              </div>
              <h2>{p.name}</h2>
              <p className="positions">
                {s?.teams.join(' / ')}
                {skills?.matchup &&
                  (skills.matchup.bats === 'S'
                    ? ' · Switch'
                    : ' · Bats\u00a0' + skills.matchup.bats)}
                <span className="phone-eligibility">
                  {p.positions.join(' · ')}
                </span>
              </p>
              <div className="offer-statistics">
                {s ? (
                  <>
                    <dl className="slash">
                      <div>
                        <dt>AVG</dt>
                        <dd>{rate(s.avg)}</dd>
                      </div>
                      <div>
                        <dt>OBP</dt>
                        <dd>{rate(s.obp)}</dd>
                      </div>
                      <div>
                        <dt>SLG</dt>
                        <dd>{rate(s.slg)}</dd>
                      </div>
                      {advanced && (
                        <div className="ops-index">
                          <dt>OPS+</dt>
                          <dd>{advanced.opsPlus ?? '—'}</dd>
                        </div>
                      )}
                    </dl>
                    <p className="count-stats">
                      <b>{s.hr ?? '—'}</b> HR <span>·</span>{' '}
                      <b>{s.pa ?? '—'}</b> {advanced ? 'PA' : 'historical PA'}
                      {advanced?.war && (
                        <>
                          <span> · </span>
                          <b>{advanced.war.value.toFixed(1)}</b>{' '}
                          <abbr title="Draftory WAR estimate">WAR est.</abbr>
                        </>
                      )}
                    </p>
                    {skills && (
                      <span className="sim2-scout">
                        {skills.field}
                        <br />
                        {skills.advance} · Steal attempts {skills.running}
                      </span>
                    )}
                    <details>
                      <summary>Stat guide</summary>
                      {skills?.matchup && (
                        <p>
                          {skills.matchup.left} plate appearances against
                          lefties, {skills.matchup.right} against righties.{' '}
                          {skills.walkSplit
                            ? 'Slightly more likely to walk against teams with more ' +
                              (skills.walkSplit > 0 ? 'lefties' : 'righties') +
                              ' than average.'
                            : 'No walk adjustment for pitching side.'}
                        </p>
                      )}
                      <p>
                        AVG · Batting average
                        <br />
                        OBP · On-base percentage
                        <br />
                        SLG · Bases per at-bat
                        <br />
                        PA · Plate appearances
                        {advanced && (
                          <>
                            <br />
                            OPS+ · Draftory’s estimate adjusts hitting for
                            league and park. 100 is average and 120 is 20% above
                            average.
                          </>
                        )}
                        {advanced?.war && (
                          <>
                            <br />
                            WAR · Draftory estimates wins above replacement from
                            hitting, steals, fielding, position and playing
                            time. Pitching is excluded.
                          </>
                        )}
                        {skills && (
                          <>
                            <br />
                            Range measures how often a fielder turns balls into
                            outs at this position.
                            {(slot === '2B' || slot === 'SS') &&
                              'On double plays, the shortstop feeds second and the second baseman pivots to throw to first. '}
                            Outfield arms affect whether a lone runner takes an
                            extra base. Running reflects extra bases on hits.
                            Limited samples use average rates. Steal attempts
                            include caught stealing with first base alone
                            occupied.
                          </>
                        )}
                      </p>
                      <p>
                        All team stints combined. Every hitter plays the full
                        season.
                      </p>
                    </details>
                  </>
                ) : (
                  <p className="card-loading">Loading historical statistics…</p>
                )}
              </div>
              <p className="balance">
                {slots.length
                  ? draft.remainingBudget -
                    p.price +
                    ' left · ' +
                    (8 - draft.history.length) +
                    ' open'
                  : 'Save credits for remaining picks'}
              </p>
              {occupant && (
                <small className="swap-hint">
                  {engine.player(occupant.playerId).name} → {target}
                </small>
              )}
              <div className="pick-actions">
                <select
                  aria-label={`Position for ${p.name}`}
                  value={slot}
                  disabled={busy || slots.length <= 1}
                  onChange={(e) =>
                    setChoices({ ...choices, [id]: e.target.value as Position })
                  }
                >
                  {!slots.length && <option value={target}>{target}</option>}
                  {slots.map((pos) => (
                    <option key={pos} value={pos}>
                      {pos}
                    </option>
                  ))}
                </select>
                <button
                  className="pick-button"
                  aria-label={`Draft ${p.name}`}
                  disabled={busy || !s || !slots.length}
                  onClick={() => onPick(id, slot)}
                >
                  <span>{slots.length ? 'Draft' : 'Over budget'}</span>
                  <span className="sr-only"> {p.name}</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {!engine.daily && (
        <div
          className={`offer-actions ${available ? 'reroll-active' : ''}`}
          role="group"
          aria-label="Reroll current offers"
        >
          <div className="reroll-description" id="reroll-help">
            <strong>
              {remaining === 0
                ? 'All three rerolls used'
                : 'Want different players?'}
            </strong>
            <p>
              {remaining === 0
                ? 'Choose from these offers to keep building your lineup.'
                : !available
                  ? 'Too few affordable alternatives to replace every player. Your rerolls are saved.'
                  : `Replace all ${draft.offers.length} offers. Keep your picks and credits.`}
            </p>
          </div>
          <button
            className="reroll-button"
            disabled={busy || !available}
            onClick={onReroll}
            aria-describedby="reroll-help"
            aria-label={`Reroll players (${remaining} left)`}
          >
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <path
                d="M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 13 3M18 18a8 8 0 0 1-13-3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Reroll players</span>
            <span className="reroll-count">{remaining} left</span>
          </button>
        </div>
      )}
    </>
  );
}
