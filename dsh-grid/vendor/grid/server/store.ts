import { promises as fs } from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import os from 'node:os';
import crypto from 'node:crypto';
import type {
  AutoproxyInstance,
  AutoproxyInstanceView,
  Device,
  GatewaysocksInstance,
  GatewaysocksInstanceView,
  Inventory,
  StunnelInstance,
  StunnelInstanceView,
} from '../shared/types';

interface Database {
  version: 3;
  devices: Device[];
  autoproxyInstances: AutoproxyInstance[];
  gatewaysocksInstances: GatewaysocksInstance[];
  stunnelInstances: StunnelInstance[];
}

/**
 * The standalone app keeps its inventory next to its working directory. As a
 * DSH plugin there is no project directory, so the file lives under the DSH
 * home and `GRID_DATA_DIR` still wins for an explicit override.
 */
const DATA_DIR = process.env.GRID_DATA_DIR
  ? path.resolve(process.env.GRID_DATA_DIR)
  : path.join(process.env.DSH_HOME ?? path.join(os.homedir(), '.dsh'), 'dsh-grid');
const DB_FILE = path.join(DATA_DIR, 'db.json');

let db: Database | null = null;
let loadPromise: Promise<Database> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

export class StoreError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string>;
  usedBy?: string[];

  constructor(
    status: number,
    code: string,
    message: string,
    extra?: { fields?: Record<string, string>; usedBy?: string[] }
  ) {
    super(message);
    this.name = 'StoreError';
    this.status = status;
    this.code = code;
    this.fields = extra?.fields;
    this.usedBy = extra?.usedBy;
  }
}

function emptyDatabase(): Database {
  return {
    version: 3,
    devices: [],
    autoproxyInstances: [],
    gatewaysocksInstances: [],
    stunnelInstances: [],
  };
}

async function persist(next: Database): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = path.join(DATA_DIR, `.db-${process.pid}-${Date.now()}.json`);
  await fs.writeFile(tmp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  await fs.rename(tmp, DB_FILE);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Accepts v1/v2 inventories from before STunnel was added. */
function migrateDatabase(value: unknown): { database: Database; migrated: boolean } {
  if (!isRecord(value)) {
    throw new Error(`${DB_FILE} is not a JSON object`);
  }

  if (value.version === 1) {
    if (!Array.isArray(value.devices) || !Array.isArray(value.autoproxyInstances)) {
      throw new Error(`${DB_FILE} has an unsupported shape`);
    }
    return {
      database: {
        version: 3,
        devices: value.devices as Device[],
        autoproxyInstances: value.autoproxyInstances as AutoproxyInstance[],
        gatewaysocksInstances: [],
        stunnelInstances: [],
      },
      migrated: true,
    };
  }

  if (value.version === 2) {
    if (
      !Array.isArray(value.devices) ||
      !Array.isArray(value.autoproxyInstances) ||
      !Array.isArray(value.gatewaysocksInstances)
    ) {
      throw new Error(`${DB_FILE} has an unsupported shape`);
    }
    return {
      database: {
        version: 3,
        devices: value.devices as Device[],
        autoproxyInstances: value.autoproxyInstances as AutoproxyInstance[],
        gatewaysocksInstances: value.gatewaysocksInstances as GatewaysocksInstance[],
        stunnelInstances: [],
      },
      migrated: true,
    };
  }

  if (value.version === 3) {
    if (
      !Array.isArray(value.devices) ||
      !Array.isArray(value.autoproxyInstances) ||
      !Array.isArray(value.gatewaysocksInstances) ||
      !Array.isArray(value.stunnelInstances)
    ) {
      throw new Error(`${DB_FILE} has an unsupported shape`);
    }
    return { database: value as unknown as Database, migrated: false };
  }

  throw new Error(`${DB_FILE} has an unsupported shape`);
}

async function load(): Promise<Database> {
  if (db) return db;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    try {
      const raw = await fs.readFile(DB_FILE, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      const { database, migrated } = migrateDatabase(parsed);
      db = database;
      if (migrated) await persist(database);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        db = emptyDatabase();
        await persist(db);
      } else {
        throw error;
      }
    }
    return db;
  })();
  return loadPromise;
}

