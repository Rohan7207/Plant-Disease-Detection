import { useEffect, useState } from 'react';
import { cropCatalog as sampleCropCatalog } from '../data/demoData';
import { fetchCropCatalog, getApiBaseUrl } from '../api/client';
import type { CropCatalogItem } from '../types/demo';

export type CropCatalogStatus = 'demo' | 'loading' | 'live' | 'error';

const REQUEST_TIMEOUT_MS = 12_000;

interface CatalogRequestResult {
  accountId: string;
  baseUrl: string;
  requestId: number;
  catalog: CropCatalogItem[];
  error: string;
}

export function useCropCatalog(accountId: string | null) {
  const [requestResult, setRequestResult] = useState<CatalogRequestResult | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  let baseUrl: string | null = null;
  let configurationError = '';

  if (accountId) {
    try {
      baseUrl = getApiBaseUrl();
    } catch (cause) {
      configurationError = cause instanceof Error
        ? cause.message
        : 'The PlantCare API address is invalid.';
    }
  }

  useEffect(() => {
    if (!accountId || !baseUrl || configurationError) return undefined;
    const controller = new AbortController();
    let active = true;
    let requestTimedOut = false;

    const timeout = setTimeout(() => {
      requestTimedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    void fetchCropCatalog(baseUrl, controller.signal)
      .then((items) => {
        if (!active) return;
        setRequestResult({
          accountId,
          baseUrl,
          requestId: retryCount,
          catalog: items,
          error: '',
        });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setRequestResult({
          accountId,
          baseUrl,
          requestId: retryCount,
          catalog: sampleCropCatalog,
          error: requestTimedOut
            ? 'The PlantCare API request timed out. Please try again.'
            : cause instanceof Error
              ? cause.message
              : 'Could not load the crop catalog. Please try again.',
        });
      })
      .finally(() => clearTimeout(timeout));

    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [accountId, baseUrl, configurationError, retryCount]);

  const currentResult = requestResult?.accountId === accountId
    && requestResult.baseUrl === baseUrl
    && requestResult.requestId === retryCount
    ? requestResult
    : null;
  const status: CropCatalogStatus = !accountId || (!baseUrl && !configurationError)
    ? 'demo'
    : configurationError
      ? 'error'
      : currentResult
        ? currentResult.error ? 'error' : 'live'
        : 'loading';

  return {
    catalog: status === 'live' ? currentResult?.catalog ?? sampleCropCatalog : sampleCropCatalog,
    status,
    error: configurationError || currentResult?.error || '',
    retry: () => setRetryCount((count) => count + 1),
  };
}
