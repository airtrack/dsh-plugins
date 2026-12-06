import type { StatusTab } from './types';
import { useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/Icon';
import {
  Button,
  CopyButton,
  ErrorState,
  Kv,
  Spinner,
} from '../../components/primitives';
import { useMeta, useStatus, qk } from '../../lib/queries';
import { errorMessage, formatBytes, formatDate, formatUptime, parseVersionInfo } from '../../lib/format';

interface Props {
  instanceId: string;
  onNavigateTab: (tab: StatusTab) => void;
  onOpenDecision: () => void;
}

export function OverviewTab({ instanceId, onNavigateTab, onOpenDecision }: Props) {
  const queryClient = useQueryClient();
  const statusQuery = useStatus(instanceId);
  const metaQuery = useMeta(instanceId);

  if (statusQuery.isLoading) {
    return <div className="card"><Spinner label="读取 AutoProxy 状态" /></div>;
  }

  if (statusQuery.isError) {
    return (
      <ErrorState
        title="无法连接 AutoProxy Admin API"
        message={`${errorMessage(statusQuery.error)}。请检查设备上的 AutoProxy 是否启动、端口是否正确，以及 [admin] listen 是否允许 BFF 访问。`}
        onRetry={() => {
          queryClient.invalidateQueries({ queryKey: qk.status(instanceId) });
          queryClient.invalidateQueries({ queryKey: qk.meta(instanceId) });
        }}
      />
    );
  }

  const status = statusQuery.data!;
  const versionInfo = parseVersionInfo(status.version);
  const meta = metaQuery.data;
  const limits = meta?.limits;

  return (
    <>
      <div className="stat-grid">
        <div className="stat">
          <div className="stat-label">运行时长</div>
          <div className="stat-value" style={{ fontSize: 17 }}>{formatUptime(status.uptime_secs)}</div>
          <div className="stat-note"><span className="good">●</span> 服务运行中</div>
        </div>
        <div className="stat">
          <div className="stat-label">规则</div>
          <div className="stat-value">
            {status.runtime.rules.toLocaleString('en-US')}
            <small>/ {limits?.max_rules.toLocaleString('en-US') ?? '—'}</small>
          </div>
          <div className="stat-note">当前 rev {status.revision}</div>
        </div>
        <div className="stat">
          <div className="stat-label">域名条目</div>
          <div className="stat-value">{status.runtime.domain_entries.toLocaleString('en-US')}</div>
          <div className="stat-note">{status.runtime.domain_sets} 个域名集</div>
        </div>
        <div className="stat">
          <div className="stat-label">Hosts</div>
          <div className="stat-value">{status.runtime.hosts.toLocaleString('en-US')}</div>
          <div className="stat-note">优先于规则</div>
        </div>
        <div className="stat">
          <div className="stat-label">GeoIP</div>
          <div className="stat-value">{status.runtime.mmdb_sets.toLocaleString('en-US')}</div>
          <div className="stat-note">MMDB 集合</div>
        </div>
        <div className="stat">
          <div className="stat-label">数据库</div>
          <div className="stat-value">{formatBytes(status.db_size)}</div>
          <div className="stat-note">SQLite · autoproxy.db</div>
        </div>
      </div>

      <div className="two-col">
        <div className="stack">
          <section className="card card-pad">
            <div className="panel-head" style={{ padding: 0, marginBottom: 10 }}>
              <div>
                <div className="panel-title"><Icon name="activity" />运行时</div>
                <div className="panel-sub">来自 /api/v1/status</div>
              </div>
              <CopyButton value={JSON.stringify(status, null, 2)} label="复制状态 JSON" />
            </div>
            <Kv label="版本" value={<span title={status.version}>{versionInfo.version}</span>} />
            {versionInfo.buildLabel ? (
              <Kv
                label="构建"
                value={<span title={status.version}>{versionInfo.buildLabel}</span>}
                copy={status.version}
              />
            ) : null}
            <Kv label="API" value={`${meta?.api_version ?? 'v1'} · auth ${meta?.auth ?? 'none'}`} />
            <Kv label="revision" value={String(status.revision)} />
            <Kv label="启动时间" value={formatDate(status.started_at)} plain />
            <Kv label="数据目录" value={status.data_dir} />
            <Kv label="数据库" value={status.db_path} />
            <Kv label="DNS 缓存" value={`${status.runtime.dns_cache_entries} 条`} />
          </section>

          <section className="card card-pad">
            <div className="panel-head" style={{ padding: 0, marginBottom: 10 }}>
              <div>
                <div className="panel-title"><Icon name="network" />监听器</div>
                <div className="panel-sub">静态配置，修改需要重启</div>
              </div>
            </div>
            <Kv label="HTTP" value={status.listeners.http} copy={status.listeners.http} />
            <Kv label="SOCKS5" value={status.listeners.socks5} copy={status.listeners.socks5} />
            <Kv label="DNS" value={status.listeners.dns} copy={status.listeners.dns} />
            <Kv
              label="Admin"
              value={`${status.listeners.admin.listen}${status.listeners.admin.enabled ? '' : ' · 已禁用'}`}
              copy={status.listeners.admin.listen}
            />
          </section>

          <section className="card card-pad">
            <div className="panel-head" style={{ padding: 0, marginBottom: 10 }}>
              <div>
                <div className="panel-title"><Icon name="route" />代理组</div>
                <div className="panel-sub">规则只选择组名；DNS / UDP 固定默认组</div>
              </div>
              <Button size="sm" icon="arrow-right" onClick={() => onNavigateTab('config')}>
                静态配置
              </Button>
            </div>
            {metaQuery.isError ? (
              <div className="banner warn">
                <Icon name="alert" />
                <span className="banner-text">无法读取 /api/v1/meta：{errorMessage(metaQuery.error)}</span>
              </div>
            ) : meta?.proxy_groups.length ? (
              meta.proxy_groups.map((group) => (
                <Kv
                  key={group.name}
                  label={group.is_default ? `${group.name} · 默认` : group.name}
                  value={`HTTP ${group.http} · SOCKS5 ${group.socks5}`}
                />
              ))
            ) : (
              <div className="empty-inline">没有读取到代理组。</div>
            )}
          </section>
        </div>

        <div className="stack">
          <section className="card card-pad">
            <div className="panel-head" style={{ padding: 0, marginBottom: 10 }}>
              <div>
                <div className="panel-title"><Icon name="zap" />管理入口</div>
                <div className="panel-sub">自动刷新状态；写入按 revision 保护</div>
              </div>
            </div>
            <div className="quick-list">
              <button className="quick-row" type="button" onClick={() => onNavigateTab('rules')}>
                <span className="quick-icon"><Icon name="route" /></span>
                <span><div className="quick-label">规则</div><div className="quick-sub">{status.runtime.rules} 条 · 按顺序匹配</div></span>
                <Icon name="chevron-right" className="chev" />
              </button>
              <button className="quick-row" type="button" onClick={() => onNavigateTab('domains')}>
                <span className="quick-icon"><Icon name="layers" /></span>
                <span><div className="quick-label">域名集</div><div className="quick-sub">{status.runtime.domain_sets} 个 · {status.runtime.domain_entries.toLocaleString('en-US')} 条</div></span>
                <Icon name="chevron-right" className="chev" />
              </button>
              <button className="quick-row" type="button" onClick={() => onNavigateTab('hosts')}>
                <span className="quick-icon"><Icon name="network" /></span>
                <span><div className="quick-label">Hosts</div><div className="quick-sub">{status.runtime.hosts} 条覆盖</div></span>
                <Icon name="chevron-right" className="chev" />
              </button>
              <button className="quick-row" type="button" onClick={() => onNavigateTab('geoip')}>
                <span className="quick-icon"><Icon name="globe" /></span>
                <span><div className="quick-label">GeoIP</div><div className="quick-sub">{status.runtime.mmdb_sets} 个 MMDB</div></span>
                <Icon name="chevron-right" className="chev" />
              </button>
              <button className="quick-row" type="button" onClick={onOpenDecision}>
                <span className="quick-icon"><Icon name="target" /></span>
                <span><div className="quick-label">决策测试</div><div className="quick-sub">使用当前已保存规则</div></span>
                <Icon name="chevron-right" className="chev" />
              </button>
            </div>
          </section>

          {limits ? (
            <section className="card card-pad">
              <div className="panel-head" style={{ padding: 0, marginBottom: 10 }}>
                <div>
                  <div className="panel-title"><Icon name="shield" />服务端限制</div>
                  <div className="panel-sub">来自 /api/v1/meta</div>
                </div>
              </div>
              <Kv label="规则" value={limits.max_rules.toLocaleString('en-US')} />
              <Kv label="单集条目" value={limits.max_domain_entries_per_set.toLocaleString('en-US')} />
              <Kv label="文本导入" value={formatBytes(limits.max_import_bytes)} />
              <Kv label="MMDB" value={formatBytes(limits.max_mmdb_bytes)} />
            </section>
          ) : null}

          <div className="banner info">
            <Icon name="info" />
            <span className="banner-text">
              本页只展示 AutoProxy 管理 API 实际返回的数据。流量和连接指标由 OTel 导出，不在控制台伪造趋势图。
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