function enqueueWrite<T>(fn: (current: Database) => Promise<T>): Promise<T> {
  const run = writeQueue.then(async () => {
    const current = await load();
    return fn(current);
  });
  writeQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function commit(next: Database): Promise<void> {
  await persist(next);
  db = next;
}

function now(): string {
  return new Date().toISOString();
}

function hostForUrl(ip: string): string {
  return ip.includes(':') ? `[${ip}]` : ip;
}

export function endpointFor(device: Device, port: number): string {
  return `http://${hostForUrl(device.ip)}:${port}`;
}

function deviceView(device: Device): Device {
  return { ...device };
}

function instanceView(instance: AutoproxyInstance, device: Device): AutoproxyInstanceView {
  return {
    ...instance,
    device: deviceView(device),
    endpoint: endpointFor(device, instance.port),
  };
}

function gatewaysocksInstanceView(
  instance: GatewaysocksInstance,
  device: Device
): GatewaysocksInstanceView {
  return {
    ...instance,
    device: deviceView(device),
    endpoint: endpointFor(device, instance.port),
  };
}

function stunnelInstanceView(instance: StunnelInstance, device: Device): StunnelInstanceView {
  return {
    ...instance,
    device: deviceView(device),
    endpoint: endpointFor(device, instance.port),
  };
}

function normalizeInstanceName(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') {
    throw new StoreError(422, 'validation_error', '实例名称必须是字符串', {
      fields: { name: '实例名称必须是字符串' },
    });
  }
  const name = value.trim();
  if (!name) return undefined;
  if (name.length > 64) {
    throw new StoreError(422, 'validation_error', '实例名称不能超过 64 个字符', {
      fields: { name: '实例名称不能超过 64 个字符' },
    });
  }
  return name;
}

function assertDevicePortFree(
  instances: Array<{ id: string; deviceId: string; port: number }>,
  deviceId: string,
  port: number,
  code: string,
  label: string,
  ignoreId?: string
): void {
  const conflict = instances.find(
    (instance) =>
      instance.id !== ignoreId && instance.deviceId === deviceId && instance.port === port
  );
  if (conflict) {
    throw new StoreError(409, code, `该设备上已有使用相同端口的 ${label} 实例`, {
      fields: { port: `该端口已被本设备上的另一个 ${label} 实例使用` },
    });
  }
}

function assertDeviceNameFree(
  instances: Array<{ id: string; deviceId: string; name?: string }>,
  deviceId: string,
  name: string | undefined,
  code: string,
  label: string,
  ignoreId?: string
): void {
  if (!name) return;
  const normalized = name.toLowerCase();
  const conflict = instances.find(
    (instance) =>
      instance.id !== ignoreId &&
      instance.deviceId === deviceId &&
      instance.name?.trim().toLowerCase() === normalized
  );
  if (conflict) {
    throw new StoreError(409, code, `该设备上已有同名 ${label} 实例`, {
      fields: { name: `该设备上已有同名 ${label} 实例` },
    });
  }
}

function validateDeviceFields(
  current: Database,
  input: { name?: unknown; ip?: unknown },
  ignoreId?: string
): { name: string; ip: string } {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const ip = typeof input.ip === 'string' ? input.ip.trim() : '';
  const fields: Record<string, string> = {};

  if (!name) fields.name = '设备名称不能为空';
  else if (name.length > 64) fields.name = '设备名称不能超过 64 个字符';
  else if (
    current.devices.some(
      (device) => device.id !== ignoreId && device.name.toLowerCase() === name.toLowerCase()
    )
  ) {
    fields.name = '已存在同名设备';
  }

  if (!ip) fields.ip = 'IP 地址不能为空';
  else if (!net.isIP(ip)) fields.ip = '请输入有效的 IPv4 或 IPv6 地址';
  else if (current.devices.some((device) => device.id !== ignoreId && device.ip === ip)) {
    fields.ip = '该 IP 已被其他设备使用';
  }

  if (Object.keys(fields).length > 0) {
    throw new StoreError(422, 'validation_error', '设备信息校验失败', { fields });
  }
  return { name, ip };
}

function validatePort(value: unknown): number {
  const port = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new StoreError(422, 'validation_error', '端口必须是 1–65535 的整数', {
      fields: { port: '端口必须是 1–65535 的整数' },
    });
  }
  return port;
}

export async function getInventory(): Promise<Inventory> {
  const current = await load();
  const devices = [...current.devices].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const autoproxyInstances = [...current.autoproxyInstances]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((instance) => {
      const device = devices.find((item) => item.id === instance.deviceId);
      if (!device) {
        throw new Error(`AutoProxy instance ${instance.id} references a missing device`);
      }
      return instanceView(instance, device);
    });

  const gatewaysocksInstances = [...current.gatewaysocksInstances]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((instance) => {
      const device = devices.find((item) => item.id === instance.deviceId);
      if (!device) {
        throw new Error(`Gatewaysocks instance ${instance.id} references a missing device`);
      }
      return gatewaysocksInstanceView(instance, device);
    });

  const stunnelInstances = [...current.stunnelInstances]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((instance) => {
      const device = devices.find((item) => item.id === instance.deviceId);
      if (!device) {
        throw new Error(`STunnel instance ${instance.id} references a missing device`);
      }
      return stunnelInstanceView(instance, device);
    });

  return { devices, autoproxyInstances, gatewaysocksInstances, stunnelInstances };
}

