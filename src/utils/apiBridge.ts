// ---------------------------------------------------------------------------
// OSS Radar desktop cloud bridge / BFF client.
//
// All API calls are routed through a single env-driven base URL so the Tauri
// desktop app can point at a local backend by default (loopback) and be
// redirected to a remote deployment when needed. Zero-CDN: no external CDN
// hosts are contacted; only the configured API base URL and the public data
// APIs already listed in the Tauri CSP (GitHub, GitLab, Bitbucket, Codeberg,
// OSV.dev) plus the self-hosted Sovereign AI Gateway are used.
// ---------------------------------------------------------------------------

export interface ApiFetchOptions extends RequestInit {
  sessionGitHubToken?: string;
}

/**
 * Resolve the OSS Radar BFF base URL.
 *
 * Resolution order:
 *  1. VITE_API_BASE_URL env var (Vite injects it at build time).
 *  2. Fallback to loopback: http://127.0.0.1:3000 (desktop / local default).
 *
 * A trailing slash is stripped so callers can safely join paths.
 */
export function apiBaseUrl(): string {
  if (typeof import.meta.env.VITE_API_BASE_URL === 'string') {
    const raw = import.meta.env.VITE_API_BASE_URL.trim();
    if (raw) {
      return raw.replace(/\/+$/, '');
    }
  }
  if (typeof window !== 'undefined' && window.location?.origin?.startsWith('http')) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return 'http://127.0.0.1:3000';
}

/**
 * Build a fully qualified API URL from a root-relative path (e.g.
 * "/api/github/search?q=...").
 */
export function apiUrl(path: string): string {
  const base = apiBaseUrl();
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalized}`;
}

/**
 * Fetch from the OSS Radar BFF, injecting the optional per-session GitHub
 * token as the X-GitHub-Token header. Returns the raw Response so callers can
 * inspect status and parse JSON themselves.
 */
export async function apiFetch(path: string, options: ApiFetchOptions = {}): Promise<Response> {
  const { sessionGitHubToken, ...rest } = options;
  const headers: Record<string, string> = {
    ...(rest.headers as Record<string, string> | undefined),
  };
  if (sessionGitHubToken) {
    headers['X-GitHub-Token'] = sessionGitHubToken;
  }
  if (headers['Content-Type'] === undefined && rest.method && rest.method !== 'GET') {
    headers['Content-Type'] = 'application/json';
  }
  return fetch(apiUrl(path), { ...rest, headers });
}

/**
 * Convenience wrapper that returns the parsed JSON body. Throws on non-ok
 * responses with the server-reported error message when available.
 */
export async function apiJson<T = unknown>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const res = await apiFetch(path, options);
  let body: T;
  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    body = (await res.json()) as T;
  } else {
    body = (await res.text()) as unknown as T;
  }
  if (!res.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body
        ? String((body as { error?: unknown }).error)
        : `HTTP ${res.status}`;
    const err = new Error(message) as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  return body;
}
