import type {
  StunnelCongestionControl,
  StunnelInstanceView,
  StunnelMeta,
  StunnelQuicConnectionState,
  StunnelReverseEntryState,
  StunnelRole,
  StunnelStatus,
  StunnelTunnelType,
} from '../../shared/types';
import { formatBytes } from './format';

export function stunnelRoleLabel(role: StunnelRole): string {
  return role === 'client' ? '客户端' : '服务端';
}

export function stunnelTunnelLabel(tunnel: StunnelTunnelType | string): string {
  if (tunnel === 'tlstcp') return 'TLS-TCP';
  if (tunnel === 'quic') return 'QUIC (quinn)';
  if (tunnel === 's2n-quic') return 's2n-quic';
  return tunnel;
}

export function stunnelCcLabel(cc: StunnelCongestionControl, fixedBandwidth?: number): string {
  if (cc === 'bbr') return 'BBR';
  if (cc === 'fixed') {
    return fixedBandwidth !== undefined
      ? `固定带宽（${formatBytes(fixedBandwidth)}/s）`
      : '固定带宽';
  }
  return cc;
}

export function quicStateLabel(state: StunnelQuicConnectionState): string {
  switch (state) {
    case 'connected':
      return '已连接';
    case 'connecting':
      return '连接中';
    case 'reconnecting':
      return '重连中';
    default:
      return state;
  }
}

export function reverseStateLabel(state: StunnelReverseEntryState): string {
  switch (state) {
    case 'bound':
      return '已绑定';
    case 'pending':
      return '等待注册';
    case 'failed':
      return '绑定失败';
    case 'unsupported':
      return '不支持';
    default:
      return state;
  }
}

/** Short label for an instance: user name, then role + transport, then port. */
export function stunnelLabel(
  instance: StunnelInstanceView,
  meta?: StunnelMeta | null
): string {
  const name = instance.name?.trim();
  if (name) return name;
  if (meta) {
    if (meta.role === 'client') {
      return `客户端 · ${meta.config.tunnel_type}`;
    }
    return `服务端 · ${meta.config.quic.server_type}`;
  }
  return `端口 ${instance.port}`;
}

export function stunnelFullLabel(
  instance: StunnelInstanceView,
  meta?: StunnelMeta | null
): string {
  return `${instance.device.name} · ${stunnelLabel(instance, meta)}`;
}

export type StunnelHealthTone = '' | 'healthy' | 'warning' | 'danger';

export interface StunnelHealthSummary {
  tone: StunnelHealthTone;
  label: string;
  issue?: string;
}

/**
 * Evaluates both HTTP reachability and tunnel-level health:
 * - unreachable -> danger
 * - QUIC client disconnected or reverse proxy failed -> warning
 * - reachable & normal -> healthy
 */
export function stunnelHealth(
  metaQuery?: { isError: boolean; isSuccess: boolean; data?: StunnelMeta },
  statusQuery?: { isError: boolean; isSuccess: boolean; data?: StunnelStatus }
): StunnelHealthSummary {
  const anyError = Boolean(metaQuery?.isError || statusQuery?.isError);
  if (anyError && !metaQuery?.isSuccess && !statusQuery?.isSuccess) {
    return { tone: 'danger', label: '不可达' };
  }
  if (statusQuery?.isError || metaQuery?.isError) {
    return { tone: 'warning', label: '部分异常', issue: '部分管理接口返回错误' };
  }
  const status = statusQuery?.data;
  const meta = metaQuery?.data;
  if (!status && !meta) {
    return { tone: '', label: '检查中' };
  }
  if (status?.role === 'client') {
    const quic = status.quic_connection;
    if (quic && !quic.connected) {
      return {
        tone: 'warning',
        label: quicStateLabel(quic.state),
        issue: quic.last_error
          ? `QUIC ${quicStateLabel(quic.state)}：${quic.last_error}`
          : `QUIC ${quicStateLabel(quic.state)}`,
      };
    }
    const failedReverse = status.reverse_proxy.entries.filter((entry) => entry.state === 'failed');
    if (failedReverse.length > 0) {
      return {
        tone: 'warning',
        label: `${failedReverse.length} 条反代失败`,
        issue: `反向代理 ${failedReverse[0].listen} 绑定失败${failedReverse[0].error ? `：${failedReverse[0].error}` : ''}`,
      };
    }
    if (quic?.connected) {
      return { tone: 'healthy', label: '已连接' };
    }
    return { tone: 'healthy', label: '在线' };
  }
  return { tone: 'healthy', label: '运行中' };
}

export function stunnelReverseCount(
  status?: StunnelStatus,
  meta?: StunnelMeta
): number | undefined {
  if (status) {
    return status.role === 'client'
      ? status.reverse_proxy.entries.length
      : status.reverse_proxy.listeners.length;
  }
  if (meta?.role === 'client') {
    return meta.config.reverse_proxy.length;
  }
  return undefined;
}

/** Keep BFF guidance concise; append the [admin] hint for transport errors. */
export function stunnelErrorText(message: string): string {
  const text = message.trim();
  const sentence = /[。！？.!?]$/.test(text) ? text : `${text}。`;
  if (sentence.includes('[admin]')) return sentence;
  if (!/无法连接 STunnel|连接 STunnel 超时|STunnel 返回 HTTP/.test(sentence)) {
    return sentence;
  }
  return `${sentence}请确认实例已启动，并在配置中启用 [admin] listen 到 BFF 可访问的地址。`;
}

/** First free admin port on a device, starting at stunnel's example client port. */
export function nextStunnelPort(
  instances: StunnelInstanceView[],
  deviceId: string,
  start = 9091
): number {
  const used = new Set(
    instances.filter((instance) => instance.deviceId === deviceId).map((instance) => instance.port)
  );
  for (let port = start; port <= 65535; port += 1) {
    if (!used.has(port)) return port;
  }
  return start;
}
