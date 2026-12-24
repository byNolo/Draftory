import SimulationStatus from './SimulationStatus';
import GameFooter from './GameFooter';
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
import { DailySession } from './daily';
import { useMode } from './useMode';
import { type Daily, records, finish } from './daily-record';
import type { ReactNode } from 'react';
export default function MLBGame() {
  if (!sim2) return <Game />;
  return <Modes />;
}
function Modes() {
  const { day, pending, error } = useMode();
  if (!day) return <Game pending={pending} dailyError={error} />;
  return (
    <DailySession key={day.id} day={day}>
      {(day, practice, timer, toggle) => (
        <Game
          key={day.id + String(practice)}
          day={day}
          practice={practice}
          timer={timer}
          toggle={toggle}
        />
      )}
    </DailySession>
  );
}
function Game({
  pending,
  dailyError,
  day,
  practice = false,
  timer,
  toggle,
}: {
  pending?: boolean;
  dailyError?: boolean;
  day?: Daily;
  practice?: boolean;
  timer?: ReactNode;
  toggle?: () => void;
}) {
  const [directDaily] = useState(Boolean(pending));
  const waiting = directDaily && pending;
  const [initial] = useState(records);
  const official = day && !practice;
  const saveKey = day ? 'draftory.daily.draft' : SAVE_KEY;
  const dailyTitle = day
    ? 'Daily #' + day.id + (practice ? ' · Practice' : '')
    : '';

  const [year, setYear] = useState(day?.year ?? playableYears[0]);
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
    if (day) return;
    setPrevious(attempt);
    try {
      if (attempt) localStorage.setItem(PREVIOUS_KEY, JSON.stringify(attempt));
      else localStorage.removeItem(PREVIOUS_KEY);
    } catch {
      /* Continue in memory. */
    }
  }
  const [engine, setEngine] = useState<DraftEngine>();
  const [awaitingReplacement, setAwaitingReplacement] = useState(false);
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
  const [metrics] = useState(() =>
    milestones(day ? (practice ? 'practice_' : 'daily_') : ''),
  );
  const revision = useRef(0);
  const operation = useRef(false);
  const [restored, setRestored] = useState(false);
  const client = useRef<SeasonClient | null>(null);
  const title = useRef<HTMLElement>(null);
  const busy = phase !== '';
  const complete = draft?.status === 'complete';
  useEffect(() => {
    let active = true;
    if (waiting) return;
    async function restore() {
      let discard = true;
      let ready = true;
      try {
        if (practice) return;
        if (day) {
          try {
            localStorage.setItem('draftory.daily.check', '1');
            localStorage.removeItem('draftory.daily.check');
          } catch {
            ready = false;
            setError(
              'Allow browser storage to save your daily score, or play Classic.',
            );
            return;
          }
        }
        const locked = day && initial.id === day.id;
        const raw = locked ? initial.game : localStorage.getItem(saveKey);
        if (day && !locked && raw && JSON.parse(raw).seed !== day.seed) return;
        if (!raw) {
          if (
            !day &&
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
        const next = new DraftEngine(
          await loadCatalog(saved.year, () => active),
        );
        if (day) {
          if (
            saved.year !== day.year ||
            saved.seed !== day.seed ||
            saved.seasonSeed !== day.season
          )
            throw Error();
          next.dailyBoard(day.seed);
        }

        discard = true;
        const state = restoreSave(next, saved);
        if (!active) return;
        setYear(saved.year);
        setEngine(next);
        metrics.restore(state.draft.history.length);
        setDraft(state.draft);
        setAwaitingReplacement(saved.awaitingReplacement === true);
        setBattingOrder(state.order);
        setSeed(saved.seed);
        setSeasonSeed(saved.seasonSeed);
        setDefenseEnabled(
          import.meta.env.MODE === 'diagnostics' && saved.defenseEnabled,
        );
        if (locked) setResult(initial.result as NonNullable<typeof result>);
        else setNotice('Draft restored.');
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
          localStorage.removeItem(saveKey);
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
  }, [metrics, day, practice, saveKey, initial, waiting]);
  useEffect(() => {
    if (!restored || practice) return;
    try {
      if (isSeasonSeed(seasonSeed)) savedSeasonSeed.current = seasonSeed;
      if (engine && draft)
        localStorage.setItem(
          saveKey,
          JSON.stringify({
            ...saveGame(
              engine,
              draft,
              battingOrder,
              savedSeasonSeed.current,
              defenseEnabled,
            ),
            ...(awaitingReplacement ? { awaitingReplacement: true } : {}),
          }),
        );
      else localStorage.removeItem(saveKey);
    } catch {
      queueMicrotask(() =>
        setNotice(
          'Browser saving is unavailable. You can keep playing in this tab.',
        ),
      );
    }
  }, [
    restored,
    awaitingReplacement,
    engine,
    draft,
    battingOrder,
    seasonSeed,
    defenseEnabled,
    practice,
    saveKey,
  ]);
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
      const next =
        engine ??
        new DraftEngine(
          await loadCatalog(year, () => token === revision.current),
        );
      if (day) {
        chosenSeed = day.seed;
        chosenSeasonSeed = day.season;
        next.dailyBoard(day.seed);
      }
      const state = next.start(chosenSeed);
      if (token !== revision.current) return;
      metrics.start(year);
      remember(compare);
      setEngine(next);
      setDraft(state);
      setAwaitingReplacement(false);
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
      setAwaitingReplacement(false);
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
      const finished = {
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
      };
      if (day && official) {
        const current: Daily = await fetch('/daily', {
          cache: 'no-store',
        }).then((r) => r.json());
        if (token !== revision.current) return;
        if (current.id !== day.id)
          throw Error('Today’s challenge has changed. Reload to play.');
        finish(
          day,
          JSON.stringify(saveGame(engine, draft, order, nextSeed, false)),
          finished,
          value.summary.wins,
        );
      }
      setRevealing(
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      );
      metrics.season(year, value.summary.wins);
      setResult(finished);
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
  const last = day && result ? records() : initial;
  const streak = day && last.id >= day.id - 1 ? last.streak : 0;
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
        {sim2 && !guide && (
          <nav className="modes" aria-label="Draft mode" aria-busy={pending}>
            <span className="mode-pill" aria-hidden="true" />
            <a
              href="#"
              aria-label="Classic Draft"
              aria-current={!day ? 'page' : undefined}
            >
              Classic
            </a>
            <a
              href="#daily"
              aria-label="Daily Challenge"
              aria-current={day ? 'page' : undefined}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <rect x="3" y="5" width="18" height="16" rx="3" />
                <path d="M7 2v6m10-6v6M3 11h18" />
              </svg>
              Daily
            </a>
          </nav>
        )}
        {sim2 ? (
          <a
            id="guide-link"
            aria-label={guide ? 'Back to game' : 'Simulation status'}
            title={guide ? 'Back to game' : 'Simulation status'}
            className="guide-link"
            href={guide ? (day ? '#daily' : '#') : '#simulation-status'}
          >
            {guide ? (
              '← Back to game'
            ) : (
              <>
                <span>Simulation status</span>
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 11v6m0-10v2" />
                </svg>
              </>
            )}
          </a>
        ) : (
          <span className="league-tag">
            {draft ? `MLB · ${year}` : 'MLB Edition'}
          </span>
        )}
      </header>
      {guide && <SimulationStatus back={day ? '#daily' : '#'} />}
      {dailyError && (
        <p role="alert">
          Daily challenge unavailable.{' '}
          <button onClick={() => location.reload()}>Retry</button>
        </p>
      )}
      {day && draft && !guide && (
        <div className="daily-strip">
          <strong>
            {dailyTitle} · {year} MLB
          </strong>
          {timer}
        </div>
      )}
      <main
        data-restoring={!restored && !error}
        onClick={
          day
            ? (event) => {
                // Keep #daily on refresh after jumping to a section of the scorecard.
                const link =
                  event.target instanceof Element
                    ? event.target.closest('a')
                    : null;
                if (link?.hash && link.hash !== '#daily') {
                  const section = document.getElementById(link.hash.slice(1));
                  if (section) {
                    event.preventDefault();
                    section.scrollIntoView();
                  }
                }
              }
            : undefined
        }
        hidden={guide}
        ref={title}
        aria-busy={busy || !restored}
      >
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
        {waiting ? (
          <p role="status">Opening today’s challenge…</p>
        ) : revealing && result?.dashboard?.games.length === 162 ? (
          <SeasonReveal
            games={result.dashboard.games}
            onFinish={setRevealing}
          />
        ) : day && !draft ? (
          <section className="welcome">
            <div className="welcome-copy">
              <p className="kicker">
                {practice
                  ? 'Unofficial practice'
                  : 'One official season · 65 credits'}
              </p>
              <h1>
                {year} MLB
                <br />
                <em>Daily #{day.id}</em>
              </h1>
              <p className="intro">
                Same offers for everyone.{' '}
                {practice
                  ? 'Undo freely. Your official score stays saved.'
                  : 'Only your latest pick can be undone. Simulating locks your score.'}
              </p>
              <button
                className="primary daily-start"
                disabled={!restored || busy}
                onClick={() => void start()}
              >
                {practice ? 'Start practice' : 'Play today’s challenge'}
              </button>
              {practice && <button onClick={toggle}>Official results</button>}
              <p>{timer} · Midnight ET</p>
            </div>
            <Ballpark />
          </section>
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
                  daily={
                    day ? { title: dailyTitle, practice, streak } : undefined
                  }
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
                {day &&
                  !result &&
                  draft.history.length > 0 &&
                  !awaitingReplacement && (
                    <button
                      className="undo-pick"
                      disabled={busy}
                      onClick={() => {
                        setDraft(undoPick(engine, draft));
                        setAwaitingReplacement(!practice);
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
                {day ? (
                  <>
                    {result && (
                      <button
                        className="primary"
                        onClick={practice ? () => void start() : toggle}
                      >
                        {practice ? 'Practice again' : 'Practice today’s draft'}
                      </button>
                    )}
                    {practice && (
                      <button onClick={toggle}>Official results</button>
                    )}
                    <a href="#">Play Classic</a>
                  </>
                ) : (
                  <>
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
                  </>
                )}
              </div>
            </>
          )
        )}
        {day && (!draft || result) && last.wins.length > 0 && (
          <details className="daily-records">
            <summary>{streak}-day streak · Daily records</summary>
            {last.wins.length} completed · Best streak {last.best} · Best season{' '}
            {Math.max(...last.wins)} wins · Average{' '}
            {(last.wins.reduce((a, b) => a + b, 0) / last.wins.length).toFixed(
              1,
            )}{' '}
            wins · {last.wins.filter((n) => n >= 82).length} winning ·{' '}
            {last.wins.filter((n) => n >= 90).length} elite
          </details>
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
      <GameFooter analytics={sim2} />
    </div>
  );
}
