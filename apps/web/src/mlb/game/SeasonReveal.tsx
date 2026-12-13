import { useEffect, useState } from 'react';
import type { DashboardGame } from '../../workers/protocol';

const stops = [54, 108, 150];
export default function SeasonReveal({
  games,
  onFinish,
}: {
  games: DashboardGame[];
  onFinish: (show: false) => void;
}) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (step === stops.length - 1) onFinish(false);
      else setStep(step + 1);
    }, 2000);
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onFinish(false);
    };
    window.addEventListener('keydown', escape);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', escape);
    };
  }, [step, onFinish]);
  const count = stops[step];
  const game = games[count - 1];
  const recent = games.slice(count - 10, count);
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
      <div aria-live="polite" aria-atomic="true">
        <p className="eyebrow">
          {['First third', 'Two thirds in', 'Final stretch'][step]}
        </p>
        <h1>
          {game.wins}
          <span>–</span>
          {game.losses}
        </h1>
        <p>
          {needed <= 0
            ? '90 wins secured'
            : needed > 162 - count
              ? 'A winning record is out of reach'
              : needed +
                ' more ' +
                (needed === 1 ? 'win' : 'wins') +
                ' to reach ' +
                goal}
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
        <polyline
          points={
            '4,114 ' +
            games
              .slice(0, count)
              .map((g) =>
                [4 + (492 * g.gameNumber) / 162, 114 - (g.wins * 2) / 3].join(
                  ',',
                ),
              )
              .join(' ')
          }
          stroke="#8de4b6"
          strokeWidth="3"
          fill="none"
        />
        <circle
          cx={4 + (492 * count) / 162}
          cy={114 - (game.wins * 2) / 3}
          r="4"
          fill="#fff"
        />
      </svg>
      <div className="pace">
        Your wins <span>90-win pace</span>
      </div>
      <div className="recent">
        <strong>
          Last 10 · {wins}–{10 - wins}
        </strong>
        <div>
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
