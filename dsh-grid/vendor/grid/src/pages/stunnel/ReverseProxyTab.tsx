import { useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/Icon';
import { EmptyState, ErrorState, Spinner } from '../../components/primitives';
import { qk, useStunnelMeta, useStunnelStatus } from '../../lib/queries';
import { errorMessage, formatDate } from '../../lib/format';
import {
  hybridReversePolicyLabel,
  reverseStateLabel,
  stunnelErrorText,
  stunnelTunnelLabel,
} from '../../lib/stunnel';

interface Props {
  instanceId: string;
}

function reverseBadgeClass(state: 'pending' | 'bound' | 'failed' | 'unsupported'): string {
  if (state === 'bound') return 'badge proxy';
  if (state === 'failed') return 'badge block';
  return 'badge continue';
}

export function ReverseProxyTab({ instanceId }: Props) {
  const queryClient = useQueryClient();
  const metaQuery = useStunnelMeta(instanceId);
  const statusQuery = useStunnelStatus(instanceId);

  if (statusQuery.isLoading) {
    return (
      <div className="card">
        <Spinner label="读取反向代理状态" />
      </div>
    );
  }

  if (statusQuery.isError) {
    return (
      <ErrorState
        title="无法读取反向代理状态"
        message={stunnelErrorText(errorMessage(statusQuery.error))}
        onRetry={() => queryClient.invalidateQueries({ queryKey: qk.stunnelStatus(instanceId) })}
      />
    );
  }

  const meta = metaQuery.data;
  const status = statusQuery.data;
  if (!status) return null;

  const regStats = status.totals.reverse_registrations;

  if (status.role === 'client') {
    const { supported, note, entries } = status.reverse_proxy;
    const hybrid = status.hybrid;
    const tlstcpConfig = meta?.role === 'client' ? meta.config.tlstcp : undefined;
    const summaryParts = [
      `共 ${entries.length} 条`,
      hybrid
        ? `策略 ${hybridReversePolicyLabel(hybrid.reverse_policy)}（当前 ${stunnelTunnelLabel(hybrid.reverse_transport)}）`
        : null,
      tlstcpConfig
        ? `TLS-TCP 预热池 ${tlstcpConfig.reverse_pool_size > 0 ? `${tlstcpConfig.reverse_pool_size} 条` : '已禁用'}`
        : null,
      `累计注册成功 ${regStats.ok.toLocaleString('en-US')} 次，失败 ${regStats.error.toLocaleString('en-US')} 次`,
    ].filter(Boolean);

    return (
      <>
        {!supported && note ? (
          <div className="banner warn">
            <Icon name="alert" />
            <span className="banner-text">
              当前实例版本或隧道模式不支持反向代理（{note}）。请升级 STunnel，或将{' '}
              <span className="mono">tunnel_type</span> 切换为 <span className="mono">s2n-quic</span>、
              <span className="mono">quic</span> 或 <span className="mono">hybrid</span>。
            </span>
          </div>
        ) : null}

        {entries.length === 0 ? (
          <EmptyState
            icon="route"
            title="未配置反向代理条目"
            description="客户端配置中的 reverse_proxy 为空；配置后，服务端会监听指定端口并将连接转发回客户端目标。"
          />
        ) : (
          <div className="card rule-card mt-12">
            <div className="panel-head">
              <div>
                <div className="panel-title">
                  <Icon name="route" />
                  客户端反向代理注册状态
                </div>
                <div className="panel-sub">{summaryParts.join(' · ')}</div>
              </div>
            </div>
            <div className="table-scroll" style={{ marginTop: 12 }}>
              <table className="rule-table responsive-table gateway-table">
                <thead>
                  <tr>
                    <th>服务端监听配置</th>
                    <th>客户端转发目标</th>
                    <th>状态</th>
                    <th>实际绑定地址</th>
                    <th>错误</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry, index) => (
                    <tr key={`${entry.listen}-${entry.target}-${index}`}>
                      <td data-label="服务端监听配置">
                        <span className="gateway-addr">{entry.listen}</span>
                      </td>
                      <td data-label="客户端转发目标">
                        <span className="gateway-addr">{entry.target}</span>
                      </td>
                      <td data-label="状态">
                        <span className={reverseBadgeClass(entry.state)}>
                          <span className="bdot" />
                          {reverseStateLabel(entry.state)}
                        </span>
                      </td>
                      <td data-label="实际绑定地址">
                        <span className="mono-small">{entry.bound_addr ?? '—'}</span>
                      </td>
                      <td data-label="错误">
                        <span className="mono-small" style={{ color: entry.error ? 'var(--red)' : undefined }}>
                          {entry.error ?? '—'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </>
    );
  }

  const { listeners } = status.reverse_proxy;
  if (listeners.length === 0) {
    return (
      <EmptyState
        icon="route"
        title="当前没有活跃的反向代理监听"
        description={`服务端累计处理反向注册成功 ${regStats.ok.toLocaleString('en-US')} 次、失败 ${regStats.error.toLocaleString('en-US')} 次；当有客户端注册 reverse_proxy 时会显示在这里。`}
      />
    );
  }

  return (
    <div className="card rule-card">
      <div className="panel-head">
        <div>
          <div className="panel-title">
            <Icon name="route" />
            服务端活跃反向监听
          </div>
          <div className="panel-sub">
            共 {listeners.length} 个 · 累计绑定成功 {regStats.ok.toLocaleString('en-US')} 次，失败{' '}
            {regStats.error.toLocaleString('en-US')} 次
          </div>
        </div>
      </div>
      <div className="table-scroll" style={{ marginTop: 12 }}>
        <table className="rule-table responsive-table gateway-table">
          <thead>
            <tr>
              <th>请求监听</th>
              <th>实际绑定</th>
              <th>客户端目标</th>
              <th>绑定时间</th>
            </tr>
          </thead>
          <tbody>
            {listeners.map((entry, index) => (
              <tr key={`${entry.bound_addr}-${entry.target}-${index}`}>
                <td data-label="请求监听">
                  <span className="gateway-addr">{entry.listen}</span>
                </td>
                <td data-label="实际绑定">
                  <span className="gateway-addr">{entry.bound_addr}</span>
                </td>
                <td data-label="客户端目标">
                  <span className="gateway-addr">{entry.target}</span>
                </td>
                <td data-label="绑定时间">
                  <span className="mono-small">{formatDate(entry.bound_at)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
