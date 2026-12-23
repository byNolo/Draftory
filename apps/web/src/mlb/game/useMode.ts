import { useState, useEffect } from 'react';
import type { Daily } from '../../../../../services/daily';
import { flushSync } from 'react-dom';

// Keep the outgoing screen painted through saved draft restoration.
export function useMode() {
  const [day, setDay] = useState<Daily>();
  const [pending, setPending] = useState(location.hash === '#daily');
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = false;
    let timeout: number;
    let controller: AbortController | undefined;
    let transition: ViewTransition | undefined;
    function show(next?: Daily) {
      const update = () => {
        setDay(next);
        setPending(false);
        setError(false);
      };
      if (
        !document.startViewTransition ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        update();
        return;
      }
      transition = document.startViewTransition(async () => {
        flushSync(update);
        // Loading archived lineups can take longer on mobile. Bound the wait.
        const end = performance.now() + 650;
        while (
          document.querySelector('main[data-restoring="true"]') &&
          performance.now() < end
        )
          await new Promise((resolve) => setTimeout(resolve, 20));
      });
    }
    async function navigate() {
      if (location.hash && location.hash !== '#daily') return;
      const daily = location.hash === '#daily';
      if (active === daily) return;
      active = daily;
      controller?.abort();
      transition?.skipTransition();
      clearTimeout(timeout);
      if (!daily) {
        show();
        return;
      }
      const request = new AbortController();
      controller = request;
      async function load() {
        try {
          const res = await fetch('/daily', {
            cache: 'no-store',
            signal: request.signal,
          });
          if (!res.ok) throw Error();
          const next: Daily = await res.json();
          if (request.signal.aborted) return;
          show(next);
          timeout = window.setTimeout(load, next.reset - next.now);
        } catch {
          if (!request.signal.aborted) {
            setPending(false);
            setError(true);
            setDay(undefined);
          }
        }
      }
      setPending(true);
      await load();
    }
    function sync(e: StorageEvent) {
      if (active && e.key === 'draftory.daily.record' && e.newValue)
        location.reload();
    }
    window.addEventListener('hashchange', navigate);
    window.addEventListener('storage', sync);
    void navigate();
    return () => {
      controller?.abort();
      transition?.skipTransition();
      clearTimeout(timeout);
      window.removeEventListener('hashchange', navigate);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return { day, pending, error };
}
