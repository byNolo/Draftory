import { lazy, Suspense } from 'react';
import MLBGame from './mlb/game/MLBGame';
const DeveloperHarness =
  import.meta.env.MODE === 'diagnostics' || import.meta.env.DEV
    ? lazy(() => import('./DeveloperHarness'))
    : null;
export default function App() {
  return DeveloperHarness && location.pathname.replace(/\/$/, '') === '/dev' ? (
    <Suspense fallback={<p role="status">Loading diagnostics…</p>}>
      <DeveloperHarness />
    </Suspense>
  ) : (
    <MLBGame />
  );
}
