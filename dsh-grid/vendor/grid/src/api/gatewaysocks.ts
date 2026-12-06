import type {
  GatewaysocksMeta,
  GatewaysocksNetstat,
  GatewaysocksTcpEntry,
  GatewaysocksUdpEntry,
} from '../../shared/types';
import { requestJson } from './http';

function base(instanceId: string): string {
  return `/api/gatewaysocks/instances/${encodeURIComponent(instanceId)}`;
}

export async function getGatewaysocksMeta(instanceId: string): Promise<GatewaysocksMeta> {
  return requestJson<GatewaysocksMeta>(`${base(instanceId)}/meta`);
}

export async function getGatewaysocksNetstat(instanceId: string): Promise<GatewaysocksNetstat> {
  return requestJson<GatewaysocksNetstat>(`${base(instanceId)}/netstat`);
}

export async function getGatewaysocksTcp(
  instanceId: string
): Promise<GatewaysocksTcpEntry[]> {
  return requestJson<GatewaysocksTcpEntry[]>(`${base(instanceId)}/netstat/tcp`);
}

export async function getGatewaysocksUdp(
  instanceId: string
): Promise<GatewaysocksUdpEntry[]> {
  return requestJson<GatewaysocksUdpEntry[]>(`${base(instanceId)}/netstat/udp`);
}
