import { previewSkills } from '../simulation2';
import { useState } from 'react';
import {
  openPositions,
  type DraftEngine,
  type DraftState,
  type Position,
} from '../draft/engine';

const field: Position[] = ['LF', 'CF', 'RF', 'SS', '2B', '3B', '1B', 'C', 'DH'];
function shortName(name: string) {
  const parts = name.split(' ');
  return parts.slice(1).join(' ') || name;
}

export default function Diamond({
  engine,
  draft,
  busy,
  onMove,
}: {
  engine: DraftEngine;
  draft: DraftState;
  busy: boolean;
  onMove: (id: string, to: Position) => void;
}) {
  const [selected, setSelected] = useState<string>();
  const active = draft.history.find((p) => p.playerId === selected);
  const legal = active ? engine.destinations(draft, active.playerId) : [];
  const show = import.meta.env.MODE === 'simulation2';
  const target = openPositions(draft)[0];
  const filled = draft.history.length;
  function choose(pos: Position) {
    const pick = draft.history.find((p) => p.position === pos);
    if (active && legal.includes(pos)) {
      if (pos !== active.position) onMove(active.playerId, pos);
      setSelected(undefined);
    } else setSelected(pick?.playerId);
  }
  return (
    <aside
      id="field"
      className="field-panel"
      aria-label="Your lineup"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setSelected(undefined);
      }}
    >
      <div className="field-title">
        <h2>Fielding</h2>
        <span>{filled} / 9</span>
      </div>
      <div className="diamond">
        <svg fill="none" viewBox="0 0 320 320" aria-hidden="true">
          <defs>
            <pattern
              id="grass"
              width="36"
              height="36"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(40)"
            >
              <rect width="18" height="36" fill="#ffffff" opacity=".045" />
            </pattern>
          </defs>
          <path d="M160 287 -10 117Q160 -77 330 117Z" fill="#348067" />
          <path d="M160 287 -10 117Q160 -77 330 117Z" fill="url(#grass)" />
          <path d="M160 287 43 170Q160 40 277 170Z" fill="#bb7047" />
          <path d="M160 265 89 194 160 123 231 194Z" fill="#33785e" />
          <circle cx="160" cy="194" r="16" fill="#cb8050" />
          <path
            d="M154 194h12M-12 115 160 287 332 115"
            stroke="#fff2d4"
            strokeWidth="2"
          />
          <path
            d="M160 100l7 7-7 7-7-7zM66 194l6-6 6 6-6 6zM242 194l6-6 6 6-6 6z"
            fill="#fff2d4"
          />
        </svg>
        {field.map((pos) => {
          const pick = draft.history.find((p) => p.position === pos);
          const name = pick ? engine.player(pick.playerId).name : '';
          const source = active?.position === pos;
          const valid = legal.includes(pos) && !source;
          const action = valid ? (pick ? 'Swap' : 'Move') : '';
          return (
            <button
              key={pos}
              type="button"
              data-position={pos}
              className={[
                'fielder',
                pick ? 'occupied' : '',
                source ? 'selected' : '',
                valid ? 'legal' : '',
                !active && pos === target ? 'next' : '',
              ].join(' ')}
              title={name || pos}
              aria-pressed={source}
              aria-label={
                valid
                  ? `${action} to ${pos}${pick ? ' with ' + name : ''}`
                  : `${pos} · ${name || 'Open'}`
              }
              disabled={busy || (!pick && !valid)}
              onClick={() => choose(pos)}
            >
              <b>
                {pos}
                {valid && pick ? ' · Swap' : ''}
              </b>
              <span>
                {pick
                  ? shortName(name)
                  : valid
                    ? 'Move'
                    : pos === target
                      ? 'Next'
                      : 'Open'}
              </span>
            </button>
          );
        })}
      </div>
      <div className="field-help" aria-live="polite">
        {active ? (
          <>
            <strong>{engine.player(active.playerId).name}</strong>
            <span>
              {legal.length > 1
                ? 'Choose a highlighted position.'
                : 'No legal move right now.'}
            </span>
            {show && (
              <ul className="field-options">
                {[
                  active.position,
                  ...legal.filter((pos) => pos !== active.position),
                ].map((pos) => {
                  const other = draft.history.find(
                    (p) => p.position === pos && p.playerId !== active.playerId,
                  );
                  const skill = previewSkills(
                    engine.catalog.year,
                    active.playerId,
                    pos,
                  );
                  return (
                    <li key={pos}>
                      <b>
                        {pos}
                        {pos === active.position ? ' · Now' : ''}
                      </b>
                      <span>{pos === 'DH' ? 'No fielding' : skill?.field}</span>
                      {other && (
                        <small>
                          {shortName(engine.player(other.playerId).name)} →{' '}
                          {active.position} ·{' '}
                          {active.position === 'DH'
                            ? 'No fielding'
                            : previewSkills(
                                engine.catalog.year,
                                other.playerId,
                                active.position,
                              )?.field}
                        </small>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <button
              className="cancel-move"
              onClick={() => setSelected(undefined)}
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            {filled
              ? 'Select a hitter to move or swap.'
              : 'Your picks will appear here.'}
          </>
        )}
      </div>
      <div className="field-total">
        {target && (
          <a href="#rounds" className="return-offers">
            Back to offers ↑
          </a>
        )}
        <span>Total spent</span>
        <strong>{draft.config.budget - draft.remainingBudget} credits</strong>
      </div>
    </aside>
  );
}
