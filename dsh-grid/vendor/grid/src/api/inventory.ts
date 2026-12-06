import type {
  AutoproxyInstanceView,
  Device,
  GatewaysocksInstanceView,
  Inventory,
  StunnelInstanceView,
} from '../../shared/types';
import { jsonBody, requestJson } from './http';

export async function getInventory(): Promise<Inventory> {
  return requestJson<Inventory>('/api/inventory');
}

export async function createDevice(input: { name: string; ip: string }): Promise<Device> {
  const result = await requestJson<{ device: Device }>('/api/devices', {
    method: 'POST',
    ...jsonBody(input),
  });
  return result.device;
}

export async function updateDevice(
  id: string,
  input: { name: string; ip: string }
): Promise<Device> {
  const result = await requestJson<{ device: Device }>(`/api/devices/${encodeURIComponent(id)}`, {
    method: 'PUT',
    ...jsonBody(input),
  });
  return result.device;
}

export async function deleteDevice(id: string): Promise<void> {
  await requestJson<void>(`/api/devices/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function createAutoproxyInstance(input: {
  deviceId: string;
  port: number;
}): Promise<AutoproxyInstanceView> {
  const result = await requestJson<{ instance: AutoproxyInstanceView }>(
    '/api/autoproxy/instances',
    { method: 'POST', ...jsonBody(input) }
  );
  return result.instance;
}

export async function updateAutoproxyInstance(
  id: string,
  input: { deviceId: string; port: number }
): Promise<AutoproxyInstanceView> {
  const result = await requestJson<{ instance: AutoproxyInstanceView }>(
    `/api/autoproxy/instances/${encodeURIComponent(id)}`,
    { method: 'PUT', ...jsonBody(input) }
  );
  return result.instance;
}

export async function deleteAutoproxyInstance(id: string): Promise<void> {
  await requestJson<void>(`/api/autoproxy/instances/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function createGatewaysocksInstance(input: {
  deviceId: string;
  name?: string;
  port: number;
}): Promise<GatewaysocksInstanceView> {
  const result = await requestJson<{ instance: GatewaysocksInstanceView }>(
    '/api/gatewaysocks/instances',
    { method: 'POST', ...jsonBody(input) }
  );
  return result.instance;
}

export async function updateGatewaysocksInstance(
  id: string,
  input: { deviceId: string; name?: string; port: number }
): Promise<GatewaysocksInstanceView> {
  const result = await requestJson<{ instance: GatewaysocksInstanceView }>(
    `/api/gatewaysocks/instances/${encodeURIComponent(id)}`,
    { method: 'PUT', ...jsonBody(input) }
  );
  return result.instance;
}

export async function deleteGatewaysocksInstance(id: string): Promise<void> {
  await requestJson<void>(`/api/gatewaysocks/instances/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function createStunnelInstance(input: {
  deviceId: string;
  name?: string;
  port: number;
}): Promise<StunnelInstanceView> {
  const result = await requestJson<{ instance: StunnelInstanceView }>('/api/stunnel/instances', {
    method: 'POST',
    ...jsonBody(input),
  });
  return result.instance;
}

export async function updateStunnelInstance(
  id: string,
  input: { deviceId: string; name?: string; port: number }
): Promise<StunnelInstanceView> {
  const result = await requestJson<{ instance: StunnelInstanceView }>(
    `/api/stunnel/instances/${encodeURIComponent(id)}`,
    { method: 'PUT', ...jsonBody(input) }
  );
  return result.instance;
}

export async function deleteStunnelInstance(id: string): Promise<void> {
  await requestJson<void>(`/api/stunnel/instances/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