export async function getAutoproxyInstance(id: string): Promise<AutoproxyInstanceView> {
  const inventory = await getInventory();
  const instance = inventory.autoproxyInstances.find((item) => item.id === id);
  if (!instance) {
    throw new StoreError(404, 'not_found', 'AutoProxy 实例不存在');
  }
  return instance;
}

export async function getGatewaysocksInstance(id: string): Promise<GatewaysocksInstanceView> {
  const inventory = await getInventory();
  const instance = inventory.gatewaysocksInstances.find((item) => item.id === id);
  if (!instance) {
    throw new StoreError(404, 'not_found', 'Gatewaysocks 实例不存在');
  }
  return instance;
}

export async function getStunnelInstance(id: string): Promise<StunnelInstanceView> {
  const inventory = await getInventory();
  const instance = inventory.stunnelInstances.find((item) => item.id === id);
  if (!instance) {
    throw new StoreError(404, 'not_found', 'STunnel 实例不存在');
  }
  return instance;
}

export async function createDevice(input: { name?: unknown; ip?: unknown }): Promise<Device> {
  return enqueueWrite(async (current) => {
    const fields = validateDeviceFields(current, input);
    const nowText = now();
    const device: Device = {
      id: `dev_${crypto.randomUUID()}`,
      ...fields,
      createdAt: nowText,
      updatedAt: nowText,
    };
    const next = { ...current, devices: [...current.devices, device] };
    await commit(next);
    return device;
  });
}

export async function updateDevice(
  id: string,
  input: { name?: unknown; ip?: unknown }
): Promise<Device> {
  return enqueueWrite(async (current) => {
    const existing = current.devices.find((device) => device.id === id);
    if (!existing) throw new StoreError(404, 'not_found', '设备不存在');
    const fields = validateDeviceFields(current, input, id);
    const updated: Device = { ...existing, ...fields, updatedAt: now() };
    const next = {
      ...current,
      devices: current.devices.map((device) => (device.id === id ? updated : device)),
    };
    await commit(next);
    return updated;
  });
}

export async function deleteDevice(id: string): Promise<void> {
  await enqueueWrite(async (current) => {
    const existing = current.devices.find((device) => device.id === id);
    if (!existing) throw new StoreError(404, 'not_found', '设备不存在');
    const usedBy = [
      ...current.autoproxyInstances
        .filter((instance) => instance.deviceId === id)
        .map((instance) => instance.id),
      ...current.gatewaysocksInstances
        .filter((instance) => instance.deviceId === id)
        .map((instance) => instance.id),
      ...current.stunnelInstances
        .filter((instance) => instance.deviceId === id)
        .map((instance) => instance.id),
    ];
    if (usedBy.length > 0) {
      throw new StoreError(
        409,
        'device_in_use',
        '该设备仍被服务实例使用，请先删除对应实例',
        { usedBy }
      );
    }
    const next = {
      ...current,
      devices: current.devices.filter((device) => device.id !== id),
    };
    await commit(next);
  });
}

export async function createAutoproxyInstance(input: {
  deviceId?: unknown;
  port?: unknown;
}): Promise<AutoproxyInstanceView> {
  return enqueueWrite(async (current) => {
    const deviceId = typeof input.deviceId === 'string' ? input.deviceId : '';
    const device = current.devices.find((item) => item.id === deviceId);
    if (!device) {
      throw new StoreError(422, 'validation_error', '请选择一台已添加的设备', {
        fields: { deviceId: '请选择一台已添加的设备' },
      });
    }
    if (current.autoproxyInstances.some((instance) => instance.deviceId === deviceId)) {
      throw new StoreError(409, 'instance_exists', '该设备已经添加过 AutoProxy 实例', {
        usedBy: current.autoproxyInstances
          .filter((instance) => instance.deviceId === deviceId)
          .map((instance) => instance.id),
      });
    }
    const port = validatePort(input.port);
    const nowText = now();
    const instance: AutoproxyInstance = {
      id: `ap_${crypto.randomUUID()}`,
      deviceId,
      port,
      createdAt: nowText,
      updatedAt: nowText,
    };
    const next = {
      ...current,
      autoproxyInstances: [...current.autoproxyInstances, instance],
    };
    await commit(next);
    return instanceView(instance, device);
  });
}

