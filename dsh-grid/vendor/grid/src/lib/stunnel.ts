import type {
  StunnelCongestionControl,
  StunnelHybridReversePolicy,
  StunnelHybridState,
  StunnelHybridStatusSnapshot,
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
  if (tunnel === 'hybrid') return '混合模式';
  return tunnel;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const total = Math.floor(seconds);
  if (total < 60) return `${total} 秒`;
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (days > 0) return hours > 0 ? `${days} 天 ${hours} 小时` : `${days} 天`;
  if (hours > 0) return minutes > 0 ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`;
  return secs > 0 ? `${minutes} 分 ${secs} 秒` : `${minutes} 分钟`;
}

export function hybridStateLabel(state: StunnelHybridState): string {
  switch (state) {
    case 'quic_primary':
      return 'QUIC 主用';
    case 'fallback':
      return 'TLS-TCP 降级';
    case 'probation':
      return '恢复观察中';
    default:
      return state;
  }
}

export function hybridReversePolicyLabel(policy: StunnelHybridReversePolicy): string {
  switch (policy) {
    case 'tlstcp':
      return '固定 TLS-TCP';
    case 'follow':
      return '跟随活跃传输';
    default:
      return policy;
  }
}

export type StunnelHybridPillTone = 'healthy' | 'warning' | 'info';

export function hybridPillTone(hybrid: StunnelHybridStatusSnapshot): StunnelHybridPillTone {
  if (hybrid.state === 'fallback') return 'warning';
  if (hybrid.state === 'probation') return 'info';
  return hybrid.active_transport === 'tlstcp' ? 'warning' : 'healthy';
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
 * - hybrid fallback, QUIC disconnected, or reverse proxy failed -> warning
 * - reachable & normal (including hybrid probation on QUIC) -> healthy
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
    const hybrid = status.hybrid;
    const failedReverse = status.reverse_proxy.entries.filter((entry) => entry.state === 'failed');

    if (hybrid) {
      if (hybrid.state === 'fallback') {
        const probeNote =
          hybrid.probe_stable_secs !== null
            ? `探测稳定 ${formatDuration(hybrid.probe_stable_secs)} / ${formatDuration(hybrid.target_stable_secs)}`
            : `持续 ${formatDuration(hybrid.fallback_duration_secs ?? 0)}，后台探测 QUIC 中`;
        const reverseNote =
          failedReverse.length > 0 ? `；另有 ${failedReverse.length} 条反代失败` : '';
        return {
          tone: 'warning',
          label: hybridStateLabel(hybrid.state),
          issue: `已降级至 TLS-TCP（${probeNote}）${reverseNote}`,
        };
      }
      if (quic && !quic.connected) {
        return {
          tone: 'warning',
          label: `QUIC ${quicStateLabel(quic.state)}`,
          issue: `QUIC ${quicStateLabel(quic.state)}，新连接暂走 TLS-TCP（窗口内断连 ${hybrid.recent_disconnects}/${hybrid.disconnect_threshold}）${quic.last_error ? `：${quic.last_error}` : ''}`,
        };
      }
      if (failedReverse.length > 0) {
        return {
          tone: 'warning',
          label: `${failedReverse.length} 条反代失败`,
          issue: `反向代理 ${failedReverse[0].listen} 绑定失败${failedReverse[0].error ? `：${failedReverse[0].error}` : ''}`,
        };
      }
      if (hybrid.state === 'probation') {
        return { tone: 'healthy', label: hybridStateLabel(hybrid.state) };
      }
      if (hybrid.active_transport === 'tlstcp') {
        return {
          tone: 'warning',
          label: '暂走 TLS-TCP',
          issue: '混合模式当前新连接暂走 TLS-TCP',
        };
      }
      return { tone: 'healthy', label: hybridStateLabel(hybrid.state) };
    }

    if (quic && !quic.connected) {
      return {
        tone: 'warning',
        label: quicStateLabel(quic.state),
        issue: quic.last_error
          ? `QUIC ${quicStateLabel(quic.state)}：${quic.last_error}`
          : `QUIC ${quicStateLabel(quic.state)}`,
      };
    }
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
