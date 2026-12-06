import type {
  BulkEntriesResult,
  Decision,
  DomainSetList,
  EntryPage,
  HostItem,
  HostsResponse,
  ImportResult,
  Meta,
  MmdbSetList,
  RuleInput,
  RuleItem,
  RuleList,
  StaticConfig,
  Status,
} from '../../shared/types';
import { API_PREFIX, ApiError, jsonBody, toApiError } from './http';

const proxyBase = (instanceId: string) =>
  `${API_PREFIX}/api/instances/${encodeURIComponent(instanceId)}/proxy`;

async function autoproxyJson<T>(
  instanceId: string,
  path: string,
  init: RequestInit = {}
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${proxyBase(instanceId)}${path}`, init);
  } catch {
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

function revisionHeaders(revision?: number): Record<string, string> {
  return revision === undefined ? {} : { 'if-match': `"rev-${revision}"` };
}

function jsonInit(method: string, body: unknown, revision?: number): RequestInit {
  return {
    method,
    headers: {
      ...jsonBody(body).headers,
      ...revisionHeaders(revision),
    },
    body: JSON.stringify(body),
  };
}

export function getStatus(instanceId: string): Promise<Status> {
  return autoproxyJson<Status>(instanceId, '/api/v1/status');
}

export function getMeta(instanceId: string): Promise<Meta> {
  return autoproxyJson<Meta>(instanceId, '/api/v1/meta');
}

export function getStaticConfig(instanceId: string): Promise<StaticConfig> {
  return autoproxyJson<StaticConfig>(instanceId, '/api/v1/static-config');
}

export function getRules(instanceId: string): Promise<RuleList> {
  return autoproxyJson<RuleList>(instanceId, '/api/v1/rules');
}

export function createRule(
  instanceId: string,
  input: RuleInput,
  revision?: number
): Promise<RuleItem> {
  return autoproxyJson<RuleItem>(instanceId, '/api/v1/rules', jsonInit('POST', input, revision));
}

export function updateRule(
  instanceId: string,
  id: string,
  input: RuleInput,
  revision?: number
): Promise<RuleItem> {
  return autoproxyJson<RuleItem>(
    instanceId,
    `/api/v1/rules/${encodeURIComponent(id)}`,
    jsonInit('PUT', input, revision)
  );
}

export function deleteRule(
  instanceId: string,
  id: string,
  revision?: number
): Promise<{ revision: number }> {
  return autoproxyJson<{ revision: number }>(
    instanceId,
    `/api/v1/rules/${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: revisionHeaders(revision) }
  );
}

export function reorderRules(
  instanceId: string,
  ids: string[],
  revision?: number
): Promise<RuleList> {
  return autoproxyJson<RuleList>(
    instanceId,
    '/api/v1/rules/reorder',
    jsonInit('POST', { ids }, revision)
  );
}

export function getDomainSets(instanceId: string): Promise<DomainSetList> {
  return autoproxyJson<DomainSetList>(instanceId, '/api/v1/domain-sets');
}

export function createDomainSet(
  instanceId: string,
  input: { name: string; description?: string },
  revision?: number
): Promise<{ revision: number; domain_set: DomainSetList['domain_sets'][number] }> {
  return autoproxyJson(
    instanceId,
    '/api/v1/domain-sets',
    jsonInit('POST', input, revision)
  );
}

export function updateDomainSet(
  instanceId: string,
  name: string,
  description: string | null,
  revision?: number
): Promise<{ revision: number; domain_set: DomainSetList['domain_sets'][number] }> {
  return autoproxyJson(
    instanceId,
    `/api/v1/domain-sets/${encodeURIComponent(name)}`,
    jsonInit('PUT', { description }, revision)
  );
}

export function deleteDomainSet(
  instanceId: string,
  name: string,
  revision?: number
): Promise<{ revision: number }> {
  return autoproxyJson(
    instanceId,
    `/api/v1/domain-sets/${encodeURIComponent(name)}`,
    { method: 'DELETE', headers: revisionHeaders(revision) }
  );
}

export function getEntries(
  instanceId: string,
  name: string,
  params: { prefix?: string; after?: string | null; limit?: number } = {}
): Promise<EntryPage> {
  const query = new URLSearchParams();
  if (params.prefix) query.set('prefix', params.prefix);
  if (params.after) query.set('after', params.after);
  if (params.limit) query.set('limit', String(params.limit));
  const suffix = query.size ? `?${query.toString()}` : '';
  return autoproxyJson<EntryPage>(
    instanceId,
    `/api/v1/domain-sets/${encodeURIComponent(name)}/entries${suffix}`
  );
}