export async function updateAutoproxyInstance(
  id: string,
  input: { deviceId?: unknown; port?: unknown }
): Promise<AutoproxyInstanceView> {
  return enqueueWrite(async (current) => {
    const existing = current.autoproxyInstances.find((instance) => instance.id === id);
    if (!existing) throw new StoreError(404, 'not_found', 'AutoProxy 实例不存在');

    const deviceId =
      typeof input.deviceId === 'string' && input.deviceId ? input.deviceId : existing.deviceId;
    const device = current.devices.find((item) => item.id === deviceId);
    if (!device) {
      throw new StoreError(422, 'validation_error', '请选择一台已添加的设备', {
        fields: { deviceId: '请选择一台已添加的设备' },
      });
    }
    if (
      current.autoproxyInstances.some(
        (instance) => instance.id !== id && instance.deviceId === deviceId
      )
    ) {
      throw new StoreError(409, 'instance_exists', '该设备已经添加过 AutoProxy 实例');
    }
    const port = input.port === undefined ? existing.port : validatePort(input.port);
    const updated: AutoproxyInstance = {
      ...existing,
      deviceId,
      port,
      updatedAt: now(),
    };
    const next = {
      ...current,
      autoproxyInstances: current.autoproxyInstances.map((instance) =>
        instance.id === id ? updated : instance
      ),
    };
    await commit(next);
    return instanceView(updated, device);
  });
}

export async function deleteAutoproxyInstance(id: string): Promise<void> {
  await enqueueWrite(async (current) => {
    const existing = current.autoproxyInstances.find((instance) => instance.id === id);
    if (!existing) throw new StoreError(404, 'not_found', 'AutoProxy 实例不存在');
    const next = {
      ...current,
      autoproxyInstances: current.autoproxyInstances.filter((instance) => instance.id !== id),
    };
    await commit(next);
  });
}

export async function createGatewaysocksInstance(input: {
  deviceId?: unknown;
  name?: unknown;
  port?: unknown;
}): Promise<GatewaysocksInstanceView> {
  return enqueueWrite(async (current) => {
    const deviceId = typeof input.deviceId === 'string' ? input.deviceId : '';
    const device = current.devices.find((item) => item.id === deviceId);
    if (!device) {
      throw new StoreError(422, 'validation_error', '请选择一台已添加的设备', {
        fields: { deviceId: '请选择一台已添加的设备' },
      });
    }

    const port = validatePort(input.port);
    assertDevicePortFree(
      current.gatewaysocksInstances,
      deviceId,
      port,
      'gatewaysocks_instance_exists',
      'Gatewaysocks'
    );
    const name = normalizeInstanceName(input.name);
    assertDeviceNameFree(
      current.gatewaysocksInstances,
      deviceId,
      name,
      'gatewaysocks_instance_exists',
      'Gatewaysocks'
    );
    const nowText = now();
    const instance: GatewaysocksInstance = {
      id: `gs_${crypto.randomUUID()}`,
      deviceId,
      ...(name ? { name } : {}),
      port,
      createdAt: nowText,
      updatedAt: nowText,
    };
    const next = {
      ...current,
      gatewaysocksInstances: [...current.gatewaysocksInstances, instance],
    };
    await commit(next);
    return gatewaysocksInstanceView(instance, device);
  });
}

export async function updateGatewaysocksInstance(
  id: string,
  input: { deviceId?: unknown; name?: unknown; port?: unknown }
): Promise<GatewaysocksInstanceView> {
  return enqueueWrite(async (current) => {
    const existing = current.gatewaysocksInstances.find((instance) => instance.id === id);
    if (!existing) throw new StoreError(404, 'not_found', 'Gatewaysocks 实例不存在');

    const deviceId =
      typeof input.deviceId === 'string' && input.deviceId ? input.deviceId : existing.deviceId;
    const device = current.devices.find((item) => item.id === deviceId);
    if (!device) {
      throw new StoreError(422, 'validation_error', '请选择一台已添加的设备', {
        fields: { deviceId: '请选择一台已添加的设备' },
      });
    }

    const port = input.port === undefined ? existing.port : validatePort(input.port);
    assertDevicePortFree(
      current.gatewaysocksInstances,
      deviceId,
      port,
      'gatewaysocks_instance_exists',
      'Gatewaysocks',
      id
    );
    const name = input.name === undefined ? existing.name : normalizeInstanceName(input.name);
    assertDeviceNameFree(
      current.gatewaysocksInstances,
      deviceId,
      name,
      'gatewaysocks_instance_exists',
      'Gatewaysocks',
      id
    );

    const updated: GatewaysocksInstance = {
      ...existing,
      deviceId,
      port,
      updatedAt: now(),
    };
    if (name) updated.name = name;
    else delete updated.name;

    const next = {
      ...current,
      gatewaysocksInstances: current.gatewaysocksInstances.map((instance) =>
        instance.id === id ? updated : instance
      ),
    };
    await commit(next);
    return gatewaysocksInstanceView(updated, device);
  });
}

