import type { GatewaysocksInstanceView, GatewaysocksMeta } from '../../shared/types';

/** Short label for an instance: user name, then the gateway IP, then the port. */
export function gatewaysocksLabel(
  instance: GatewaysocksInstanceView,
  meta?: GatewaysocksMeta | null
): string {
  const name = instance.name?.trim();
  if (name) return name;
  if (meta?.gateway_ip) return meta.gateway_ip;
  return `端口 ${instance.port}`;
}

export function gatewaysocksFullLabel(
  instance: GatewaysocksInstanceView,
  meta?: GatewaysocksMeta | null
): string {
  return `${instance.device.name} · ${gatewaysocksLabel(instance, meta)}`;
}

const TCP_STATE_LABELS: Record<string, string> = {
  Listen: '监听中',
  SynRcvd: '同步已收到',
  Estab: '已建立',
  FinWait1: '关闭等待 1',
  FinWait2: '关闭等待 2',
  Closing: '关闭中',
  TimeWait: '等待关闭',
  CloseWait: '被动关闭',
  LastAck: '最后确认',
  Closed: '已关闭',
};

export function tcpStateLabel(state: string): string {
  return TCP_STATE_LABELS[state] ?? state;
}

const CONGESTION_STATE_LABELS: Record<string, string> = {
  SlowStart: '慢启动',
  Recovery: '恢复',
  CongestionAvoidance: '拥塞避免',
};

export function congestionStateLabel(state: string): string {
  return CONGESTION_STATE_LABELS[state] ?? state;
}

/** Keep BFF guidance in one sentence; only add the netstat hint for transport errors. */
export function gatewaysocksErrorText(message: string): string {
  const text = message.trim();
  const sentence = /[。！？.!?]$/.test(text) ? text : `${text}。`;
  if (sentence.includes('--netstat')) return sentence;
  if (!/无法连接 Gatewaysocks|连接 Gatewaysocks 超时|Gatewaysocks 返回 HTTP/.test(sentence)) {
    return sentence;
  }
  return `${sentence}请确认实例已启动，并且 --netstat 监听在 BFF 可访问的地址（默认只监听 127.0.0.1）。`;
}

/** Microseconds to a compact milliseconds label. */
export function formatRtt(microseconds: number): string {
  if (!Number.isFinite(microseconds) || microseconds < 0) return '—';
  const ms = microseconds / 1000;
  if (ms >= 100) return `${ms.toFixed(0)} ms`;
  if (ms >= 10) return `${ms.toFixed(1)} ms`;
  return `${ms.toFixed(2)} ms`;
}

/** First free netstat port on a device, starting at the gatewaysocks default. */
export function nextGatewaysocksPort(
  instances: GatewaysocksInstanceView[],
  deviceId: string,
  start = 3080
): number {
  const used = new Set(
    instances.filter((instance) => instance.deviceId === deviceId).map((instance) => instance.port)
  );
  for (let port = start; port <= 65535; port += 1) {
    if (!used.has(port)) return port;
  }
  return start;
}
