import { useEffect, useState } from 'react';
import { ApiError } from '../api/client';
import { getModelCapabilities } from '../api/resources';
import type { ModelCapabilities } from '../api/resources';

export function useModelCapabilities(enabled = true) {
  const [capabilities, setCapabilities] = useState<ModelCapabilities | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;
    if (!enabled) {
      void Promise.resolve().then(() => {
        if (active) { setCapabilities(null); setLoading(false); setError(''); }
      });
      return () => { active = false; };
    }
    void Promise.resolve().then(() => { if (active) setLoading(true); });
    void getModelCapabilities()
      .then((result) => {
        if (
          !result.model_version
          || !Array.isArray(result.supported_crops)
          || !Array.isArray(result.supported_classes)
          || result.class_count !== result.supported_classes.length
          || result.supported_crops.length === 0
          || result.supported_crops.some(
            (crop) => typeof crop !== 'string' || !crop.trim()
          )
        ) {
          throw new Error('The active model capability response is incomplete.');
        }

        if (active) {
          setCapabilities(result);
          setError('');
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setCapabilities(null);
          setError(cause instanceof ApiError ? cause.message : 'Model support information is unavailable.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [enabled, retryKey]);

  return {
    capabilities,
    loading,
    error,
    retry: () => setRetryKey((value) => value + 1),
  };
}
