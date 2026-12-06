import type { StunnelMeta, StunnelStatus } from '../../shared/types';
import { requestJson } from './http';

function base(instanceId: string): string {
  return `/api/stunnel/instances/${encodeURIComponent(instanceId)}`;
}

export async function getStunnelMeta(instanceId: string): Promise<StunnelMeta> {
  return requestJson<StunnelMeta>(`${base(instanceId)}/meta`);
}

export async function getStunnelStatus(instanceId: string): Promise<StunnelStatus> {
  return requestJson<StunnelStatus>(`${base(instanceId)}/status`);
}
