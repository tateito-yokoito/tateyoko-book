import { useEffect, useState } from 'react';
import { familyHomeGrowth } from './familyHomeGrowth.js';

const loading = { stats: null, news: [], status: 'loading' };
const unavailable = { stats: null, news: [], status: 'error' };

function isTemporaryFailure(status) {
  return status === 0 || status === 408 || status === 429 || (status >= 500 && status < 600);
}

export function useFamilyHomeGrowth(client, familyId, accountId, enabled) {
  const scope = JSON.stringify([accountId, familyId]);
  const [snapshot, setSnapshot] = useState(null);

  useEffect(() => {
    if (!enabled || !familyId || !accountId) return;
    let active = true;
    let request = 0;

    async function refresh() {
      const latest = ++request;
      try {
        const { data, error, status } = await client.rpc('family_home_growth', { input_family: familyId });
        if (!active || latest !== request) return;
        if (!error) {
          setSnapshot({ scope, value: familyHomeGrowth(data) });
          return;
        }
        setSnapshot(previous => isTemporaryFailure(status) && previous?.scope === scope
          && previous.value.status === 'ready' ? previous : { scope, value: unavailable });
      } catch {
        if (active && latest === request) setSnapshot(previous =>
          previous?.scope === scope && previous.value.status === 'ready' ? previous : { scope, value: unavailable });
      }
    }

    function refreshWhenVisible() {
      if (document.visibilityState === 'visible') void refresh();
    }

    void refresh();
    const timer = window.setInterval(refreshWhenVisible, 60000);
    window.addEventListener('pageshow', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('pageshow', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [client, familyId, accountId, enabled, scope]);

  return snapshot?.scope === scope ? snapshot.value : loading;
}
