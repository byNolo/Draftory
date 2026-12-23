import { useState } from 'react';
import { allowed, toggleMetrics } from './metrics';

export default function Feedback() {
  const [enabled, setEnabled] = useState(allowed);
  const [saved, setSaved] = useState(true);
  return (
    <>
      <a
        href="https://bnlo.ca/discord"
        target="_blank"
        rel="noopener noreferrer"
      >
        Give feedback on Discord ↗
      </a>
      <details className="privacy">
        <summary>Privacy & analytics</summary>
        <p>
          We count drafts, picks reached, season wins, repeat simulations and
          opens of the share panel by MLB year. Draftory sends no player IDs,
          lineups or draft codes with these counts. Your draft stays in this
          browser.
        </p>
        <label>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => {
              setSaved(toggleMetrics(e.target.checked));
              setEnabled(allowed());
            }}
          />{' '}
          Allow gameplay analytics
        </label>
        {!enabled && (
          <p role="status">
            {saved
              ? 'Off in this browser. We respect Global Privacy Control and Do Not Track.'
              : 'Off for this visit. Browser storage is unavailable.'}
          </p>
        )}
      </details>
    </>
  );
}