export function addEntries(
  instanceId: string,
  name: string,
  domains: string[],
  revision?: number
): Promise<BulkEntriesResult> {
  return autoproxyJson<BulkEntriesResult>(
    instanceId,
    `/api/v1/domain-sets/${encodeURIComponent(name)}/entries`,
    jsonInit('POST', { add: domains.map((domain) => ({ domain })) }, revision)
  );
}

export function deleteEntry(
  instanceId: string,
  name: string,
  domain: string,
  revision?: number
): Promise<{ revision: number }> {
  return autoproxyJson(
    instanceId,
    `/api/v1/domain-sets/${encodeURIComponent(name)}/entries/${encodeURIComponent(domain)}`,
    { method: 'DELETE', headers: revisionHeaders(revision) }
  );
}

export function importDomains(
  instanceId: string,
  name: string,
  text: string,
  mode: 'append' | 'replace',
  strict: boolean,
  revision?: number
): Promise<ImportResult> {
  const query = new URLSearchParams({ mode, strict: String(strict) });
  return autoproxyJson<ImportResult>(
    instanceId,
    `/api/v1/domain-sets/${encodeURIComponent(name)}/import?${query.toString()}`,
    {
      method: 'POST',
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        ...revisionHeaders(revision),
      },
      body: text,
    }
  );
}

export function domainSetExportUrl(instanceId: string, name: string): string {
  return `${proxyBase(instanceId)}/api/v1/domain-sets/${encodeURIComponent(name)}/export`;
}

export function getHosts(instanceId: string): Promise<HostsResponse> {
  return autoproxyJson<HostsResponse>(instanceId, '/api/v1/hosts');
}

export function upsertHost(
  instanceId: string,
  domain: string,
  input: { ipv4?: string | null; ipv6?: string | null },
  revision?: number
): Promise<HostItem> {
  return autoproxyJson<HostItem>(
    instanceId,
    `/api/v1/hosts/${encodeURIComponent(domain)}`,
    jsonInit('PUT', input, revision)
  );
}

export function deleteHost(
  instanceId: string,
  domain: string,
  revision?: number
): Promise<{ revision: number }> {
  return autoproxyJson(
    instanceId,
    `/api/v1/hosts/${encodeURIComponent(domain)}`,
    { method: 'DELETE', headers: revisionHeaders(revision) }
  );
}

export function importHosts(
  instanceId: string,
  text: string,
  mode: 'append' | 'replace',
  strict: boolean,
  revision?: number
): Promise<ImportResult> {
  const query = new URLSearchParams({ mode, strict: String(strict) });
  return autoproxyJson<ImportResult>(
    instanceId,
    `/api/v1/hosts/import?${query.toString()}`,
    {
      method: 'POST',
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        ...revisionHeaders(revision),
      },
      body: text,
    }
  );
}

export function hostsExportUrl(instanceId: string): string {
  return `${proxyBase(instanceId)}/api/v1/hosts/export`;
}

export function getMmdbSets(instanceId: string): Promise<MmdbSetList> {
  return autoproxyJson<MmdbSetList>(instanceId, '/api/v1/mmdb-sets');
}

export async function uploadMmdb(
  instanceId: string,
  name: string,
  file: File,
  revision?: number
): Promise<{ revision: number; mmdb_set: MmdbSetList['mmdb_sets'][number] }> {
  return autoproxyJson(
    instanceId,
    `/api/v1/mmdb-sets/${encodeURIComponent(name)}/upload`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/octet-stream',
        ...revisionHeaders(revision),
      },
      body: file,
    }
  );
}

export function deleteMmdb(
  instanceId: string,
  name: string,
  revision?: number
): Promise<{ revision: number }> {
  return autoproxyJson(
    instanceId,
    `/api/v1/mmdb-sets/${encodeURIComponent(name)}`,
    { method: 'DELETE', headers: revisionHeaders(revision) }
  );
}

export function mmdbDownloadUrl(instanceId: string, name: string): string {
  return `${proxyBase(instanceId)}/api/v1/mmdb-sets/${encodeURIComponent(name)}/download`;
}

export function decide(
  instanceId: string,
  input: {
    target: string;
    transport: 'tcp' | 'dns' | 'udp';
    query_type?: 'A' | 'AAAA';
    ignore_cache?: boolean;
  }
): Promise<Decision> {
  return autoproxyJson<Decision>(instanceId, '/api/v1/decide', jsonInit('POST', input));
}
