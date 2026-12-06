import { useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/Icon';
import {
  Button,
  CopyButton,
  ErrorState,
  Kv,
  Spinner,
} from '../../components/primitives';
import {
  qk,
  useGatewaysocksMeta,
  useGatewaysocksNetstat,
} from '../../lib/queries';
import {
  errorMessage,
  formatBytes,
  formatDate,
  parseVersionInfo,
} from '../../lib/format';
import { gatewaysocksErrorText } from '../../lib/gatewaysocks';
import type { GatewaysocksTab } from './types';

interface Props {
  instanceId: string;
  onNavigateTab: (tab: GatewaysocksTab) => void;
}

function totalBytes(
  entries: Array<{ tx_bytes: number; rx_bytes: number }>,
  key: 'tx_bytes' | 'rx_bytes'
): number {
  return entries.reduce((total, entry) => total + entry[key], 0);
}

export function OverviewTab({ instanceId, onNavigateTab }: Props) {
  const queryClient = useQueryClient();
  const metaQuery = useGatewaysocksMeta(instanceId);
  const netstatQuery = useGatewaysocksNetstat(instanceId);

  if (metaQuery.isLoading && netstatQuery.isLoading) {
    return (
      <div className="card">
        <Spinner label="读取 Gatewaysocks 状态" />
      </div>
    );
  }

  if (metaQuery.isError && netstatQuery.isError) {
    return (
      <ErrorState
        title="无法连接 Gatewaysocks 的 HTTP API"
        message={gatewaysocksErrorText(errorMessage(metaQuery.error))}
        onRetry={() => {
          queryClient.invalidateQueries({ queryKey: qk.gatewaysocksMeta(instanceId) });
          queryClient.invalidateQueries({ queryKey: qk.gatewaysocksNetstat(instanceId) });
        }}
      />
    );
  }

  const meta = metaQuery.data;
  const netstat = netstatQuery.data;
  const tcp = netstat?.tcp ?? [];
  const udp = netstat?.udp ?? [];
  const counters = [...tcp, ...udp];
  const txBytes = totalBytes(counters, 'tx_bytes');
  const rxBytes = totalBytes(counters, 'rx_bytes');
  const established = tcp.filter((entry) => entry.state === 'Estab').length;
  const versionInfo = parseVersionInfo(meta?.version_string);

  return (
    <>
      <div className="stat-grid cols-4">
        <div className="stat">
          <div className="stat-label">TCP 连接</div>
          <div className="stat-value">{netstat ? tcp.length.toLocaleString('en-US') : '—'}</div>
          <div className="stat-note">
            {netstat ? `${established} 个已建立` : '无法读取 /netstat'}
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">UDP 套接字</div>
          <div className="stat-value">{netstat ? udp.length.toLocaleString('en-US') : '—'}</div>
          <div className="stat-note">{netstat ? '当前活跃的 UDP 映射' : '无法读取 /netstat'}</div>
        </div>
        <div className="stat">
          <div className="stat-label">发送</div>
          <div className="stat-value">{netstat ? formatBytes(txBytes) : '—'}</div>
          <div className="stat-note">TCP + UDP 累计</div>
        </div>
        <div className="stat">
          <div className="stat-label">接收</div>
          <div className="stat-value">{netstat ? formatBytes(rxBytes) : '—'}</div>
          <div className="stat-note">TCP + UDP 累计</div>
        </div>
      </div>

      {netstatQuery.isError ? (
        <div className="banner warn">
          <Icon name="alert" />
          <span className="banner-text">
            无法读取 /netstat：{errorMessage(netstatQuery.error)}
          </span>
          <div className="banner-actions">
            <Button
              size="sm"
              icon="refresh"
              onClick={() =>
                queryClient.invalidateQueries({ queryKey: qk.gatewaysocksNetstat(instanceId) })
              }
            >
              重试
            </Button>
          </div>
        </div>
      ) : null}

      <div className="two-col mt-16">
        <div className="stack">
          <section className="card card-pad">
            <div className="panel-head" style={{ padding: 0, marginBottom: 10 }}>
              <div>
                <div className="panel-title">
                  <Icon name="server" />
                  网关运行时
                </div>
                <div className="panel-sub">来自 /meta，只读</div>
              </div>
              <CopyButton value={JSON.stringify(meta ?? {}, null, 2)} label="复制元数据 JSON" />
            </div>
            {metaQuery.isError ? (
              <div className="banner warn">
                <Icon name="alert" />
                <span className="banner-text">
                  无法读取 /meta：{errorMessage(metaQuery.error)}
                </span>
              </div>
            ) : (
              <>
                <Kv label="网关 IP" value={meta?.gateway_ip ?? '—'} copy={meta?.gateway_ip} />
                <Kv label="子网掩码" value={meta?.subnet_mask ?? '—'} />
                <Kv label="接口" value={meta?.interface || '—'} />
                <Kv label="SOCKS5" value={meta?.socks5 ?? '—'} copy={meta?.socks5} />
                <Kv label="netstat 监听" value={meta?.netstat ?? '—'} copy={meta?.netstat} />
                <Kv
                  label="上游 DNS"
                  value={meta?.upstream_dns ?? '未配置（DNS 走 SOCKS5）'}
                  copy={meta?.upstream_dns ?? undefined}
                />
                <Kv label="API 版本" value={meta ? `v${meta.api_version}` : '—'} />
                <Kv
                  label="版本"
                  value={versionInfo.version}
                  copy={meta?.version_string}
                />
                <Kv
                  label="构建"
                  value={
                    meta
                      ? [
                          meta.git_commit ?? '无 commit',
                          meta.git_dirty ? '有未提交改动' : null,
                          meta.build_time ? formatDate(meta.build_time) : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : '—'
                  }
                />
                <Kv label="Rust" value={meta?.rust_version ?? '—'} />
              </>
            )}
          </section>

          <section className="card card-pad">
            <div className="panel-head" style={{ padding: 0, marginBottom: 10 }}>
              <div>
                <div className="panel-title">
                  <Icon name="activity" />
                  OpenTelemetry
                </div>
                <div className="panel-sub">指标与 TCP 连接追踪的导出设置</div>
              </div>
            </div>
            <Kv
              label="状态"
              value={
                meta?.otel.enabled ? (
                  <span className="pill healthy">
                    <span className="dot healthy" />
                    已启用
                  </span>
                ) : (
                  '未启用'
                )
              }
            />
            <Kv
              label="导出地址"
              value={meta?.otel.endpoint ?? '—'}
              copy={meta?.otel.endpoint ?? undefined}
            />
            <Kv label="指标地址" value={meta?.otel.metrics_endpoint ?? '—'} />
            <Kv label="追踪地址" value={meta?.otel.traces_endpoint ?? '—'} />
            <Kv label="协议" value={meta?.otel.protocol ?? '—'} />
            <Kv
              label="导出间隔"
              value={meta ? `${meta.otel.metrics_interval_seconds}s` : '—'}
            />
          </section>
        </div>

        <div className="stack">
          <section className="card card-pad">
            <div className="panel-head" style={{ padding: 0, marginBottom: 10 }}>
              <div>
                <div className="panel-title">
                  <Icon name="network" />
                  连接明细
                </div>
                <div className="panel-sub">数据来自 /netstat，每 10 秒刷新</div>
              </div>
            </div>
            <div className="quick-list">
              <button className="quick-row" type="button" onClick={() => onNavigateTab('tcp')}>
                <span className="quick-icon">
                  <Icon name="network" />
                </span>
                <span>
                  <div className="quick-label">TCP 连接</div>
                  <div className="quick-sub">
                    {tcp.length} 个 · 发送 {formatBytes(totalBytes(tcp, 'tx_bytes'))} · 接收{' '}
                    {formatBytes(totalBytes(tcp, 'rx_bytes'))}
                  </div>
                </span>
                <Icon name="chevron-right" className="chev" />
              </button>
              <button className="quick-row" type="button" onClick={() => onNavigateTab('udp')}>
                <span className="quick-icon">
                  <Icon name="route" />
                </span>
                <span>
                  <div className="quick-label">UDP 套接字</div>
                  <div className="quick-sub">
                    {udp.length} 个 · 发送 {formatBytes(totalBytes(udp, 'tx_bytes'))} · 接收{' '}
                    {formatBytes(totalBytes(udp, 'rx_bytes'))}
                  </div>
                </span>
                <Icon name="chevron-right" className="chev" />
              </button>
            </div>
          </section>

          <section className="card card-pad">
            <div className="panel-head" style={{ padding: 0, marginBottom: 10 }}>
              <div>
                <div className="panel-title">
                  <Icon name="lock" />
                  只读管理
                </div>
                <div className="panel-sub">gatewaysocks 没有写操作 API</div>
              </div>
            </div>
            <div className="help-text">
              Grid 只读取 <span className="mono">/meta</span> 和{' '}
              <span className="mono">/netstat</span>，不提供启动、停止、重启或改配置。每个实例由{' '}
              <span className="mono">--gateway-ip</span> 标识；同一台设备可以运行多个实例，用不同的
              网关 IP 和 netstat 端口区分。
            </div>
          </section>

          <div className="banner info">
            <Icon name="info" />
            <span className="banner-text">
              连接数、队列和窗口都来自 gatewaysocks 的真实计数器，没有轮询历史，因此不画趋势图。
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
