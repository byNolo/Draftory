import { useEffect, useState } from 'react';
import './simulation-status.css';

const labels = [
  'Implemented',
  'Partially implemented',
  'Not implemented',
  'Not planned',
] as const;
const symbols = ['✓', '◐', '○', '–'];
const groups = [
  [
    'Batting & lineup',
    [
      [
        0,
        'Card prices',
        'You get 65 credits in every season. Prices rank hitters against others from the same year by how many runs they help score or prevent, including baserunning and defense at eligible positions.',
      ],
      [
        0,
        'Historical hitting',
        'Pick a season from 2000 through 2025. Each hitter’s stats from that year shape their chances of a hit, walk, strikeout or hit by pitch.',
      ],
      [
        0,
        'Batting order',
        'The lineup rolls over between innings. Batters near the top usually get more trips to the plate.',
      ],
      [
        0,
        'Situational hitting',
        'Outs and runners on base affect double plays, sacrifices and fielder’s choices.',
      ],
      [
        1,
        'Lefty and righty matchups',
        'Each opponent’s season mix of lefties and righties can slightly change your hitters’ walk chances. Switch hitters and hitters with too few trips against either side stay neutral. Hits and strikeouts get no direct adjustment.',
      ],
      [
        3,
        'Pitch by pitch',
        'Each trip to the plate resolves in one play. Balls and strikes aren’t tracked separately.',
      ],
    ],
  ],
  [
    'Running the bases',
    [
      [
        0,
        'Taking extra bases',
        'The hit, occupied bases and outs help decide whether a runner advances, scores or gets thrown out.',
      ],
      [
        1,
        'Stealing bases',
        'A lone runner can steal second or third, or get caught. Attempts at third use league averages. There are no double steals or steals of home.',
      ],
      [
        1,
        'Individual baserunning',
        'A lone runner’s history affects going first to third on a single and scoring from second on a single or first on a double. Limited samples use average rates.',
      ],
      [
        1,
        'Pickoffs',
        'A lone runner can be picked off first or second. The odds come from that season’s league averages.',
      ],
    ],
  ],
  [
    'Fielding & pitching',
    [
      [
        0,
        'Position eligibility',
        'Use a player at any eligible spot. Switching fielders keeps your batting order intact.',
      ],
      [
        1,
        'Defensive errors',
        'At first, second, third and shortstop, your player’s record can change the risk of an error. Limited data and opponent fielders use average rates.',
      ],
      [
        1,
        'Infield and outfield range',
        'With the bases empty, a good defender can turn a single into an out. A player’s range at shortstop can differ from their range at second base. Limited data gives an average result.',
      ],
      [
        1,
        'Catcher throwing',
        'Your catcher can change how often a runner gets caught stealing second.',
      ],
      [
        1,
        'Outfield arms',
        'Your left, center and right fielders can make a lone runner more or less likely to take an extra base on a single or double. Their arms affect the decision to hold. Throw-out odds stay at league rates.',
      ],
      [
        1,
        'Turning two',
        'With a lone runner on first and fewer than two outs, your shortstop’s feed to second and your second baseman’s throw to first can turn a force out into a double play. Other situations use average rates.',
      ],
      [
        1,
        'Opponent defense',
        'Each opponent’s team fielding record can affect singles with the bases empty. Individual opponent fielders use average error and throwing rates.',
      ],
      [
        0,
        'Opponent pitching',
        'Each staff’s strikeouts, walks and home runs allowed change your hitters’ chances. Smaller samples count less. Your team pitches at the league average for that year.',
      ],
      [
        2,
        'Individual pitchers',
        'Each opponent uses one team rating for the entire game. There are no rotations, bullpens or pitching changes.',
      ],
    ],
  ],
  [
    'Playing a season',
    [
      [
        0,
        '162 games',
        'Play 81 at home and 81 away. Each game runs inning by inning, including walk-offs and extra innings.',
      ],
      [
        0,
        'MLB opponents',
        'Face all 30 teams from your year five or six times each. Each club uses a fixed lineup built from its most frequent hitters.',
      ],
      [
        0,
        'Stats and awards',
        'Team MVP goes to the highest simulated OPS. Home runs, hits, RBIs and steals earn separate honors. Select a hitter to compare their simulated batting with their MLB season.',
      ],
      [2, 'Playoffs', 'The season ends after game 162.'],
      [3, 'Ballpark factors', 'The same hit has the same odds in every park.'],
      [3, 'Weather', 'Wind, temperature and rain won’t change the outcome.'],
    ],
  ],
] as const;

export default function SimulationStatus({
  back = '#',
}: { back?: string } = {}) {
  const [filter, setFilter] = useState(-1);
  useEffect(() => {
    const old = document.title;
    document.title = 'Simulation status · Draftory';
    document.getElementById('sim-heading')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    return () => {
      document.title = old;
    };
  }, []);
  const total = groups.reduce(
    (sum, [, rows]) =>
      sum +
      rows.filter(([status]) => filter === -1 || filter === status).length,
    0,
  );
  return (
    <main className="sim-guide">
      <div className="guide-head">
        <p className="kicker">MLB · Simulation 2.5</p>
        <h1 id="sim-heading" tabIndex={-1}>
          Simulation <em>status</em>
        </h1>
        <p>
          What affects your 162 games? See how your picks, lineup and fielding
          decisions play out.
        </p>
      </div>
      <div className="guide-filters" role="group" aria-label="Filter by status">
        {['All', ...labels].map((label, i) => (
          <button
            key={label}
            aria-pressed={filter === i - 1}
            onClick={() => setFilter(i - 1)}
          >
            {i > 0 && <span aria-hidden="true">{symbols[i - 1]}</span>}
            {label}
          </button>
        ))}
      </div>
      <p className="guide-count" aria-live="polite">
        {total} features · {filter === -1 ? 'All statuses' : labels[filter]}
      </p>
      {groups.map(([title, rows]) => {
        const visible = rows.filter(([s]) => filter === -1 || s === filter);
        return visible.length ? (
          <section key={title} className="guide-group">
            <h2>{title}</h2>
            <ul>
              {visible.map(([s, name, description]) => (
                <li key={name}>
                  <h3>{name}</h3>
                  <span className={'guide-tag tag-' + s}>
                    <b aria-hidden="true">{symbols[s]}</b>
                    {labels[s]}
                  </span>
                  <p>{description}</p>
                </li>
              ))}
            </ul>
          </section>
        ) : null;
      })}
      <a className="guide-return" href={back}>
        ← Back to game
      </a>
    </main>
  );
}
