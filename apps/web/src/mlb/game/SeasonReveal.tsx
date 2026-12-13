import { useEffect, useMemo, useState } from 'react';
import type { DashboardGame } from '../../workers/protocol';

// Each leg ends with a short hold so the score can be read.
const legs = [
  { end: 54, travel: 1300, hold: 650, label: 'Opening stretch' },
  { end: 108, travel: 1300, hold: 650, label: 'Midseason' },
  { end: 150, travel: 1050, hold: 500, label: 'Final stretch' },
  { end: 162, travel: 650, hold: 500, label: 'Last 12 games' },
];

function progressAt(ms: number) {
  let start = 0;
  for (const leg of legs) {
    if (ms < leg.travel + leg.hold) {
      const fraction = Math.min(1, ms / leg.travel);
      return start + (leg.end - start) * fraction;
    }
    ms -= leg.travel + leg.hold;
    start = leg.end;
  }
  return 162;
}

const x = (n: number) => 4 + (492 * n) / 162;
const y = (wins: number) => 114 - (wins * 2) / 3;

export default function SeasonReveal({
  games,
  onFinish,
}: {
  games: DashboardGame[];
  onFinish: (show: false) => void;
}) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const start = performance.now();
    let frame: number;
    const draw = (now: number) => {
      setProgress(progressAt(Math.max(0, now - start)));
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    const timer = window.setTimeout(
      () => onFinish(false),
      legs.reduce((total, leg) => total + leg.travel + leg.hold, 0),
    );
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onFinish(false);
    };
    window.addEventListener('keydown', escape);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      window.removeEventListener('keydown', escape);
    };
  }, [onFinish]);
  const points = useMemo(
    () =>
      ['4,114', ...games.map((g) => x(g.gameNumber) + ',' + y(g.wins))].join(
        ' ',
      ),
    [games],
  );
  const count = Math.floor(progress);
  const game = games[count - 1] ?? { wins: 0, losses: 0 };
  const tipWins = game.wins + (games[count]?.won ? progress - count : 0);
  const leg = legs.find((l) => count <= l.end)!;
  const checkpoint = [162, 150, 108, 54, 10].find((n) => count >= n) ?? 0;
  const recent = games.slice(Math.max(0, checkpoint - 10), checkpoint);
  const wins = recent.filter((g) => g.won).length;
  const goal = game.wins + 162 - count >= 90 ? 90 : 82;
  const needed = goal - game.wins;
  return (
    <section className="reveal" aria-label="Season reveal">
      <div className="reveal-top">
        <span>Game {count} / 162</span>
        <button
          className="skip"
          onClick={() => onFinish(false)}
          data-screen-title
        >
          Skip to results →
        </button>
      </div>
      <div>
        <p className="eyebrow">{count === 162 ? 'Final record' : leg.label}</p>
        <h1>
          <b>{game.wins}</b>
          <span>–</span>
          <b>{game.losses}</b>
        </h1>
        <p>
          {count === 162
            ? 'Season complete'
            : needed <= 0
              ? '90 wins secured'
              : needed > 162 - count
                ? 'A winning record is out of reach'
                : needed + ' to reach ' + goal + ' wins'}
        </p>
      </div>
      <svg
        viewBox="0 0 500 120"
        role="img"
        aria-label="Cumulative wins against a 90-win pace"
      >
        <path
          d="M4 114L496 54"
          stroke="#ffe2a3"
          strokeDasharray="5 5"
          fill="none"
        />
        <defs>
          <clipPath id="season-progress">
            <rect x="0" y="0" width={x(progress)} height="120" />
          </clipPath>
        </defs>
        <polyline
          points={points}
          clipPath="url(#season-progress)"
          stroke="#8de4b6"
          strokeWidth="3"
          fill="none"
          strokeLinejoin="round"
        />
        <circle cx={x(progress)} cy={y(tipWins)} r="4" fill="#fff" />
      </svg>
      <div className="pace">
        Your wins <span>90-win pace</span>
      </div>
      <div className="recent">
        <strong>
          Games {Math.max(1, checkpoint - 9)}–{checkpoint || 10}{' '}
          {checkpoint > 0 && (
            <>
              · {wins}–{10 - wins}
            </>
          )}
        </strong>
        <div key={checkpoint}>
          {!checkpoint &&
            Array.from({ length: 10 }, (_, i) => <b key={i}>·</b>)}
          {recent.map((g) => (
            <b key={g.gameNumber} className={g.won ? 'win' : ''}>
              {g.won ? 'W' : 'L'}
            </b>
          ))}
        </div>
      </div>
    </section>
  );
}
