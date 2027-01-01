import { useCallback, useEffect, useMemo, useState } from 'react';
import { listPredictions, type ApiPrediction } from '../api/resources';
import { mapPredictionToObservation } from './usePredictions';
import type { Observation } from '../types/demo';

export function usePredictionHistory(enabled: boolean) {
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Observation[]>([]);
  const [hasNext, setHasNext] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'All' | Observation['status']>('All');
  const [refreshKey, setRefreshKey] = useState(0);

  const load = useCallback(async (targetPage: number, append: boolean) => {
    setLoading(true);
    setError('');
    try {
      const response = await listPredictions(targetPage, 20);
      const mapped = response.items.map((item: ApiPrediction) => mapPredictionToObservation(item));
      setItems((current) => append ? [...current, ...mapped] : mapped);
      setHasNext(response.pagination.has_next ?? targetPage < response.pagination.pages);
      setTotal(response.pagination.total);
      setPage(targetPage);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load prediction history.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (enabled) void Promise.resolve().then(() => load(1, false));
    else void Promise.resolve().then(() => { setItems([]); setPage(1); setTotal(0); setHasNext(false); });
  }, [enabled, load, refreshKey]);

  const visibleItems = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return items.filter((item) => {
      const matchesStatus = filter === 'All' || item.status === filter;
      const matchesText = !normalized || `${item.crop} ${item.disease} ${item.date}`.toLocaleLowerCase().includes(normalized);
      return matchesStatus && matchesText;
    });
  }, [filter, items, query]);

  return {
    observations: visibleItems,
    loading,
    error,
    page,
    total,
    hasNext,
    query,
    setQuery,
    filter,
    setFilter,
    loadMore: () => { if (!loading && hasNext) void load(page + 1, true); },
    refresh: () => setRefreshKey((value) => value + 1),
  };
}
