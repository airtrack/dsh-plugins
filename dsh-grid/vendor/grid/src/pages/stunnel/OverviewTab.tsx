import { useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/Icon';
import { Button, CopyButton, ErrorState, Kv, Spinner } from '../../components/primitives';
import { qk, useStunnelMeta, useStunnelStatus } from '../../lib/queries';
import { errorMessage, formatBytes, formatDate, formatUptime } from '../../lib/format';
import {
  quicStateLabel,
  stunnelCcLabel,
  stunnelErrorText,
  stunnelReverseCount,
  stunnelRoleLabel,
  stunnelTunnelLabel,
} from '../../lib/stunnel';
import type { StunnelTab } from './types';

interface Props {
  instanceId: string;
  onNavigateTab: (tab: StunnelTab) => void;
}

const TRANSPORTS = ['tlstcp', 'quic', 's2n-quic'] as const;

export function OverviewTab({ instanceId, onNavigateTab }: Props) {
  const queryClient = useQueryClient();
  const metaQuery = useStunnelMeta(instanceId);
  const statusQuery = useStunnelStatus(instanceId);

  if (metaQuery.isLoading && statusQuery.isLoading) {
    return (
      <div className="card">
        <Spinner label="读取 STunnel 状态" />
      </div>
    );
  }

  if (metaQuery.isError && statusQuery.isError) {
    return (
      <ErrorState
        title="无法连接 STunnel 的管理 API"
        message={stunnelErrorText(errorMessage(metaQuery.error))}
        onRetry={() => {
          queryClient.invalidateQueries({ queryKey: qk.stunnelMeta(instanceId) });
          queryClient.invalidateQueries({ queryKey: qk.stunnelStatus(instanceId) });
        }}
      />
    );
  }

  const meta = metaQuery.data;
  const status = statusQuery.data;
  const quicConn = status?.role === 'client' ? status.quic_connection : undefined;
  const udp = status?.totals.udp;
  const totalUdpBytes = udp ? udp.up_bytes + udp.down_bytes : 0;
  const reverseCount = stunnelReverseCount(status, meta);
  const failedReverseCount =
    status?.role === 'client'
      ? status.reverse_proxy.entries.filter((entry) => entry.state === 'failed').length
      : 0;

  let statOneLabel = '隧道状态';
  let statOneValue = '—';
  let statOneNote = '正在读取 /status';
  if (status && meta) {
    if (meta.role === 'client') {
      if (quicConn) {
        statOneValue = quicStateLabel(quicConn.state);
        statOneNote = quicConn.connected
          ? `已持续 ${formatUptime(quicConn.connected_duration_secs ?? 0)}`
          : quicConn.reconnect_count > 0
            ? `累计重连 ${quicConn.reconnect_count} 次`
            : '正在建立 QUIC 连接';
      } else {
        const hs = status.totals.transport_handshakes.tlstcp;
        statOneLabel = '隧道模式';
        statOneValue = 'TLS-TCP';
        statOneNote = `按流直连 · 握手成功 ${hs.ok} / 失败 ${hs.error}`;
      }
    } else {
      statOneLabel = '监听模式';
      statOneValue = '双栈监听';
      statOneNote = `tlstcp + ${meta.config.quic.server_type} · 已运行 ${formatUptime(status.uptime_secs)}`;
    }
  } else if (status) {
    statOneValue = stunnelRoleLabel(status.role);
    statOneNote = `已运行 ${formatUptime(status.uptime_secs)}`;
  }

  return (
    <>
      <div className="stat-grid cols-4">
        <div className="stat">
          <div className="stat-label">{statOneLabel}</div>
          <div className="stat-value">{statOneValue}</div>
          <div className="stat-note">{statOneNote}</div>
        </div>
        <div className="stat">
          <div className="stat-label">活跃连接</div>
          <div className="stat-value">
            {status
              ? (status.role === 'client'
                  ? status.active_connections.proxy.total
                  : status.active_connections.transport.total
                ).toLocaleString('en-US')
              : '—'}
          </div>
          <div className="stat-note">
            {status
              ? status.role === 'client'
                ? `HTTP ${status.active_connections.proxy.http} · SOCKS5 ${status.active_connections.proxy.socks5} · 传输 ${status.active_connections.transport.total}`
                : `tlstcp ${status.active_connections.transport.tlstcp} · quic ${status.active_connections.transport.quic} · s2n ${status.active_connections.transport['s2n-quic']}`
              : '无法读取 /status'}
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">累计代理连接</div>
          <div className="stat-value">
            {status ? status.totals.proxy_connections.total.toLocaleString('en-US') : '—'}
          </div>
          <div className="stat-note">
            {status
              ? `HTTP ${status.totals.proxy_connections.http.toLocaleString('en-US')} · SOCKS5 ${status.totals.proxy_connections.socks5.toLocaleString('en-US')}`
              : '无法读取 /status'}
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">UDP 中继流量</div>
          <div className="stat-value">{udp ? formatBytes(totalUdpBytes) : '—'}</div>
          <div className="stat-note">
            {udp
              ? `上行 ${udp.up_packets.toLocaleString('en-US')} 包 · 下行 ${udp.down_packets.toLocaleString('en-US')} 包`
              : '无法读取 /status'}
          </div>
        </div>
      </div>

      {statusQuery.isError ? (
        <div className="banner warn mt-12">
          <Icon name="alert" />
          <span className="banner-text">
            无法读取 /status：{errorMessage(statusQuery.error)}
          </span>
          <div className="banner-actions">
            <Button
              size="sm"
              icon="refresh"
              onClick={() =>
                queryClient.invalidateQueries({ queryKey: qk.stunnelStatus(instanceId) })
              }
            >
              重试
            </Button>
          </div>
        </div>
      ) : null}

      {metaQuery.isError ? (
        <div className="banner warn mt-12">
          <Icon name="alert" />
          <span className="banner-text">
            无法读取 /meta：{errorMessage(metaQuery.error)}
          </span>
          <div className="banner-actions">
            <Button
              size="sm"
              icon="refresh"
              onClick={() =>
                queryClient.invalidateQueries({ queryKey: qk.stunnelMeta(instanceId) })
              }
            >
              重试
            </Button>
          </div>
        </div>
      ) : null}

      {quicConn && !quicConn.connected ? (
        <div className="banner warn mt-12">
          <Icon name="alert" />
          <span className="banner-text">
            QUIC 隧道当前{quicStateLabel(quicConn.state)}
            {quicConn.last_error ? `：${quicConn.last_error}` : ''}
          </span>
        </div>
      ) : null}

      <div className="two-col mt-16">
        <div className="stack">
          {quicConn ? (
            <section className="card card-pad">
              <div className="panel-head" style={{ padding: 0, marginBottom: 10 }}>
                <div>
                  <div className="panel-title">
                    <Icon name="zap" />
                    QUIC 长连接
                  </div>
                  <div className="panel-sub">来自 /status，实时追踪主连接生命周期</div>
                </div>
                <span className={`pill ${quicConn.connected ? 'healthy' : 'warning'}`}>
                  <span className={`dot ${quicConn.connected ? 'healthy' : 'warning'}`} />
                  {quicStateLabel(quicConn.state)}
                </span>
              </div>
              <Kv label="传输后端" value={stunnelTunnelLabel(quicConn.transport)} />
              <Kv
                label="连接 ID"
                value={quicConn.connection_id ?? '—'}
                copy={quicConn.connection_id ?? undefined}
              />
              <Kv
                label="建立时间"
                value={quicConn.connected_since ? formatDate(quicConn.connected_since) : '—'}
              />
              <Kv
                label="已持续"
                value={
                  quicConn.connected_duration_secs !== null
                    ? formatUptime(quicConn.connected_duration_secs)
                    : '—'
                }
              />
              <Kv label="重连次数" value={quicConn.reconnect_count.toLocaleString('en-US')} />
              <Kv label="最近错误" value={quicConn.last_error ?? '无'} />
              {quicConn.last_error_at ? (
                <Kv label="错误时间" value={formatDate(quicConn.last_error_at)} />
              ) : null}
            </section>
          ) : null}

          <section className="card card-pad">
            <div className="panel-head" style={{ padding: 0, marginBottom: 10 }}>
              <div>
                <div className="panel-title">
                  <Icon name="activity" />
                  传输与流量统计
                </div>
                <div className="panel-sub">自进程启动以来的内存原子计数（/status）</div>
              </div>
              {status ? (
                <CopyButton value={JSON.stringify(status, null, 2)} label="复制状态 JSON" />
              ) : null}
            </div>
            {status ? (
              <>
                <Kv label="启动时间" value={formatDate(status.started_at)} />
                <Kv label="运行时长" value={formatUptime(status.uptime_secs)} />
                {TRANSPORTS.map((transport) => {
                  const active = status.active_connections.transport[transport];
                  const hs = status.totals.transport_handshakes[transport];
                  return (
                    <Kv
                      key={transport}
                      label={`${transport} 传输`}
                      value={`活跃 ${active} · 成功 ${hs.ok.toLocaleString('en-US')} · 失败 ${hs.error.toLocaleString('en-US')}`}
                    />
                  );
                })}
                <Kv
                  label="UDP 上行"
                  value={`${formatBytes(status.totals.udp.up_bytes)}（${status.totals.udp.up_packets.toLocaleString('en-US')} 包）`}
                />
                <Kv
                  label="UDP 下行"
                  value={`${formatBytes(status.totals.udp.down_bytes)}（${status.totals.udp.down_packets.toLocaleString('en-US')} 包）`}
                />
                <Kv
                  label="反向代理注册"
                  value={`成功 ${status.totals.reverse_registrations.ok.toLocaleString('en-US')} · 失败 ${status.totals.reverse_registrations.error.toLocaleString('en-US')}`}
                />
              </>
            ) : (
              <div className="help-text">暂时无法读取 /status 数据。</div>
            )}
          </section>

          <section className="card card-pad">
            <div className="panel-head" style={{ padding: 0, marginBottom: 10 }}>
              <div>
                <div className="panel-title">
                  <Icon name="route" />
                  反向代理
                </div>
                <div className="panel-sub">查看端口注册与监听状态</div>
              </div>
            </div>
            <div className="quick-list">
              <button className="quick-row" type="button" onClick={() => onNavigateTab('reverse')}>
                <span className="quick-icon">
                  <Icon name="route" />
                </span>
                <span>
                  <div className="quick-label">
                    {meta?.role === 'server' ? '已注册的反向监听' : '反向代理条目'}
                  </div>
                  <div className="quick-sub">
                    {reverseCount !== undefined
                      ? failedReverseCount > 0
                        ? `共 ${reverseCount} 条 · ${failedReverseCount} 条绑定失败`
                        : `共 ${reverseCount} 条`
                      : '查看详细列表'}
                  </div>
                </span>
                <Icon name="chevron-right" className="chev" />
              </button>
            </div>
          </section>
        </div>

        <div className="stack">
          <section className="card card-pad">
            <div className="panel-head" style={{ padding: 0, marginBottom: 10 }}>
              <div>
                <div className="panel-title">
                  <Icon name="server" />
                  配置与运行时
                </div>
                <div className="panel-sub">来自 /meta，已脱敏（不包含私钥/证书路径）</div>
              </div>
              {meta ? (
                <CopyButton value={JSON.stringify(meta, null, 2)} label="复制元数据 JSON" />
              ) : null}
            </div>
            {meta ? (
              <>
                <Kv label="角色" value={stunnelRoleLabel(meta.role)} />
                {meta.role === 'client' ? (
                  <>
                    <Kv label="隧道类型" value={stunnelTunnelLabel(meta.config.tunnel_type)} />
                    <Kv
                      label="SOCKS5 监听"
                      value={meta.config.socks5_listen}
                      copy={meta.config.socks5_listen}
                    />
                    <Kv
                      label="HTTP 监听"
                      value={meta.config.http_listen}
                      copy={meta.config.http_listen}
                    />
                    <Kv
                      label="服务端地址"
                      value={meta.config.server_addr}
                      copy={meta.config.server_addr}
                    />
                    <Kv label="SNI 名称" value={meta.config.server_name} />
                    {meta.config.quic ? (
                      <>
                        <Kv
                          label="QUIC 拥塞控制"
                          value={stunnelCcLabel(
                            meta.config.quic.cc,
                            meta.config.quic.fixed_bandwidth
                          )}
                        />
                        <Kv
                          label="丢包阈值"
                          value={String(meta.config.quic.loss_threshold)}
                        />
                      </>
                    ) : null}
                  </>
                ) : (
                  <>
                    <Kv label="监听地址" value={meta.config.listen} copy={meta.config.listen} />
                    <Kv
                      label="活跃监听"
                      value={meta.config.listeners
                        .map((item) => `${item.transport} (${item.protocol.toUpperCase()})`)
                        .join(' · ')}
                    />
                    <Kv
                      label="QUIC 后端"
                      value={stunnelTunnelLabel(meta.config.quic.server_type)}
                    />
                    <Kv
                      label="QUIC 拥塞控制"
                      value={stunnelCcLabel(
                        meta.config.quic.cc,
                        meta.config.quic.fixed_bandwidth
                      )}
                    />
                    <Kv
                      label="丢包阈值"
                      value={String(meta.config.quic.loss_threshold)}
                    />
                  </>
                )}
                <Kv label="版本" value={meta.build.pkg_version} copy={meta.version} />
                <Kv
                  label="构建"
                  value={[
                    meta.build.commit || '无 commit',
                    meta.build.git_clean ? null : '有未提交改动',
                    meta.build.build_time ? formatDate(meta.build.build_time) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                />
              </>
            ) : (
              <div className="help-text">暂时无法读取 /meta 数据。</div>
            )}
          </section>

          <section className="card card-pad">
            <div className="panel-head" style={{ padding: 0, marginBottom: 10 }}>
              <div>
                <div className="panel-title">
                  <Icon name="activity" />
                  OpenTelemetry
                </div>
                <div className="panel-sub">指标导出设置（请求头已脱敏）</div>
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
            <Kv label="服务名" value={meta?.otel.service_name ?? '—'} />
            <Kv label="实例 ID" value={meta?.otel.instance_id ?? '—'} />
            <Kv label="协议" value={meta?.otel.protocol ?? '—'} />
            <Kv
              label="导出间隔"
              value={meta ? `${meta.otel.export_interval_secs}s` : '—'}
            />
          </section>

          <section className="card card-pad">
            <div className="panel-head" style={{ padding: 0, marginBottom: 10 }}>
              <div>
                <div className="panel-title">
                  <Icon name="lock" />
                  只读管理
                </div>
                <div className="panel-sub">stunnel 管理端口只提供 GET 查询</div>
              </div>
            </div>
            <div className="help-text">
              Grid 只通过 <span className="mono">/meta</span> 和 <span className="mono">/status</span>{' '}
              读取配置摘要与运行计数，不提供修改配置、启停或重启进程；历史流量趋势请在 Grafana 中查看 OTel 面板。
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
