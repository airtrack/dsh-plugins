import type { Problem } from '../../shared/types';

/**
 * The DSH Host half mounts the BFF under this prefix. The vendored app still
 * asks for `/api/...`; every relative URL is rewritten here.
 */
export const API_PREFIX = '/plugin-grid';

export function withApiPrefix(url: string): string {
  if (!url.startsWith('/api/')) return url;
  return `${API_PREFIX}${url}`;
}

export class ApiError extends Error {
  status: number;
  code: string;
  fields: Record<string, string>;
  revision?: number;
  usedBy?: string[];

  constructor(
    message: string,
    status: number,
    code: string,
    options?: {
      fields?: Record<string, string>;
      revision?: number;
      usedBy?: string[];
    }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = options?.fields ?? {};
    this.revision = options?.revision;
    this.usedBy = options?.usedBy;
  }
}

function normalizeFields(value: unknown): Record<string, string> {
  if (!value) return {};
  if (Array.isArray(value)) {
    const fields: Record<string, string> = {};
    for (const item of value) {
      if (item && typeof item === 'object') {
        const entry = item as { path?: unknown; message?: unknown };
        if (typeof entry.path === 'string') {
          fields[entry.path] = typeof entry.message === 'string' ? entry.message : '校验失败';
        }
      }
    }
    return fields;
  }
  if (typeof value === 'object') {
    const fields: Record<string, string> = {};
    for (const [key, message] of Object.entries(value as Record<string, unknown>)) {
      if (typeof message === 'string') fields[key] = message;
    }
    return fields;
  }
  return {};
}

export async function toApiError(response: Response): Promise<ApiError> {
  type ErrorPayload = Partial<Problem> & {
    message?: string;
    errors?: unknown;
    usedBy?: unknown;
  };
  let payload: ErrorPayload | null = null;
  const text = await response.text().catch(() => '');
  if (text) {
    try {
      payload = JSON.parse(text) as ErrorPayload;
    } catch {
      payload = null;
    }
  }

  const headerRevision = response.headers.get('x-config-revision');
  const revision =
    payload?.revision ?? (headerRevision ? Number(headerRevision) : undefined);
  const usedByRaw = payload?.usedBy ?? payload?.used_by;
  const usedBy = Array.isArray(usedByRaw)
    ? usedByRaw.filter((item): item is string => typeof item === 'string')
    : undefined;

  const message =
    payload?.message ||
    payload?.detail ||
    payload?.title ||
    (response.status === 0
      ? '无法连接控制台'
      : `请求失败（HTTP ${response.status}）`);

  return new ApiError(message, response.status, payload?.code ?? 'http_error', {
    fields: normalizeFields(payload?.errors),
    revision: Number.isFinite(revision) ? revision : undefined,
    usedBy,
  });
}

interface RequestJsonOptions {
  signal?: AbortSignal;
}

export async function requestJson<T>(
  url: string,
  init: RequestInit = {},
  options: RequestJsonOptions = {}
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(withApiPrefix(url), { ...init, signal: options.signal ?? init.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(
      '无法连接 Grid 插件服务，请重启 DSH 后重试。',
      0,
      'network_error'
    );
  }
  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function jsonBody(value: unknown): Pick<RequestInit, 'headers' | 'body'> {
  return {
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(value),
  };
}