export async function deleteGatewaysocksInstance(id: string): Promise<void> {
  await enqueueWrite(async (current) => {
    const existing = current.gatewaysocksInstances.find((instance) => instance.id === id);
    if (!existing) throw new StoreError(404, 'not_found', 'Gatewaysocks 实例不存在');
    const next = {
      ...current,
      gatewaysocksInstances: current.gatewaysocksInstances.filter(
        (instance) => instance.id !== id
      ),
    };
    await commit(next);
  });
}

export async function createStunnelInstance(input: {
  deviceId?: unknown;
  name?: unknown;
  port?: unknown;
}): Promise<StunnelInstanceView> {
  return enqueueWrite(async (current) => {
    const deviceId = typeof input.deviceId === 'string' ? input.deviceId : '';
    const device = current.devices.find((item) => item.id === deviceId);
    if (!device) {
      throw new StoreError(422, 'validation_error', '请选择一台已添加的设备', {
        fields: { deviceId: '请选择一台已添加的设备' },
      });
    }

    const port = validatePort(input.port);
    assertDevicePortFree(
      current.stunnelInstances,
      deviceId,
      port,
      'stunnel_instance_exists',
      'STunnel'
    );
    const name = normalizeInstanceName(input.name);
    assertDeviceNameFree(
      current.stunnelInstances,
      deviceId,
      name,
      'stunnel_instance_exists',
      'STunnel'
    );
    const nowText = now();
    const instance: StunnelInstance = {
      id: `st_${crypto.randomUUID()}`,
      deviceId,
      ...(name ? { name } : {}),
      port,
      createdAt: nowText,
      updatedAt: nowText,
    };
    const next = {
      ...current,
      stunnelInstances: [...current.stunnelInstances, instance],
    };
    await commit(next);
    return stunnelInstanceView(instance, device);
  });
}

export async function updateStunnelInstance(
  id: string,
  input: { deviceId?: unknown; name?: unknown; port?: unknown }
): Promise<StunnelInstanceView> {
  return enqueueWrite(async (current) => {
    const existing = current.stunnelInstances.find((instance) => instance.id === id);
    if (!existing) throw new StoreError(404, 'not_found', 'STunnel 实例不存在');

    const deviceId =
      typeof input.deviceId === 'string' && input.deviceId ? input.deviceId : existing.deviceId;
    const device = current.devices.find((item) => item.id === deviceId);
    if (!device) {
      throw new StoreError(422, 'validation_error', '请选择一台已添加的设备', {
        fields: { deviceId: '请选择一台已添加的设备' },
      });
    }

    const port = input.port === undefined ? existing.port : validatePort(input.port);
    assertDevicePortFree(
      current.stunnelInstances,
      deviceId,
      port,
      'stunnel_instance_exists',
      'STunnel',
      id
    );
    const name = input.name === undefined ? existing.name : normalizeInstanceName(input.name);
    assertDeviceNameFree(
      current.stunnelInstances,
      deviceId,
      name,
      'stunnel_instance_exists',
      'STunnel',
      id
    );

    const updated: StunnelInstance = {
      ...existing,
      deviceId,
      port,
      updatedAt: now(),
    };
    if (name) updated.name = name;
    else delete updated.name;

    const next = {
      ...current,
      stunnelInstances: current.stunnelInstances.map((instance) =>
        instance.id === id ? updated : instance
      ),
    };
    await commit(next);
    return stunnelInstanceView(updated, device);
  });
}

export async function deleteStunnelInstance(id: string): Promise<void> {
  await enqueueWrite(async (current) => {
    const existing = current.stunnelInstances.find((instance) => instance.id === id);
    if (!existing) throw new StoreError(404, 'not_found', 'STunnel 实例不存在');
    const next = {
      ...current,
      stunnelInstances: current.stunnelInstances.filter((instance) => instance.id !== id),
    };
    await commit(next);
  });
}

export function getDataFile(): string {
  return DB_FILE;
}
