import { useQueries, useQuery } from '@tanstack/react-query';
import type {
  AutoproxyInstanceView,
  GatewaysocksInstanceView,
  StunnelInstanceView,
} from '../../shared/types';
import {
  getDomainSets,
  getHosts,
  getMeta,
  getMmdbSets,
  getRules,
  getStaticConfig,
  getStatus,
} from '../api/autoproxy';
import {
  getGatewaysocksMeta,
  getGatewaysocksNetstat,
  getGatewaysocksTcp,
  getGatewaysocksUdp,
} from '../api/gatewaysocks';
import { getStunnelMeta, getStunnelStatus } from '../api/stunnel';
import { getInventory } from '../api/inventory';

export const qk = {
  inventory: () => ['inventory'] as const,
  status: (id: string) => ['autoproxy', id, 'status'] as const,
  meta: (id: string) => ['autoproxy', id, 'meta'] as const,
  rules: (id: string) => ['autoproxy', id, 'rules'] as const,
  domainSets: (id: string) => ['autoproxy', id, 'domain-sets'] as const,
  entries: (id: string, name: string, prefix: string) =>
    ['autoproxy', id, 'entries', name, prefix] as const,
  hosts: (id: string) => ['autoproxy', id, 'hosts'] as const,
  mmdb: (id: string) => ['autoproxy', id, 'mmdb'] as const,
  staticConfig: (id: string) => ['autoproxy', id, 'static-config'] as const,
  gatewaysocksMeta: (id: string) => ['gatewaysocks', id, 'meta'] as const,
  gatewaysocksNetstat: (id: string) => ['gatewaysocks', id, 'netstat'] as const,
  gatewaysocksTcp: (id: string) => ['gatewaysocks', id, 'netstat', 'tcp'] as const,
  gatewaysocksUdp: (id: string) => ['gatewaysocks', id, 'netstat', 'udp'] as const,
  stunnelMeta: (id: string) => ['stunnel', id, 'meta'] as const,
  stunnelStatus: (id: string) => ['stunnel', id, 'status'] as const,
};

export function useInventory() {
  return useQuery({
    queryKey: qk.inventory(),
    queryFn: getInventory,
    staleTime: 5_000,
  });
}

export function useStatus(instanceId: string | null) {
  return useQuery({
    queryKey: qk.status(instanceId ?? 'none'),
    queryFn: () => getStatus(instanceId as string),
    enabled: Boolean(instanceId),
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    retry: 0,
  });
}

export function useStatuses(instances: AutoproxyInstanceView[]) {
  return useQueries({
    queries: instances.map((instance) => ({
      queryKey: qk.status(instance.id),
      queryFn: () => getStatus(instance.id),
      staleTime: 15_000,
      refetchInterval: 30_000,
      refetchIntervalInBackground: false,
      retry: 0,
    })),
  });
}

export function useMeta(instanceId: string | null) {
  return useQuery({
    queryKey: qk.meta(instanceId ?? 'none'),
    queryFn: () => getMeta(instanceId as string),
    enabled: Boolean(instanceId),
    staleTime: 10 * 60_000,
    retry: 0,
  });
}

export function useRules(instanceId: string | null) {
  return useQuery({
    queryKey: qk.rules(instanceId ?? 'none'),
    queryFn: () => getRules(instanceId as string),
    enabled: Boolean(instanceId),
    staleTime: 0,
    refetchOnMount: 'always',
    retry: 0,
  });
}

export function useDomainSets(instanceId: string | null) {
  return useQuery({
    queryKey: qk.domainSets(instanceId ?? 'none'),
    queryFn: () => getDomainSets(instanceId as string),
    enabled: Boolean(instanceId),
    staleTime: 0,
    refetchOnMount: 'always',
    retry: 0,
  });
}

export function useHosts(instanceId: string | null) {
  return useQuery({
    queryKey: qk.hosts(instanceId ?? 'none'),
    queryFn: () => getHosts(instanceId as string),
    enabled: Boolean(instanceId),
    staleTime: 0,
    refetchOnMount: 'always',
    retry: 0,
  });
}

