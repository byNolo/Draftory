import { useEffect, useRef, useState } from 'react';
import type { SeasonBatting } from '../../workers/protocol';
import { rate } from './batting';
import {
  formatted,
  rateStats,
  seasonLine,
  sortedRows,
  teamAwards,
  visibleStats,
  withOps,
  type Line,
  type SeasonRow,
  type Stat,
} from './player-results';
import './player-results.css';

type Awards = ReturnType<typeof teamAwards>;

function PlayerCard({
  row,
  year,
  awards,
  keys,
  move,
  close,
}: {
  row: SeasonRow;
  year: number;
  awards: Awards;
  keys: Stat[];
  move: (step: number) => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const source = row.history && withOps(row.history);
  const history = source && {
    AVG: source.avg,
    OBP: source.obp,
    SLG: source.slg,
    OPS: source.ops,
  };
  const honors = awards.filter((a) => a.winners.includes(row));
  return (
    <dialog
      className="season-player"
      aria-labelledby="season-player-name"
      ref={dialog}
      onCancel={close}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div>
        <header>
          <div aria-live="polite">
            <small>
              No. {row.slot} · {row.position} · {row.price}{' '}
              {row.price === 1 ? 'credit' : 'credits'}
            </small>
            <h3 id="season-player-name">{row.name}</h3>
          </div>
          <button
            type="button"
            aria-label="Close player details"
            onClick={close}
          >
            ×
          </button>
        </header>
        {honors.length > 0 && (
          <p className="player-honors">
            {honors.map((a) => a.title).join(' · ')}
          </p>
        )}
        <table aria-label="Batting comparison">
          <thead>
            <tr>
              <th scope="col">Season</th>
              {rateStats.map((k) => (
                <th scope="col" key={k}>
                  {k}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Simulated</th>
              {rateStats.map((k) => (
                <td key={k}>{formatted(row.line, k)}</td>
              ))}
            </tr>
            {history && (
              <tr>
                <th scope="row">{year} MLB</th>
                {rateStats.map((k) => (
                  <td key={k}>{rate(history[k])}</td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
        <h4>Simulated totals</h4>
        <dl>
          {keys
            .filter((k) => !rateStats.some((r) => r === k))
            .map((k) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{formatted(row.line, k)}</dd>
              </div>
            ))}
        </dl>
        <nav aria-label="Batting order">
          <button onClick={() => move(-1)}>← Previous</button>
          <button onClick={() => move(1)}>Next →</button>
        </nav>
      </div>
    </dialog>
  );
}

export default function PlayerResults({
  rows,
  batting,
  year,
}: {
  rows: SeasonRow[];
  batting: SeasonBatting;
  year: number;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const [sort, setSort] = useState<{ key: Stat | null; desc: boolean }>({
    key: null,
    desc: false,
  });
  const totals = seasonLine(batting.totals);
  const keys = visibleStats(totals, batting.schemaVersion);
  const awards = teamAwards(rows, keys);
  const ordered = sortedRows(rows, sort.key, sort.desc);
  function cells(line: Line) {
    return keys.map((k) => (
      <td
        key={k}
        data-stat={k}
        className={
          line !== totals &&
          awards.some(
            (a) => a.key === k && a.winners.some((w) => w.line === line),
          )
            ? 'stat-leader'
            : undefined
        }
      >
        {formatted(line, k)}
      </td>
    ));
  }
  return (
    <>
      <section aria-label="Team awards" className="awards">
        <h3>Team awards</h3>
        <div>
          {awards.map(({ title, key, winners }) => {
            const first = winners[0];
            return (
              <article key={key} className={key === 'OPS' ? 'mvp' : ''}>
                <div>
                  {key === 'OPS' && (
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                      <path d="M6 3h12v6a6 6 0 0 1-12 0zM6 5H2q0 7 5 7m11-7h4q0 7-5 7M12 15v5m-5 1h10" />
                    </svg>
                  )}
                  {title}
                </div>
                <strong>
                  {winners.map((r, i) => (
                    <button
                      key={r.id}
                      aria-label={'View ' + r.name + ' season'}
                      onClick={() => setSelected(r.slot - 1)}
                    >
                      {i ? ' · ' : ''}
                      {r.name}
                    </button>
                  ))}
                </strong>
                <span>
                  {formatted(first.line, key)} {key}
                  {key === 'OPS' ? ' · Team high' : ''}
                </span>
                {key === 'OPS' && winners.length === 1 && (
                  <p>
                    {formatted(first.line, 'AVG')} AVG · {first.line.HR} HR ·{' '}
                    {first.line.RBI} RBI
                  </p>
                )}
              </article>
            );
          })}
        </div>
      </section>
      <h3 id="season-batting">Season batting</h3>
      <div
        className="batting-scroll player-lines"
        role="region"
        aria-label="Season batting table, scroll for all statistics"
        tabIndex={0}
      >
        <table>
          <caption className="sr-only">
            Simulated player and team batting totals. Select a stat to sort or a
            player for details.
          </caption>
          <thead>
            <tr>
              <th scope="col" aria-sort={!sort.key ? 'ascending' : undefined}>
                <button onClick={() => setSort({ key: null, desc: false })}>
                  Batting order{sort.key ? ' ↺' : ' ↑'}
                </button>
              </th>
              {keys.map((k) => (
                <th
                  scope="col"
                  key={k}
                  aria-sort={
                    sort.key === k
                      ? sort.desc
                        ? 'descending'
                        : 'ascending'
                      : undefined
                  }
                >
                  <button
                    onClick={() =>
                      setSort({ key: k, desc: sort.key !== k || !sort.desc })
                    }
                  >
                    {k}
                    {sort.key === k && (
                      <span aria-hidden="true">{sort.desc ? ' ↓' : ' ↑'}</span>
                    )}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ordered.map((r) => (
              <tr key={r.id}>
                <th scope="row">
                  <button onClick={() => setSelected(r.slot - 1)}>
                    {r.slot}. {r.name}
                    <small>
                      {r.position} · {r.price}{' '}
                      {r.price === 1 ? 'credit' : 'credits'}
                    </small>
                  </button>
                </th>
                {cells(r.line)}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Team totals</th>
              {cells(totals)}
            </tr>
          </tfoot>
        </table>
      </div>
      {selected !== null && (
        <PlayerCard
          year={year}
          row={rows[selected]}
          awards={awards}
          keys={keys}
          close={() => setSelected(null)}
          move={(step) =>
            setSelected((selected + step + rows.length) % rows.length)
          }
        />
      )}
    </>
  );
}
