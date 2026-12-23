import SimulationStatus from './SimulationStatus';
import Feedback from './Feedback';
import { milestones } from './metrics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BrowserPlayerData } from '../browser-data';
import { SeasonClient } from '../../workers/season-client';
import type { SeasonSuccess } from '../../workers/protocol';
import { PilotLoader } from '../pilot-loader';
import { loadCatalog, PLAYTEST_BUDGET } from '../draft/catalog';
import {
  DraftEngine,
  REROLL_LIMIT,
  openPositions,
  type Position,
  type DraftState,
} from '../draft/engine';
import { draftedSeason } from '../draft/season';
import {
  defaultBattingOrder,
  validateBattingOrder,
  type BattingOrder,
} from '../draft/batting-order';
import BattingOrderEditor from './BattingOrderEditor';
import { historicalBatting, type HistoricalBatting } from './batting';
import SeasonReveal from './SeasonReveal';
import {
  archivedBatting,
  leagueOpponents,
  previewSeason,
} from '../simulation2';
import SeasonResults from './SeasonResults';
import Diamond from './Diamond';
import { OfferCards } from './DraftBoard';
import { loadOpponents } from '../opponent-loader';
import type { OpponentLabel } from './SeasonDashboard';
import { playableYears } from '../editions';
import {
  challengeId,
  PREVIOUS_KEY,
  readPrevious,
  type Attempt,
} from './challenge';
import Ballpark from './Ballpark';
import pilot2016Url from '../../generated/mlb-pilot-2016-v1.json?url';
import pilot2025Url from '../../../../../data/publications/mlb-pilot-2025-v1.json?url';
import DefensePanel from './DefensePanel';
import { loadDefense, withDefense } from '../defense';
import {
  isSeasonSeed,
  parseSave,
  restoreSave,
  saveGame,
  SAVE_KEY,
  undoPick,
} from './save';

