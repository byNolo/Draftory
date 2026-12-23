import { useRef, useState, type ReactNode } from 'react';
import { allowed, toggleMetrics, privacySignal } from './metrics';

function Panel({ title, children }: { title: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        onClick={(event) => {
          // Touch browsers may leave focus on a pick button behind the dialog.
          event.currentTarget.focus({ preventScroll: true });
          dialog.current?.showModal();
        }}
        aria-haspopup="dialog"
      >
        {title}
      </button>
      <dialog
        className="footer-panel"
        ref={dialog}
        aria-label={title}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <div>
          <div className="panel-heading">
            <h2>{title}</h2>
            <button aria-label="Close" onClick={() => dialog.current?.close()}>
              ×
            </button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  );
}

function Privacy() {
  const [enabled, setEnabled] = useState(allowed);
  const [saved, setSaved] = useState(true);
  const locked = privacySignal();
  return (
    <Panel title="Privacy & analytics">
      <p>
        Your draft stays in this browser. We count drafts, picks reached, wins,
        repeat simulations and share panel opens by MLB year, mode and daily
        challenge number. We exclude player IDs, lineups and draft codes.
      </p>
      <label>
        Allow gameplay analytics
        <input
          type="checkbox"
          disabled={locked}
          checked={enabled}
          onChange={(e) => {
            setSaved(toggleMetrics(e.target.checked));
            setEnabled(allowed());
          }}
        />
      </label>
      <p role="status">
        {locked
          ? 'Your browser’s privacy settings keep analytics off.'
          : !saved
            ? 'Off for this visit. Browser storage is unavailable.'
            : enabled
              ? 'On in this browser.'
              : 'Off in this browser.'}
      </p>
    </Panel>
  );
}

export default function GameFooter({ analytics }: { analytics: boolean }) {
  return (
    <footer className="game-footer">
      <p>
        <strong>Draftory</strong>Independent baseball game
      </p>
      <div className="footer-links">
        {analytics && <Privacy />}
        <Panel title="Data credits">
          <p>
            Historical data:{' '}
            <a
              target="_blank"
              rel="noopener noreferrer"
              href="https://sabr.org/lahman-database/"
            >
              SABR Lahman Baseball Database
            </a>
            , created by Sean Lahman; annual update by Bryan Walko; Negro League
            data from Seamheads.{' '}
            <a
              target="_blank"
              rel="noopener noreferrer"
              href="https://creativecommons.org/licenses/by-sa/3.0/"
            >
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
            at{' '}
            <a
              target="_blank"
              rel="noopener noreferrer"
              href="https://www.retrosheet.org/"
            >
              www.retrosheet.org
            </a>
            .
          </p>
        </Panel>
      </div>
      {analytics && (
        <a
          className="discord-feedback"
          href="https://bnlo.ca/discord"
          target="_blank"
          rel="noopener noreferrer"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-8l-6 4v-5a3 3 0 0 1-1-2V7a3 3 0 0 1 3-3Z" />
            <path d="M7 9h10M7 13h7" />
          </svg>
          Give feedback on Discord <span aria-hidden="true">↗</span>
        </a>
      )}
    </footer>
  );
}
