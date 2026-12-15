import type {
  BrowseResponse,
  ProbeResponse,
  RootsResponse,
  ServerCapabilities,
} from '../types/api';

/**
 * The DSH Host half mounts mplayer's API under this prefix. The vendored app
 * still asks for relative `api/...` URLs, so every request passes through
 * `apiUrl()` before it reaches the browser.
 */
export const API_PREFIX = '/plugin-mplayer';

function apiUrl(path: string): string {
  return `${API_PREFIX}/${path.replace(/^\/+/, '')}`;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function fetchJson<T>(relativePath: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(apiUrl(relativePath), {
    headers: { Accept: 'application/json' },
    signal,
  });

  if (!res.ok) {
    let code = 'HTTP_ERROR';
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string; message?: string };
      if (data.error) code = data.error;
      if (data.message) message = data.message;
    } catch {
      // Ignore non-JSON error bodies
    }
    throw new ApiError(res.status, code, message);
  }

  return (await res.json()) as T;
}

export function fetchCapabilities(signal?: AbortSignal): Promise<ServerCapabilities> {
  return fetchJson<ServerCapabilities>('api/capabilities', signal);
}

export function fetchRoots(signal?: AbortSignal, refresh = false): Promise<RootsResponse> {
  return fetchJson<RootsResponse>(refresh ? 'api/roots?refresh=1' : 'api/roots', signal);
}

export function fetchBrowse(
  params: {
    root: string;
    path: string;
    showHidden?: boolean;
    videosOnly?: boolean;
  },
  signal?: AbortSignal,
): Promise<BrowseResponse> {
  const qs = new URLSearchParams();
  qs.set('root', params.root);
  if (params.path) qs.set('path', params.path);
  if (params.showHidden) qs.set('showHidden', '1');
  if (params.videosOnly) qs.set('videosOnly', '1');
  return fetchJson<BrowseResponse>(`api/browse?${qs.toString()}`, signal);
}

export function fetchProbe(
  root: string,
  filePath: string,
  signal?: AbortSignal,
): Promise<ProbeResponse> {
  const qs = new URLSearchParams();
  qs.set('root', root);
  qs.set('path', filePath);
  return fetchJson<ProbeResponse>(`api/probe?${qs.toString()}`, signal);
}

export function buildStreamUrl(
  root: string,
  filePath: string,
  compat: 'none' | 'hvc1' = 'none',
  cacheVersion?: string,
): string {
  const qs = new URLSearchParams();
  qs.set('root', root);
  qs.set('path', filePath);
  if (compat === 'hvc1') {
    qs.set('compat', 'hvc1');
  }
  // Version the media URL by size + mtime so a long-lived HTTP cache is
  // invalidated as soon as the file on disk changes.
  if (cacheVersion) {
    qs.set('v', cacheVersion);
  }
  return apiUrl(`api/stream?${qs.toString()}`);
}

export function buildSubtitleUrl(root: string, filePath: string): string {
  const qs = new URLSearchParams();
  qs.set('root', root);
  qs.set('path', filePath);
  return apiUrl(`api/subtitle?${qs.toString()}`);
}