const randomSeed = () => String(crypto.getRandomValues(new Uint32Array(1))[0]);
function differentSeed(previous: string) {
  const seed = randomSeed();
  return seed === previous ? String((BigInt(seed) + 1n) % 4294967296n) : seed;
}
const sim2 = import.meta.env.MODE === 'simulation2';
const decades = [
  ...new Set(playableYears.map((y) => Math.floor(y / 10) * 10)),
].map((start) => ({
  start,
  years: playableYears.filter((y) => y >= start && y < start + 10),
}));
export default function MLBGame() {
  const [year, setYear] = useState(playableYears[0]);
  const activeYears = decades.find((d) => d.years.includes(year))!.years;
  const api = useMemo(() => new BrowserPlayerData(year), [year]);
  const pilot = useMemo(
    () =>
      new PilotLoader(
        year === 2016 ? pilot2016Url : year === 2025 ? pilot2025Url : undefined,
      ),
    [year],
  );
  const [previous, setPrevious] = useState(readPrevious);
  function remember(attempt?: Attempt) {
    setPrevious(attempt);
    try {
      if (attempt) localStorage.setItem(PREVIOUS_KEY, JSON.stringify(attempt));
      else localStorage.removeItem(PREVIOUS_KEY);
    } catch {
      /* Continue in memory. */
    }
  }
  const [engine, setEngine] = useState<DraftEngine>();
  const [draft, setDraft] = useState<DraftState>();
  const [stats, setStats] = useState<Record<string, HistoricalBatting>>({});
  const [battingOrder, setBattingOrder] = useState<BattingOrder>([]);
  const [defenseEnabled, setDefenseEnabled] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [result, setResult] = useState<
    SeasonSuccess & {
      battingOrder: BattingOrder;
      errorAvoidance: boolean;
      assemblyMs: number;
      opponentPublicationId: string;
      opponents: OpponentLabel[];
      defense?: {
        supplementId: string;
        modelId: string;
        assignments: {
          position: string;
          playerId: string;
          profileId: string;
        }[];
      };
    }
  >();
  const [phase, setPhase] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [seed, setSeed] = useState(randomSeed);
  const [seasonSeed, setSeasonSeed] = useState(randomSeed);
  const savedSeasonSeed = useRef(seasonSeed);
  const [retry, setRetry] = useState(0);
  const [guide, setGuide] = useState(
    sim2 && location.hash === '#simulation-status',
  );
  useEffect(() => {
    if (!sim2) return;
    function navigate() {
      const show = location.hash === '#simulation-status';
      setGuide(show);
      if (!show && !location.hash)
        document.getElementById('guide-link')?.focus();
    }
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  const [metrics] = useState(milestones);
  const revision = useRef(0);
  const operation = useRef(false);
  const [restored, setRestored] = useState(false);
  const client = useRef<SeasonClient | null>(null);
  const title = useRef<HTMLElement>(null);
  const busy = phase !== '';
  const complete = draft?.status === 'complete';
  useEffect(() => {
    let active = true;
    async function restore() {
      let discard = true;
      let ready = true;
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) {
          if (
            sim2 &&
            (localStorage.getItem('draftory.mlb.game.v1') ||
              localStorage.getItem('draftory.mlb.sim2.v1'))
          )
            setNotice(
              'Simulation 2.1 uses new prices. Start a fresh draft to play. Your earlier draft is saved separately.',
            );
          return;
        }
        const saved = parseSave(raw);
        discard = false;
        const next = new DraftEngine(await loadCatalog(saved.year));
        discard = true;
        const state = restoreSave(next, saved);
        if (!active) return;
        setYear(saved.year);
        setEngine(next);
        metrics.restore(state.draft.history.length);
        setDraft(state.draft);
        setBattingOrder(state.order);
        setSeed(saved.seed);
        setSeasonSeed(saved.seasonSeed);
        setDefenseEnabled(
          import.meta.env.MODE === 'diagnostics' && saved.defenseEnabled,
        );
        setNotice('Draft restored.');
      } catch {
        if (!active) return;
        if (!discard) {
          ready = false;
          setError(
            'Your saved game is safe, but its historical data could not be loaded. Reload to try again.',
          );
          return;
        }
        setNotice('A saved game could not be restored. Start a new draft.');
        try {
          localStorage.removeItem(SAVE_KEY);
        } catch {
          /* Storage may be disabled. */
        }
      } finally {
        if (active && ready) setRestored(true);
      }
    }
    void restore();
    return () => {
      active = false;
    };
  }, [metrics]);
  useEffect(() => {
    if (!restored) return;
    try {
      if (isSeasonSeed(seasonSeed)) savedSeasonSeed.current = seasonSeed;
      if (engine && draft)
        localStorage.setItem(
          SAVE_KEY,
          JSON.stringify(
            saveGame(
              engine,
              draft,
              battingOrder,
              savedSeasonSeed.current,
              defenseEnabled,
            ),
          ),
        );
      else localStorage.removeItem(SAVE_KEY);
    } catch {
      queueMicrotask(() =>
        setNotice(
          'Browser saving is unavailable. You can keep playing in this tab.',
        ),
      );
    }
  }, [restored, engine, draft, battingOrder, seasonSeed, defenseEnabled]);
  useEffect(
    () => () => {
      revision.current++;
      client.current?.dispose();
      client.current = null;
    },
    [],
  );
  useEffect(() => {
    if (!engine || !draft) return;
    let active = true;
    Promise.all(
      [
        ...new Set([...draft.offers, ...draft.history.map((p) => p.playerId)]),
      ].map(async (id) => {
        const player = engine.player(id);
        return [
          id,
          historicalBatting(
            archivedBatting(engine.catalog.year, id) ??
              (await api.player(engine.catalog.datasetId, id)),
            player,
            engine.catalog.year,
          ),
        ] as const;
      }),
    )
      .then((entries) => {
        if (active) {
          setStats((previous) => ({
            ...previous,
            ...Object.fromEntries(entries),
          }));
          setError('');
        }
      })
      .catch((e: unknown) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [api, draft, engine, retry]);
  useEffect(() => {
    title.current?.querySelector<HTMLElement>('[data-screen-title]')?.focus();
  }, [draft?.history.length, result, revealing]);

  async function start(
    chosenSeed = seed,
    chosenSeasonSeed = randomSeed(),
    compare?: Attempt,
  ) {
    if (operation.current || !restored) return;
    operation.current = true;
    const token = ++revision.current;
    setPhase('Opening the clubhouse…');
    setError('');
    setNotice('');
    setResult(undefined);
    try {
      const next = engine ?? new DraftEngine(await loadCatalog(year));
      const state = next.start(chosenSeed);
      if (token !== revision.current) return;
      metrics.start(year);
      remember(compare);
      setEngine(next);
      setDraft(state);
      setBattingOrder([]);
      if (!compare) setDefenseEnabled(false);
      setStats({});
      setSeed(chosenSeed);
      setSeasonSeed(chosenSeasonSeed);
    } catch (e) {
      if (token === revision.current) setError(String(e));
    } finally {
      if (token === revision.current) {
        operation.current = false;
        setPhase('');
      }
    }
  }
  function moveFielder(id: string, to: Position) {
    if (!engine || !draft || busy) return;
    try {
      const moved = engine.move(draft, id, to);
      setDraft(moved);
      setNotice(`${engine.player(id).name} now plays ${to}.`);
      setError('');
    } catch {
      setNotice('Move unavailable. Keep your current fielding positions.');
    }
  }
  function pick(id: string, position: Position) {
    if (!engine || !draft || busy) return;
    try {
      const next = engine.select(draft, id, position);
      setNotice(
        `${engine.player(id).name} selected at ${position} for ${engine.player(id).price} credits.`,
      );
      metrics.pick(year, next.history.length);
      setDraft(next);
      if (next.status === 'complete')
        setBattingOrder(defaultBattingOrder(next));
      setStats((previous) =>
        Object.fromEntries(
          next.history.map((pick) => [pick.playerId, previous[pick.playerId]]),
        ),
      );
      setError('');
    } catch (e) {
      setError(String(e));
    }
  }
  function reroll() {
    if (!engine || !draft || busy) return;
    try {
      const next = engine.reroll(draft);
      setDraft(next);
      setStats((previous) =>
        Object.fromEntries(
          next.history.map((pick) => [pick.playerId, previous[pick.playerId]]),
        ),
      );
      setError('');
      setNotice(
        `New player offers. ${REROLL_LIMIT - (next.rerollRounds?.length ?? 0)} rerolls remaining.`,
      );
    } catch (e) {
      setError(String(e));
    }
  }
  async function simulate(nextSeed = seasonSeed) {
    if (!engine || !draft || !complete || operation.current) return;
    operation.current = true;
    const token = ++revision.current;
    const started = performance.now();
    setPhase('Loading your nine batting profiles…');
    setResult(undefined);
    setNotice('');
    setError('');
    try {
      const order = validateBattingOrder(draft, battingOrder);
      const legacy = sim2 ? undefined : await loadOpponents(year);
      const opponents = legacy ?? leagueOpponents(year);
      let legacyInput = legacy
        ? await draftedSeason(
            engine,
            draft,
            api,
            pilot,
            nextSeed,
            order,
            legacy,
          )
        : undefined;
      if (
        legacyInput &&
        import.meta.env.MODE === 'diagnostics' &&
        defenseEnabled
      ) {
        legacyInput = withDefense(
          legacyInput,
          engine,
          draft,
          await loadDefense(),
        );
      }
      const input = legacyInput ?? previewSeason(year, draft, order, nextSeed);
      const defense = legacyInput?.config.defense;
      if (token !== revision.current) return;
      const assemblyMs = performance.now() - started;
      if (!client.current) {
        setPhase('Preparing the season simulator…');
        client.current = new SeasonClient();
        await client.current.initialize();
      }
      if (token !== revision.current) return;
      setPhase('Simulating 162 games…');
      const value = await client.current.simulate(
        JSON.stringify(input),
        'dashboard',
      );
      if (token !== revision.current) return;
      const b = value.batting;
      if (
        !value.dashboard ||
        value.dashboard.schemaVersion !== '1.0.0' ||
        value.dashboard.games.length !== 162 ||
        !b ||
        b.schemaVersion !==
          (import.meta.env.MODE === 'simulation2' ? '1.3.0' : '1.0.0') ||
        b.batters.length !== 9 ||
        input.userTeam.lineup.some(
          (p) => !b.batters.some((s) => s.batterId === p.id),
        )
      )
        throw new Error('The season returned an incomplete batting result.');
      setRevealing(
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      );
      metrics.season(year, value.summary.wins);
      setResult({
        ...value,
        battingOrder: order,
        errorAvoidance: defenseEnabled,
        assemblyMs,
        opponentPublicationId: opponents.id,
        opponents: sim2
          ? leagueOpponents(year).opponents
          : opponents.opponents.map(({ id, name, abbreviation }) => ({
              id,
              name,
              abbreviation,
            })),
        ...(defense
          ? {
              defense: {
                supplementId: defense.supplementId,
                modelId: defense.model.id,
                assignments: defense.assignments.map((p) => ({
                  position: p.position,
                  playerId: p.playerId,
                  profileId: p.id,
                })),
              },
            }
          : {}),
        endToEndMs: performance.now() - started,
      });
      setSeasonSeed(nextSeed);
      setNotice('Season complete.');
    } catch (e) {
      if (token === revision.current) {
        setError(`Season unavailable. Your lineup is saved. ${String(e)}`);
        client.current?.dispose();
        client.current = null;
      }
    } finally {
      if (token === revision.current) {
        operation.current = false;
        setPhase('');
      }
    }
  }
  function cancel() {
    revision.current++;
    operation.current = false;
    client.current?.dispose();
    client.current = null;
    setPhase('');
    setNotice('Season cancelled. Your lineup is saved.');
  }
  function exportSession() {
    const payload = {
      schemaVersion: '1.0.0',
      draft,
      seasonSeed,
      battingOrder,
      defenseEnabled,
      result,
      transfers: api.transfers,
      pilotTransfers: pilot.transfers,
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'draftory-playtest.json';
    a.click();
    URL.revokeObjectURL(url);
  }
  const target = draft ? openPositions(draft)[0] : undefined;
  const field =
    engine && draft ? (
      <Diamond
        key={draft.history.length}
        engine={engine}
        draft={draft}
        busy={busy}
        onMove={moveFielder}
      />
    ) : null;
  return (
    <div className="game">
      <header className="masthead">
        <a
          className="wordmark"
          href={guide ? '#' : '/'}
          aria-label="Draftory home"
        >
          <svg width="38" height="40" viewBox="0 0 40 42" aria-hidden="true">
            <path d="M1 1h38v24L20 41 1 25Z" fill="#153f36" />
            <path
              d="M10 9h10q12 0 12 10T20 29H10l2-5V14Zm8 5v10h2q6 0 6-5t-6-5Z"
              fill="#fff7e3"
            />
            <path d="M16 32h8l-4 4Z" fill="#f28453" />
          </svg>
          <span>Draftory</span>
        </a>
        {sim2 ? (
          <a
            id="guide-link"
            className="guide-link"
            href={guide ? '#' : '#simulation-status'}
          >
            {guide ? '← Back to game' : 'Simulation status'}
          </a>
        ) : (
          <span className="league-tag">
            {draft ? `MLB · ${year}` : 'MLB Edition'}
          </span>
        )}
      </header>
      {guide && <SimulationStatus />}
      <main hidden={guide} ref={title} aria-busy={busy || !restored}>
        <div
          className={`feedback${busy ? ' is-busy' : /unavailable|could not|restored|cancelled/i.test(notice) ? ' warning' : ''}`}
          aria-live="polite"
          role="status"
        >
          {phase || notice}
        </div>
        {busy && draft && complete && (
          <button onClick={cancel}>Cancel season</button>
        )}
        {error && (
          <div className="error" role="alert">
            <p>
              {import.meta.env.MODE === 'diagnostics' || !restored
                ? error
                : complete
                  ? 'The season could not finish. Retry with this lineup.'
                  : draft
                    ? 'Player stats could not load. Try again.'
                    : 'This season could not load. Retry or choose another year.'}
            </p>
            {!restored && (
              <button onClick={() => window.location.reload()}>
                Retry saved game
              </button>
            )}
            {complete && (
              <>
                <p>
                  If the app was updated, reload the latest version. Reloading
                  restores your saved lineup.
                </p>
                <button onClick={() => window.location.reload()}>
                  Reload latest app
                </button>
              </>
            )}
            {draft && !complete && (
              <button
                disabled={busy}
                onClick={() => {
                  setError('');
                  setRetry((n) => n + 1);
                }}
              >
                Retry player statistics
              </button>
            )}
          </div>
        )}
        {revealing && result?.dashboard?.games.length === 162 ? (
          <SeasonReveal
            games={result.dashboard.games}
            onFinish={setRevealing}
          />
        ) : !draft ? (
          <section className="welcome">
            <div className="welcome-copy">
              <p className="kicker">
                {sim2 ? 'MLB · Simulation 2.5' : 'Season challenge'}
              </p>
              <h1>
                Draft your nine.
                <br />
                <em>Chase 90 wins.</em>
              </h1>
              <p className="intro">
                Pick real MLB hitters with {PLAYTEST_BUDGET} credits. Set your
                lineup and simulate 162 games.
              </p>
              {sim2 && (
                <div
                  className="decades"
                  role="group"
                  aria-label="Jump to decade"
                >
                  {decades.map(({ start, years }) => (
                    <button
                      key={start}
                      type="button"
                      disabled={busy}
                      aria-pressed={year >= start && year < start + 10}
                      onClick={() => {
                        if (!years.includes(year)) setYear(years[0]);
                      }}
                    >
                      {start}s
                    </button>
                  ))}
                </div>
              )}
              {sim2 && (
                <div
                  className="year-grid"
                  role="radiogroup"
                  aria-label="MLB season"
                >
                  {activeYears.map((y) => (
                    <label key={y}>
                      <input
                        type="radio"
                        name="season"
                        value={y}
                        checked={year === y}
                        disabled={busy}
                        onChange={() => setYear(y)}
                      />
                      <span>{y}</span>
                    </label>
                  ))}
                </div>
              )}
              <div className={sim2 ? 'launch season-start' : 'launch'}>
                {!sim2 && (
                  <label>
                    <span className="sr-only">MLB season</span>
                    <select
                      value={year}
                      disabled={busy}
                      onChange={(e) => setYear(Number(e.target.value))}
                    >
                      {playableYears.map((y) => (
                        <option key={y} value={y}>
                          {y} MLB
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button
                  className="primary"
                  disabled={busy || !restored}
                  onClick={() => void start()}
                >
                  Start your draft <span aria-hidden="true">→</span>
                </button>
              </div>
              {year === 2020 && (
                <p className="muted">
                  2020 stats come from a 60-game season. Your team still plays
                  162.
                </p>
              )}
              {!sim2 && year === 2016 && (
                <p className="muted">
                  2016 throwback · Harder draft, modern rules
                </p>
              )}
              <p className="goals">
                <b>82 wins</b> Winning season <b>90 wins</b> Elite
              </p>
              {import.meta.env.MODE === 'diagnostics' && (
                <details className="rules">
                  <summary>Replay a draft seed</summary>
                  <label>
                    Draft seed
                    <input
                      inputMode="numeric"
                      value={seed}
                      disabled={busy}
                      onChange={(e) => setSeed(e.target.value)}
                    />
                  </label>
                </details>
              )}
            </div>
            <Ballpark />
          </section>
        ) : (
          engine && (
            <>
              {!result && (
                <>
                  <div className="draft-heading">
                    <div>
                      <p className="eyebrow">
                        {sim2 && year + ' MLB · '}
                        {complete
                          ? 'Your starting nine'
                          : `Round ${draft.history.length + 1} of 9`}
                      </p>
                      <h1 tabIndex={-1} data-screen-title>
                        {complete ? (
                          'Set your lineup.'
                        ) : (
                          <>
                            Who’s your <em>{target}?</em>
                          </>
                        )}
                      </h1>
                    </div>
                    <div className="budget">
                      <strong data-testid="game-budget">
                        {draft.remainingBudget}
                      </strong>
                      <span>credits left / {draft.config.budget}</span>
                    </div>
                  </div>
                  <ol
                    className="progress"
                    id="rounds"
                    aria-label="Draft progress"
                  >
                    {draft.config.order.map((position) => (
                      <li
                        key={position}
                        className={
                          draft.history.some((p) => p.position === position)
                            ? 'filled'
                            : position === target
                              ? 'current'
                              : ''
                        }
                        aria-current={position === target ? 'step' : undefined}
                      >
                        <span aria-hidden="true">
                          {draft.history.some((p) => p.position === position)
                            ? '✓'
                            : position === target
                              ? '→'
                              : '·'}
                        </span>
                        {position}
                      </li>
                    ))}
                  </ol>
                  {!complete && (
                    <a className="field-link" href="#field">
                      View field · {draft.history.length} / 9 ↓
                    </a>
                  )}
                </>
              )}
              {result && (
                <SeasonResults
                  history={stats}
                  result={result}
                  engine={engine}
                  draft={draft}
                  order={result.battingOrder}
                  previous={
                    previous?.challenge ===
                    challengeId(
                      year,
                      draft,
                      result.summary.seed,
                      defenseEnabled,
                    )
                      ? previous
                      : undefined
                  }
                  onRedraft={() =>
                    void start(draft.seed, result.summary.seed, {
                      challenge: challengeId(
                        year,
                        draft,
                        result.summary.seed,
                        defenseEnabled,
                      ),
                      wins: result.summary.wins,
                      differential: result.summary.runDifferential,
                      picks: draft.history.map((p) => p.playerId),
                    })
                  }
                />
              )}
              {complete &&
                !result &&
                import.meta.env.MODE !== 'diagnostics' && (
                  <div className="opening">
                    <span>
                      Fixed lineups · {sim2 ? '30 opponents' : 'Nine opponents'}{' '}
                      · {sim2 ? 'Team pitching' : 'Standard pitching'}
                    </span>
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => void simulate()}
                    >
                      Simulate 162-game season
                    </button>
                  </div>
                )}
              {complete && !result && (
                <div className="lineup-board">
                  {field}
                  <BattingOrderEditor
                    engine={engine}
                    draft={draft}
                    order={battingOrder}
                    stats={stats}
                    disabled={busy}
                    onChange={(order, announcement) => {
                      setBattingOrder(order);
                      setNotice(announcement);
                    }}
                  />
                </div>
              )}
              {(!complete || import.meta.env.MODE === 'diagnostics') && (
                <div className={`play-layout ${complete ? 'completed' : ''}`}>
                  <section
                    aria-label={complete ? 'Next season' : 'Player offers'}
                  >
                    {!complete && (
                      <OfferCards
                        key={JSON.stringify([
                          draft.history.map((p) => p.position),
                          draft.offers,
                        ])}
                        engine={engine}
                        draft={draft}
                        stats={stats}
                        busy={busy}
                        onPick={pick}
                        onReroll={reroll}
                      />
                    )}
                    {complete && (
                      <div className="season-actions">
                        {!result && (
                          <>
                            <h3>Ready for opening day?</h3>
                            <p>
                              Face {sim2 ? 'all 30' : 'nine'} {year} teams with
                              fixed lineups and{' '}
                              {sim2
                                ? 'pitching based on each team’s season'
                                : 'standard pitching'}
                              .
                            </p>
                          </>
                        )}
                        {import.meta.env.MODE === 'diagnostics' &&
                          year === 2024 && (
                            <DefensePanel
                              engine={engine}
                              draft={draft}
                              enabled={defenseEnabled}
                              disabled={busy}
                              onChange={(value) => {
                                setDefenseEnabled(value);
                                setResult(undefined);
                              }}
                            />
                          )}
                        {!result && (
                          <button
                            className="primary"
                            disabled={busy}
                            onClick={() => void simulate()}
                          >
                            Simulate 162-game season
                          </button>
                        )}
                        {import.meta.env.MODE === 'diagnostics' && (
                          <details className="rules">
                            <summary>Season seed and model notes</summary>
                            <label>
                              Season seed
                              <input
                                inputMode="numeric"
                                disabled={busy}
                                value={seasonSeed}
                                onChange={(e) => setSeasonSeed(e.target.value)}
                              />
                            </label>
                            <button
                              disabled={busy}
                              onClick={() => void simulate()}
                            >
                              Replay this season seed
                            </button>
                          </details>
                        )}
                      </div>
                    )}
                  </section>
                  {!complete && field}
                </div>
              )}
              <div
                className={result ? 'play-again' : 'draft-actions'}
                id={result ? 'next-season' : undefined}
                role="group"
                aria-label={result ? 'Play again' : 'Draft actions'}
              >
                {result && <h3>Play again</h3>}
                {!result && draft.history.length > 0 && (
                  <button
                    className="undo-pick"
                    disabled={busy}
                    onClick={() => {
                      setDraft(undoPick(engine, draft));
                      setBattingOrder([]);
                      setResult(undefined);
                      setNotice(
                        'Last pick removed. Choose a replacement from that round.',
                      );
                    }}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                      <path d="M9 5 3 11l6 6M3 11h11a7 7 0 0 1 7 7" />
                    </svg>
                    Undo last pick
                  </button>
                )}
                <button
                  className={result ? 'primary' : undefined}
                  aria-label="Start a new draft"
                  disabled={busy}
                  onClick={() => void start(differentSeed(draft.seed))}
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                  {result ? 'Start a new draft' : 'New draft'}
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    remember();
                    setDraft(undefined);
                    setEngine(undefined);
                    setResult(undefined);
                    setError('');
                    setNotice('');
                    setSeed(randomSeed());
                  }}
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24">
                    <rect x="3" y="5" width="18" height="16" rx="3" />
                    <path d="M7 3v4m10-4v4M3 10h18" />
                  </svg>
                  Change season
                </button>
                {result && (
                  <>
                    <button
                      disabled={busy}
                      onClick={() => setResult(undefined)}
                    >
                      Edit batting order
                    </button>
                    <button
                      disabled={busy}
                      onClick={() =>
                        void simulate(differentSeed(result.summary.seed))
                      }
                    >
                      Simulate same team
                    </button>
                  </>
                )}
              </div>
            </>
          )
        )}
        {import.meta.env.MODE === 'diagnostics' &&
          new URLSearchParams(location.search).has('playtest') && (
            <details className="rules">
              <summary>Local playtest tools</summary>
              <p>
                No analytics or uploads. Export seeds, picks, compact results
                and transfer measurements for manual review.
              </p>
              <button disabled={!draft || busy} onClick={exportSession}>
                Export session JSON
              </button>
              <a href="/dev">Developer simulation harness</a>
            </details>
          )}
      </main>
      <footer>
        <p>Draftory · Independent baseball game</p>
        {sim2 && <Feedback />}
        <details>
          <summary>Data credits & limitations</summary>
          <p>
            Historical data:{' '}
            <a href="https://sabr.org/lahman-database/">
              SABR Lahman Baseball Database
            </a>
            , created by Sean Lahman; annual update by Bryan Walko; Negro League
            data from Seamheads.{' '}
            <a href="https://creativecommons.org/licenses/by-sa/3.0/">
              CC BY-SA 3.0
            </a>
            . Simulated statistics are separate from historical records.
            Draftory combines batting stints and calculates fictional prices and
            player profiles. Adapted Lahman data is shared under the same
            license. Drafts are saved in this browser.
          </p>
          <p>
            The information used here was obtained free of charge from and is
            copyrighted by Retrosheet. Interested parties may contact Retrosheet
            at <a href="https://www.retrosheet.org/">www.retrosheet.org</a>.
          </p>
        </details>
      </footer>
    </div>
  );
}
