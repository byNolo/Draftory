import { useState, useEffect, type ReactNode } from 'react';
import type { Daily } from '../../../../../services/daily';
import './daily.css';

export function DailySession({
  day,
  children,
}: {
  day: Daily;
  children: (
    day: Daily,
    practice: boolean,
    timer: ReactNode,
    practiceToggle: () => void,
  ) => ReactNode;
}) {
  const [practice, setPractice] = useState(false);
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
