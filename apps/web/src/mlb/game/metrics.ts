const preference = 'draftory.mlb.analytics.off';
const progress = 'draftory.mlb.stage';
let disabled = false;

export function privacySignal() {
  return (
    navigator.doNotTrack === '1' ||
    Boolean(Reflect.get(navigator, 'globalPrivacyControl'))
  );
}
export function allowed() {
  try {
    return !disabled && !localStorage.getItem(preference) && !privacySignal();
  } catch {
    return false;
  }
}
export function toggleMetrics(enable: boolean) {
  disabled = !enable;
  try {
    if (enable) localStorage.removeItem(preference);
    else localStorage.setItem(preference, '1');
    return true;
  } catch {
    return false;
  }
}

export function count(
  event: 'start' | 'pick' | 'season' | 'repeat' | 'share',
  year: number,
  value = 0,
) {
  if (import.meta.env.MODE !== 'simulation2' || !allowed()) return;
  void fetch('/events', {
    method: 'POST',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    mode: 'same-origin',
    redirect: 'error',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([event, year, value]),
  }).catch(() => {});
}

// 0–9 are draft milestones. 10 means this draft has produced a result.
export function milestones() {
  let stage = 0;
  function advance(next: number) {
    stage = next;
    try {
      localStorage.setItem(progress, String(stage));
    } catch {
      /* In-memory only */
    }
  }
  return {
    restore(picks: number) {
      stage = picks;
      try {
        const saved = Number(localStorage.getItem(progress));
        if (Number.isInteger(saved) && saved > stage && saved <= 10)
          stage = saved;
      } catch {
        /* Use the existing picks */
      }
    },
    start(year: number) {
      advance(0);
      count('start', year);
    },
    pick(year: number, picks: number) {
      if (picks > stage) {
        advance(picks);
        count('pick', year, picks);
      }
    },
    season(year: number, wins: number) {
      count(stage === 10 ? 'repeat' : 'season', year, wins);
      advance(10);
    },
  };
}
