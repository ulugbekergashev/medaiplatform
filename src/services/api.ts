/**
 * Thin client for the backend AI gateway.
 * The browser never holds provider keys — every AI call goes through /api/*.
 *
 * Base URL: same-origin by default (Vite proxies /api → backend in dev,
 * reverse-proxy/same deploy in prod). Override with VITE_API_BASE if the API
 * lives on a different host.
 */
const API_BASE = ((import.meta as any).env?.VITE_API_BASE || '').replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export interface ApiOpts {
  signal?: AbortSignal;
  /** retry on 429/5xx */
  retries?: number;
}

async function postRaw<T>(path: string, body: unknown, opts: ApiOpts = {}): Promise<T> {
  const retries = opts.retries ?? 1;
  let lastErr: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    let resp: Response;
    try {
      resp = await fetch(`${API_BASE}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: opts.signal,
      });
    } catch (e: any) {
      lastErr = new ApiError(e?.message || 'Tarmoq xatosi', 0);
      if (attempt < retries) { await delay(500 * (attempt + 1)); continue; }
      throw lastErr;
    }

    if (resp.status === 429 || resp.status >= 500) {
      const retryAfter = Number(resp.headers.get('Retry-After')) * 1000 || 800 * (attempt + 1);
      lastErr = new ApiError(`Server band (${resp.status})`, resp.status);
      if (attempt < retries) { await delay(retryAfter); continue; }
      throw lastErr;
    }

    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || json?.ok === false) {
      throw new ApiError(json?.message || `Xato ${resp.status}`, resp.status, json?.error);
    }
    return json.data as T;
  }
  throw lastErr;
}

const delay = (ms: number) => new Promise(r => setTimeout(r, ms));

/** POST /api/generate/<endpoint> and return the unwrapped data. */
export function generate<T = any>(endpoint: string, body: unknown, opts?: ApiOpts): Promise<T> {
  return postRaw<T>(`/api/generate/${endpoint}`, body, opts);
}

export async function apiHealth(): Promise<any> {
  const r = await fetch(`${API_BASE}/api/health`);
  return r.json();
}
