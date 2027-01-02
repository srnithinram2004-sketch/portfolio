import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api';

export function useFetch<T = any>(url: string | null) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean; url: string | null }>({ loading: !!url, url });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!url) return;
    let live = true;
    setState((s) => ({ ...s, loading: true, error: undefined }));
    api<T>(url)
      .then((data) => live && setState({ data, loading: false, url }))
      .catch((e: ApiError) => live && setState({ error: e.message, loading: false, url }));
    return () => { live = false; };
  }, [url, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}