export function useMmdbSets(instanceId: string | null) {
  return useQuery({
    queryKey: qk.mmdb(instanceId ?? 'none'),
    queryFn: () => getMmdbSets(instanceId as string),
    enabled: Boolean(instanceId),
    staleTime: 0,
    refetchOnMount: 'always',
    retry: 0,
  });
}

export function useStaticConfig(instanceId: string | null) {
  return useQuery({
    queryKey: qk.staticConfig(instanceId ?? 'none'),
    queryFn: () => getStaticConfig(instanceId as string),
    enabled: Boolean(instanceId),
    staleTime: 60_000,
    retry: 0,
  });
}

export function useGatewaysocksMetas(instances: GatewaysocksInstanceView[]) {
  return useQueries({
    queries: instances.map((instance) => ({
      queryKey: qk.gatewaysocksMeta(instance.id),
      queryFn: () => getGatewaysocksMeta(instance.id),
      staleTime: 15_000,
      refetchInterval: 30_000,
      refetchIntervalInBackground: false,
      retry: 0,
    })),
  });
}

export function useGatewaysocksMeta(instanceId: string | null) {
  return useQuery({
    queryKey: qk.gatewaysocksMeta(instanceId ?? 'none'),
    queryFn: () => getGatewaysocksMeta(instanceId as string),
    enabled: Boolean(instanceId),
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    retry: 0,
  });
}

export function useGatewaysocksNetstat(instanceId: string | null, enabled = true) {
  return useQuery({
    queryKey: qk.gatewaysocksNetstat(instanceId ?? 'none'),
    queryFn: () => getGatewaysocksNetstat(instanceId as string),
    enabled: Boolean(instanceId) && enabled,
    staleTime: 5_000,
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
    retry: 0,
  });
}

export function useGatewaysocksTcp(instanceId: string | null, enabled = true) {
  return useQuery({
    queryKey: qk.gatewaysocksTcp(instanceId ?? 'none'),
    queryFn: () => getGatewaysocksTcp(instanceId as string),
    enabled: Boolean(instanceId) && enabled,
    staleTime: 5_000,
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
    retry: 0,
  });
}

export function useGatewaysocksUdp(instanceId: string | null, enabled = true) {
  return useQuery({
    queryKey: qk.gatewaysocksUdp(instanceId ?? 'none'),
    queryFn: () => getGatewaysocksUdp(instanceId as string),
    enabled: Boolean(instanceId) && enabled,
    staleTime: 5_000,
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
    retry: 0,
  });
}

export function useStunnelMetas(instances: StunnelInstanceView[]) {
  return useQueries({
    queries: instances.map((instance) => ({
      queryKey: qk.stunnelMeta(instance.id),
      queryFn: () => getStunnelMeta(instance.id),
      staleTime: 15_000,
      refetchInterval: 30_000,
      refetchIntervalInBackground: false,
      retry: 0,
    })),
  });
}

export function useStunnelMeta(instanceId: string | null) {
  return useQuery({
    queryKey: qk.stunnelMeta(instanceId ?? 'none'),
    queryFn: () => getStunnelMeta(instanceId as string),
    enabled: Boolean(instanceId),
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    retry: 0,
  });
}

export function useStunnelStatuses(instances: StunnelInstanceView[]) {
  return useQueries({
    queries: instances.map((instance) => ({
      queryKey: qk.stunnelStatus(instance.id),
      queryFn: () => getStunnelStatus(instance.id),
      staleTime: 5_000,
      refetchInterval: 10_000,
      refetchIntervalInBackground: false,
      retry: 0,
    })),
  });
}

export function useStunnelStatus(instanceId: string | null, enabled = true) {
  return useQuery({
    queryKey: qk.stunnelStatus(instanceId ?? 'none'),
    queryFn: () => getStunnelStatus(instanceId as string),
    enabled: Boolean(instanceId) && enabled,
    staleTime: 5_000,
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
    retry: 0,
  });
}

export function invalidateInstance(queryClient: import('@tanstack/react-query').QueryClient, instanceId: string) {
  return queryClient.invalidateQueries({ queryKey: ['autoproxy', instanceId] });
}
