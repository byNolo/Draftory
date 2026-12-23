import { useState, useEffect, type ReactNode } from 'react';
import type { Daily } from '../../../../../services/daily';
import './daily.css';

export function DailySession({
  children,
}: {
  children: (
    day: Daily,
    practice: boolean,
    timer: ReactNode,
    practiceToggle: () => void,
  ) => ReactNode;
}) {
  const [day, setDay] = useState<Daily>();
  const [error, setError] = useState(false);
  const [practice, setPractice] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let timeout: number;
    async function load() {
      try {
        const res = await fetch('/daily', {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) throw Error();
        const next: Daily = await res.json();
        if (controller.signal.aborted) return;
        setPractice(false);
        setDay(next);
        timeout = window.setTimeout(() => {
          setDay(undefined);
          void load();
        }, next.reset - next.now);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    function sync(e: StorageEvent) {
      if (e.key === 'draftory.daily.record' && e.newValue) location.reload();
    }
    window.addEventListener('storage', sync);
    return () => {
      controller.abort();
      clearTimeout(timeout);
      window.removeEventListener('storage', sync);
    };
  }, []);
  if (!day)
    return (
      <div className="game">
        <p>
          {error
            ? 'Daily challenge unavailable. Reload to retry.'
            : 'Opening today’s draft…'}
        </p>
        <a href="#">Classic Draft</a>
      </div>
    );
  return children(day, practice, <Countdown key={day.id} day={day} />, () => {
    setPractice(!practice);
    window.scrollTo(0, 0);
  });
}

function Countdown({ day }: { day: Daily }) {
  const [end] = useState(() => Date.now() + day.reset - day.now);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span className="reset-time">
      Next draft in{' '}
      {new Date(Math.max(0, end - now)).toISOString().slice(11, 19)}
    </span>
  );
}
