import { useCallback, useEffect, useState } from 'react';
import { getDashboard, type ApiDashboard } from '../api/resources';

export type DashboardPeriod = ApiDashboard['period'];

export function useAnalyticsDashboard(enabled: boolean) {
  const [period, setPeriod] = useState<DashboardPeriod>('30d');
  const [data, setData] = useState<ApiDashboard | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retryKey, setRetryKey] = useState(0);

  const refresh = useCallback(() => setRetryKey((current) => current + 1), []);

  useEffect(() => {
    let active = true;
    if (!enabled) {
      void Promise.resolve().then(() => {
        if (active) { setData(null); setLoading(false); setError(''); }
      });
      return () => { active = false; };
    }
    void Promise.resolve().then(() => {
      if (!active) return null;
      setLoading(true);
      setError('');
      return getDashboard(period);
    })
      .then((result) => { if (active && result) setData(result); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load dashboard.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [enabled, period, retryKey]);

  return { data, loading, error, period, setPeriod, refresh };
}
