import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';

/** Fetches JSON from an API path; re-fetches when the path changes. Pass null to skip. */
export function useApi<T = any>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(!!path);
  const seq = useRef(0);
  const load = useCallback(async (silent = false) => {
    if (!path) { setLoading(false); return; }
    const id = ++seq.current;
    if (!silent) setLoading(true);
    try {
      const d = await api<T>(path);
      if (id === seq.current) { setData(d); setError(null); }
    } catch (e) {
      if (id === seq.current) setError(e as ApiError);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [path]);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: () => load(true), setData };
}

/** Simple form state with server-side error mapping. */
export function useForm<T extends Record<string, any>>(initial: T) {
  const [values, setValues] = useState<T>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof T, v: any) => { setValues((s) => ({ ...s, [k]: v })); setErrors((e) => { const n = { ...e }; delete n[k as string]; return n; }); };
  const bind = (k: keyof T) => ({ value: values[k] ?? '', onChange: (e: any) => set(k, e.target.type === 'checkbox' ? e.target.checked : e.target.value), error: errors[k as string] });
  async function submit<R>(fn: (v: T) => Promise<R>): Promise<R | undefined> {
    setBusy(true);
    try { return await fn(values); }
    catch (e) {
      const err = e as ApiError;
      if (err.details && typeof err.details === 'object' && !Array.isArray(err.details) && !err.details.conflicts) setErrors(err.details);
      throw e;
    } finally { setBusy(false); }
  }
  return { values, setValues, set, bind, errors, setErrors, busy, submit, reset: () => { setValues(initial); setErrors({}); } };
}

export function useLocalState<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try { const s = localStorage.getItem(key); return s ? (JSON.parse(s) as T) : initial; } catch { return initial; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage unavailable */ } }, [key, v]);
  return [v, setV] as const;
}
