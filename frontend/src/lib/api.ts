export class ApiError extends Error {
  status: number;
  details?: any;
  constructor(status: number, message: string, details?: any) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

let csrfToken = '';
let inflight = 0;
const emit = () => window.dispatchEvent(new CustomEvent('aps:loading', { detail: inflight }));
export const setCsrf = (t: string | null) => { csrfToken = t ?? ''; };

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

export async function api<T = any>(path: string, opts: { method?: Method; body?: unknown } = {}): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined ? 'POST' : 'GET');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
  }
  let res: Response;
  inflight++; emit();
  try {
    res = await fetch(path, { method, headers, body: method === 'GET' ? undefined : JSON.stringify(opts.body ?? {}), credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check your connection and try again.');
  } finally {
    inflight--; emit();
  }
  const data = res.headers.get('content-type')?.includes('application/json') ? await res.json().catch(() => ({})) : {};
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/')) window.dispatchEvent(new CustomEvent('aps:unauthorized'));
    throw new ApiError(res.status, data.error ?? `Request failed (${res.status}).`, data.details);
  }
  return data as T;
}

export const post = <T = any>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body });
export const put = <T = any>(path: string, body: unknown = {}) => api<T>(path, { method: 'PUT', body });
export const del = <T = any>(path: string) => api<T>(path, { method: 'DELETE' });

/** Downloads a protected file (CSV, document) using the session cookie. */
export async function download(path: string, fallbackName = 'download') {
  const res = await fetch(path, { credentials: 'same-origin' });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new ApiError(res.status, d.error ?? 'Download failed.');
  }
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') ?? '';
  const name = /filename="([^"]+)"/.exec(cd)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const MAX_UPLOAD_MB = 3;

export function fileToUpload(file: File, maxMb = MAX_UPLOAD_MB): Promise<{ name: string; data: string }> {
  return new Promise((resolve, reject) => {
    if (file.size > maxMb * 1024 * 1024) return reject(new Error(`File is larger than ${maxMb} MB.`));
    const r = new FileReader();
    r.onload = () => resolve({ name: file.name, data: String(r.result) });
    r.onerror = () => reject(new Error('Could not read the file.'));
    r.readAsDataURL(file);
  });
}
