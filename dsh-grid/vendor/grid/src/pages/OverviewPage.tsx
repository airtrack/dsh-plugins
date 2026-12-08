import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type {
  AutoproxyInstanceView,
  Device,
  GatewaysocksInstanceView,
  GatewaysocksMeta,
  StunnelInstanceView,
  StunnelMeta,
  StunnelStatus,
} from '../../shared/types';
import { DeviceFormModal } from '../components/DeviceFormModal';
import { GatewaysocksInstanceFormModal } from '../components/GatewaysocksInstanceFormModal';
import { InstanceFormModal } from '../components/InstanceFormModal';
import { StunnelInstanceFormModal } from '../components/StunnelInstanceFormModal';
import { Icon } from '../components/Icon';
import {
  Button,
  EmptyState,
  ErrorState,
  PageHead,
  Spinner,
  useDocumentTitle,
} from '../components/primitives';
import {
  useGatewaysocksMetas,
  useInventory,
  useStatuses,
  useStunnelMetas,
  useStunnelStatuses,
} from '../lib/queries';
import { errorMessage, formatUptime, parseVersionInfo } from '../lib/format';
import { gatewaysocksLabel } from '../lib/gatewaysocks';
import { stunnelHealth, stunnelLabel, stunnelRoleLabel } from '../lib/stunnel';

export function OverviewPage() {
  useDocumentTitle('总览');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const inventory = useInventory();
  const autoproxyInstances = inventory.data?.autoproxyInstances ?? [];
  const gatewaysocksInstances = inventory.data?.gatewaysocksInstances ?? [];
  const stunnelInstances = inventory.data?.stunnelInstances ?? [];
  const devices = inventory.data?.devices ?? [];
  const statuses = useStatuses(autoproxyInstances);
  const gatewaysocksMetas = useGatewaysocksMetas(gatewaysocksInstances);
  const stunnelMetas = useStunnelMetas(stunnelInstances);
  const stunnelStatuses = useStunnelStatuses(stunnelInstances);

  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [instanceModalOpen, setInstanceModalOpen] = useState(false);
  const [gatewaysocksModalOpen, setGatewaysocksModalOpen] = useState(false);
  const [stunnelModalOpen, setStunnelModalOpen] = useState(false);
  const [defaultDeviceId, setDefaultDeviceId] = useState<string | undefined>();
  const [gatewaysocksDefaultDeviceId, setGatewaysocksDefaultDeviceId] = useState<
    string | undefined
  >();
  const [stunnelDefaultDeviceId, setStunnelDefaultDeviceId] = useState<string | undefined>();

  const statusByInstance = useMemo(() => {
    const map = new Map<string, (typeof statuses)[number]>();
    autoproxyInstances.forEach((instance, index) => map.set(instance.id, statuses[index]));
    return map;
  }, [autoproxyInstances, statuses]);

  const metaByInstance = useMemo(() => {
    const map = new Map<string, (typeof gatewaysocksMetas)[number]>();
    gatewaysocksInstances.forEach((instance, index) =>
      map.set(instance.id, gatewaysocksMetas[index])
    );
    return map;
  }, [gatewaysocksInstances, gatewaysocksMetas]);

  const stunnelByInstance = useMemo(() => {
    const map = new Map<
      string,
      {
        meta: (typeof stunnelMetas)[number];
        status: (typeof stunnelStatuses)[number];
      }
    >();
    stunnelInstances.forEach((instance, index) =>
      map.set(instance.id, {
        meta: stunnelMetas[index],
        status: stunnelStatuses[index],
      })
    );
    return map;
  }, [stunnelInstances, stunnelMetas, stunnelStatuses]);

  const autoproxyOnline = statuses.filter((status) => status.isSuccess).length;
  const gatewaysocksOnline = gatewaysocksMetas.filter((query) => query.isSuccess).length;
  const stunnelOnline = stunnelInstances.filter(
    (_, index) => stunnelMetas[index]?.isSuccess && stunnelStatuses[index]?.isSuccess
  ).length;
  const totalInstances =
    autoproxyInstances.length + gatewaysocksInstances.length + stunnelInstances.length;
  const onlineInstances = autoproxyOnline + gatewaysocksOnline + stunnelOnline;
  const checking =
    statuses.some((status) => status.isLoading) ||
    gatewaysocksMetas.some((query) => query.isLoading) ||
    stunnelMetas.some((query) => query.isLoading) ||
    stunnelStatuses.some((query) => query.isLoading);
  const hasError =
    statuses.some((status) => status.isError) ||
    gatewaysocksMetas.some((query) => query.isError) ||
    stunnelMetas.some((query) => query.isError) ||
    stunnelStatuses.some((query) => query.isError);
  const loading = inventory.isLoading;

  const rulesTotal = statuses.reduce(
    (total, status) => (status.isSuccess ? total + status.data.runtime.rules : total),
    0
  );
  const entriesTotal = statuses.reduce(
    (total, status) => (status.isSuccess ? total + status.data.runtime.domain_entries : total),
    0
  );

  const downInstances = [
    ...autoproxyInstances.flatMap((instance, index) =>
      statuses[index]?.isError ? [`AutoProxy · ${instance.device.name}`] : []
    ),
    ...gatewaysocksInstances.flatMap((instance, index) => {
      if (!gatewaysocksMetas[index]?.isError) return [];
      const meta = gatewaysocksMetas[index]?.data;
      return [
        `Gatewaysocks · ${instance.device.name} · ${gatewaysocksLabel(instance, meta)}`,
      ];
    }),
    ...stunnelInstances.flatMap((instance, index) => {
      if (!stunnelMetas[index]?.isError && !stunnelStatuses[index]?.isError) return [];
      const meta = stunnelMetas[index]?.data;
      return [`STunnel · ${instance.device.name} · ${stunnelLabel(instance, meta)}`];
    }),
  ];

  const stunnelWarnings = stunnelInstances.flatMap((instance, index) => {
    const metaQuery = stunnelMetas[index];
    const statusQuery = stunnelStatuses[index];
    if (metaQuery?.isError || statusQuery?.isError) return [];
    const health = stunnelHealth(metaQuery, statusQuery);
    if (health.tone !== 'warning') return [];
    return [
      `STunnel · ${instance.device.name} · ${stunnelLabel(instance, metaQuery?.data)}：${health.issue ?? health.label}`,
    ];
  });

  const firstError =
    statuses.find((status) => status.isError)?.error ??
    gatewaysocksMetas.find((query) => query.isError)?.error ??
    stunnelMetas.find((query) => query.isError)?.error ??
    stunnelStatuses.find((query) => query.isError)?.error;

  function openAddInstance(deviceId?: string) {
    setDefaultDeviceId(deviceId);
    setInstanceModalOpen(true);
  }

  function openAddGatewaysocks(deviceId?: string) {
    setGatewaysocksDefaultDeviceId(deviceId);
    setGatewaysocksModalOpen(true);
  }

  function openAddStunnel(deviceId?: string) {
    setStunnelDefaultDeviceId(deviceId);
    setStunnelModalOpen(true);
  }

  if (loading) {
    return (
      <>
        <PageHead eyebrow="工作台" title="总览" intro="正在读取本地清单…" />
        <div className="overview-stats">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="card stat">
              <div className="skeleton skeleton-line w40" />
              <div className="skeleton skeleton-line w60" style={{ height: 22 }} />
            </div>
          ))}
        </div>
        <Spinner label="加载设备与实例" />
      </>
    );
  }

  if (inventory.isError) {
    return (
      <>
        <PageHead eyebrow="工作台" title="总览" />
        <ErrorState
          title="无法读取控制台清单"
          message={errorMessage(inventory.error)}
          onRetry={() => inventory.refetch()}
        />
      </>
    );
  }

  const noDevices = devices.length === 0;
  const noInstances = totalInstances === 0;

  return (
    <>
      <PageHead
        eyebrow="工作台"
        title="总览"
        intro={
          <>
            {devices.length} 台设备 · {autoproxyInstances.length} 个 AutoProxy ·{' '}
            {gatewaysocksInstances.length} 个 Gatewaysocks · {stunnelInstances.length} 个 STunnel
            {totalInstances > 0 ? <> · 每 30 秒刷新一次实例状态</> : null}
          </>
        }
        actions={
          <>
            <Button icon="plus" onClick={() => setDeviceModalOpen(true)}>
              添加设备
            </Button>
            {noDevices ? null : (
              <>
                <Button variant="primary" icon="target" onClick={() => openAddInstance()}>
                  添加 AutoProxy 实例
                </Button>
                <Button icon="network" onClick={() => openAddGatewaysocks()}>
                  添加 Gatewaysocks 实例
                </Button>
                <Button icon="shield" onClick={() => openAddStunnel()}>
                  添加 STunnel 实例
                </Button>
              </>
            )}
          </>
        }
      />

      {noDevices ? (
        <EmptyState
          icon="server"
          title="先添加第一台设备"
          description="设备包含名称和 IP。AutoProxy、Gatewaysocks 和 STunnel 实例都通过「设备 IP + 端口」访问。"
          actions={
            <Button variant="primary" icon="plus" onClick={() => setDeviceModalOpen(true)}>
              添加设备
            </Button>
          }
        />
      ) : noInstances ? (
        <EmptyState
          icon="target"
          title="设备已就绪，还差服务实例"
          description={
            <>
              为设备添加 AutoProxy、Gatewaysocks 或 STunnel 实例。AutoProxy
              每台设备一个实例；Gatewaysocks 和 STunnel 一台设备可以添加多个实例。
            </>
          }
          actions={
            <>
              <Button variant="primary" icon="plus" onClick={() => openAddInstance()}>
                添加 AutoProxy 实例
              </Button>
              <Button icon="plus" onClick={() => openAddGatewaysocks()}>
                添加 Gatewaysocks 实例
              </Button>
              <Button icon="plus" onClick={() => openAddStunnel()}>
                添加 STunnel 实例
              </Button>
              <Link className="btn" to="/devices">
                管理设备
              </Link>
            </>
          }
        />
      ) : (
        <>
          {checking ? (
            <div className="banner info">
              <span className="spinner" />
              <span className="banner-text">正在连接服务实例，首次加载可能需要几秒…</span>
            </div>
          ) : onlineInstances === totalInstances ? (
            <section className="health-banner">
              <div className="health-main">
                <div className="pulse-orb">
                  <Icon name="check" />
                </div>
                <div>
                  <div className="health-title">所有服务实例可访问</div>
                  <div className="health-sub">
                    {onlineInstances}/{totalInstances} 个实例在线 · 通过 BFF 访问设备上的服务 API
                  </div>
                </div>
              </div>
              <div className="health-metrics">
                <div className="metric">
                  <div className="metric-label">设备</div>
                  <div className="metric-value">{devices.length}</div>
                </div>
                <div className="metric">
                  <div className="metric-label">实例</div>
                  <div className="metric-value">{totalInstances}</div>
                </div>
                <div className="metric">
                  <div className="metric-label">在线</div>
                  <div className="metric-value">
                    {onlineInstances}
                    <span> / {totalInstances}</span>
                  </div>
                </div>
                <div className="metric">
                  <div className="metric-label">规则</div>
                  <div className="metric-value">
                    {autoproxyInstances.length ? rulesTotal.toLocaleString('en-US') : '—'}
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <div className="banner danger">
              <Icon name="alert" />
              <div className="banner-text">
                <strong style={{ color: 'var(--text)' }}>
                  {totalInstances - onlineInstances} 个服务实例无法连接。
                </strong>{' '}
                检查服务是否启动、设备 IP / 端口是否正确，以及服务监听地址是否允许 BFF 访问。
                {downInstances.length > 0 ? (
                  <div className="help-text">{downInstances.join(' · ')}</div>
                ) : null}
                {firstError ? (
                  <div className="help-text">{errorMessage(firstError)}</div>
                ) : null}
              </div>
              <div className="banner-actions">
                <Button
                  size="sm"
                  icon="refresh"
                  onClick={() => {
                    queryClient.invalidateQueries({ queryKey: ['autoproxy'] });
                    queryClient.invalidateQueries({ queryKey: ['gatewaysocks'] });
                    queryClient.invalidateQueries({ queryKey: ['stunnel'] });
                  }}
                >
                  重试
                </Button>
              </div>
            </div>
          )}

          {stunnelWarnings.length > 0 ? (
            <div className="banner warn mt-12">
              <Icon name="alert" />
              <div className="banner-text">
                <strong style={{ color: 'var(--text)' }}>STunnel 隧道存在异常。</strong>
                <div className="help-text">{stunnelWarnings.join(' · ')}</div>
              </div>
            </div>
          ) : null}

          <div className="overview-stats">
            <div className="stat">
              <div className="stat-label">设备</div>
              <div className="stat-value">{devices.length}</div>
              <div className="stat-note">名称 + IP</div>
            </div>
            <div className="stat">
              <div className="stat-label">服务实例</div>
              <div className="stat-value">{totalInstances}</div>
              <div className="stat-note">
                AP {autoproxyInstances.length} · GS {gatewaysocksInstances.length} · ST{' '}
                {stunnelInstances.length}
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">在线</div>
              <div className="stat-value">
                {onlineInstances}
                <span className="unit">/ {totalInstances}</span>
              </div>
              <div className="stat-note">
                {checking ? (
                  '正在检查…'
                ) : onlineInstances === totalInstances ? (
                  <span className="good">全部可访问</span>
                ) : (
                  <span className="bad">部分不可达</span>
                )}
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">AutoProxy 规则</div>
              <div className="stat-value">
                {autoproxyInstances.length ? rulesTotal.toLocaleString('en-US') : '—'}
              </div>
              <div className="stat-note">
                {autoproxyInstances.length
                  ? `${entriesTotal.toLocaleString('en-US')} 条域名条目`
                  : '未配置 AutoProxy'}
              </div>
            </div>
          </div>

          <section className="card matrix-card">
            <div className="matrix-head">
              <div>
                <div className="panel-title">
                  <Icon name="layers" />
                  服务矩阵
                </div>
                <div className="panel-sub">行是服务，列是设备；点击单元格进入实例</div>
              </div>
              <div className="legend">
                <span>
                  <span className="dot healthy" />
                  在线
                </span>
                <span>
                  <span className="dot warning" />
                  异常 / 降级
                </span>
                <span>
                  <span className="dot danger" />
                  不可达
                </span>
                <span>
                  <span className="dot" />
                  未配置
                </span>
              </div>
            </div>
            <div className="matrix-scroll">
              <table className="matrix">
                <thead>
                  <tr>
                    <th>服务</th>
                    {devices.map((device) => (
                      <th key={device.id}>
                        <div className="matrix-th-device">{device.name}</div>
                        <div className="matrix-th-ip">{device.ip}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <div className="svc-cell">
                        <span className="svc-mark tone-mint">AP</span>
                        <div>
                          <div className="svc-name">AutoProxy</div>
                          <div className="svc-kind">规则分流</div>
                        </div>
                      </div>
                    </td>
                    {devices.map((device) => {
                      const index = autoproxyInstances.findIndex(
                        (instance) => instance.deviceId === device.id
                      );
                      if (index < 0) {
                        return (
                          <td key={device.id}>
                            <span className="matrix-cell empty">
                              <span className="matrix-device-label">
                                <span>{device.name}</span>
                                <span className="mono">{device.ip}</span>
                              </span>
                              <span className="matrix-empty-dash" aria-hidden="true">—</span>
                              <span className="matrix-empty-text">未配置</span>
                            </span>
                          </td>
                        );
                      }
                      const instance = autoproxyInstances[index];
                      const query = statuses[index];
                      const status = query?.isSuccess ? query.data : undefined;
                      const tone = query?.isError ? 'danger' : query?.isSuccess ? 'healthy' : '';
                      return (
                        <td key={device.id}>
                          <Link
                            className={`matrix-cell ${tone ? `is-${tone}` : ''}`.trim()}
                            to={`/autoproxy?instance=${encodeURIComponent(instance.id)}`}
                          >
                            <span className={`dot ${tone}`} />
                            <div className="matrix-cell-body">
                              <div className="matrix-device-label">
                                <span>{device.name}</span>
                                <span className="mono">{device.ip}</span>
                              </div>
                              <div className="cell-main">
                                {status
                                  ? `rev ${status.revision}`
                                  : query?.isError
                                    ? '不可达'
                                    : '检查中'}
                              </div>
                              <div className="cell-sub">
                                {status
                                  ? `${status.runtime.rules} 规则 · ${status.runtime.domain_entries} 域名`
                                  : instance.endpoint}
                              </div>
                            </div>
                            <Icon name="chevron-right" className="matrix-cell-arrow" />
                          </Link>
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <td>
                      <div className="svc-cell">
                        <span className="svc-mark tone-blue">GS</span>
                        <div>
                          <div className="svc-name">Gatewaysocks</div>
                          <div className="svc-kind">TCP / UDP 网关</div>
                        </div>
                      </div>
                    </td>
                    {devices.map((device) => {
                      const deviceInstances = gatewaysocksInstances
                        .map((instance, index) => ({ instance, index }))
                        .filter((entry) => entry.instance.deviceId === device.id);
                      if (deviceInstances.length === 0) {
                        return (
                          <td key={device.id}>
                            <span className="matrix-cell empty">
                              <span className="matrix-device-label">
                                <span>{device.name}</span>
                                <span className="mono">{device.ip}</span>
                              </span>
                              <span className="matrix-empty-dash" aria-hidden="true">—</span>
                              <span className="matrix-empty-text">未配置</span>
                            </span>
                          </td>
                        );
                      }
                      const online = deviceInstances.filter(
                        (entry) => gatewaysocksMetas[entry.index]?.isSuccess
                      ).length;
                      const anyError = deviceInstances.some(
                        (entry) => gatewaysocksMetas[entry.index]?.isError
                      );
                      const settled = deviceInstances.every((entry) => {
                        const query = gatewaysocksMetas[entry.index];
                        return query?.isSuccess || query?.isError;
                      });
                      const tone = anyError
                        ? 'danger'
                        : online === deviceInstances.length
                          ? 'healthy'
                          : '';
                      const labels = deviceInstances
                        .map((entry) =>
                          gatewaysocksLabel(
                            entry.instance,
                            gatewaysocksMetas[entry.index]?.data
                          )
                        )
                        .join('、');
                      return (
                        <td key={device.id}>
                          <Link
                            className={`matrix-cell ${tone ? `is-${tone}` : ''}`.trim()}
                            to={`/gatewaysocks?instance=${encodeURIComponent(deviceInstances[0].instance.id)}`}
                          >
                            <span className={`dot ${tone}`} />
                            <div className="matrix-cell-body">
                              <div className="matrix-device-label">
                                <span>{device.name}</span>
                                <span className="mono">{device.ip}</span>
                              </div>
                              <div className="cell-main">
                                {!settled
                                  ? '检查中'
                                  : online === deviceInstances.length
                                    ? `${online} 个在线`
                                    : `${online}/${deviceInstances.length} 在线`}
                              </div>
                              <div className="cell-sub">{labels}</div>
                            </div>
                            <Icon name="chevron-right" className="matrix-cell-arrow" />
                          </Link>
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <td>
                      <div className="svc-cell">
                        <span className="svc-mark tone-violet">ST</span>
                        <div>
                          <div className="svc-name">STunnel</div>
                          <div className="svc-kind">加密隧道</div>
                        </div>
                      </div>
                    </td>
                    {devices.map((device) => {
                      const deviceInstances = stunnelInstances
                        .map((instance, index) => ({ instance, index }))
                        .filter((entry) => entry.instance.deviceId === device.id);
                      if (deviceInstances.length === 0) {
                        return (
                          <td key={device.id}>
                            <span className="matrix-cell empty">
                              <span className="matrix-device-label">
                                <span>{device.name}</span>
                                <span className="mono">{device.ip}</span>
                              </span>
                              <span className="matrix-empty-dash" aria-hidden="true">—</span>
                              <span className="matrix-empty-text">未配置</span>
                            </span>
                          </td>
                        );
                      }
                      const healths = deviceInstances.map((entry) =>
                        stunnelHealth(stunnelMetas[entry.index], stunnelStatuses[entry.index])
                      );
                      const online = healths.filter(
                        (item) => item.tone === 'healthy' || item.tone === 'warning'
                      ).length;
                      const anyDanger = healths.some((item) => item.tone === 'danger');
                      const anyWarning = healths.some((item) => item.tone === 'warning');
                      const settled = deviceInstances.every((entry) => {
                        const metaQ = stunnelMetas[entry.index];
                        const statusQ = stunnelStatuses[entry.index];
                        return (metaQ?.isSuccess || metaQ?.isError) && (statusQ?.isSuccess || statusQ?.isError);
                      });
                      const tone = anyDanger
                        ? 'danger'
                        : anyWarning
                          ? 'warning'
                          : online === deviceInstances.length
                            ? 'healthy'
                            : '';
                      const mainText = !settled
                        ? '检查中'
                        : anyDanger
                          ? `${online}/${deviceInstances.length} 在线`
                          : anyWarning
                            ? deviceInstances.length === 1
                              ? healths[0].label
                              : `${online} 个在线（有异常）`
                            : deviceInstances.length === 1
                              ? healths[0].label
                              : `${online} 个在线`;
                      const labels = deviceInstances
                        .map((entry) =>
                          stunnelLabel(entry.instance, stunnelMetas[entry.index]?.data)
                        )
                        .join('、');
                      return (
                        <td key={device.id}>
                          <Link
                            className={`matrix-cell ${tone ? `is-${tone}` : ''}`.trim()}
                            to={`/stunnel?instance=${encodeURIComponent(deviceInstances[0].instance.id)}`}
                          >
                            <span className={`dot ${tone}`} />
                            <div className="matrix-cell-body">
                              <div className="matrix-device-label">
                                <span>{device.name}</span>
                                <span className="mono">{device.ip}</span>
                              </div>
                              <div className="cell-main">{mainText}</div>
                              <div className="cell-sub">{labels}</div>
                            </div>
                            <Icon name="chevron-right" className="matrix-cell-arrow" />
                          </Link>
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <div className="device-grid real-grid">
            {devices.map((device) => {
              const deviceAutoproxy = autoproxyInstances.filter(
                (instance) => instance.deviceId === device.id
              );
              const deviceGatewaysocks = gatewaysocksInstances.filter(
                (instance) => instance.deviceId === device.id
              );
              const deviceStunnel = stunnelInstances.filter(
                (instance) => instance.deviceId === device.id
              );
              return (
                <DeviceSummaryCard
                  key={device.id}
                  device={device}
                  autoproxyInstances={deviceAutoproxy}
                  gatewaysocksInstances={deviceGatewaysocks}
                  stunnelInstances={deviceStunnel}
                  statusByInstance={statusByInstance}
                  metaByInstance={metaByInstance}
                  stunnelByInstance={stunnelByInstance}
                  onAddInstance={() => openAddInstance(device.id)}
                  onAddGatewaysocks={() => openAddGatewaysocks(device.id)}
                  onAddStunnel={() => openAddStunnel(device.id)}
                />
              );
            })}
          </div>

          {autoproxyInstances.length > 0 ? (
            <section className="card mt-16" style={{ overflow: 'hidden' }}>
              <div className="panel-head">
                <div>
                  <div className="panel-title">
                    <Icon name="target" />
                    AutoProxy 实例
                  </div>
                  <div className="panel-sub">状态来自 /api/v1/status；点击实例进入管理</div>
                </div>
                <Button size="sm" icon="plus" onClick={() => openAddInstance()}>
                  添加实例
                </Button>
              </div>
              <div style={{ padding: '10px 0 0' }}>
                <div className="table-scroll">
                  <table className="instances-table">
                    <thead>
                      <tr>
                        <th>设备</th>
                        <th>地址</th>
                        <th>状态</th>
                        <th>版本</th>
                        <th>规则</th>
                        <th>域名条目</th>
                        <th>运行时长</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {autoproxyInstances.map((instance) => {
                        const statusQuery = statusByInstance.get(instance.id);
                        const status = statusQuery?.isSuccess ? statusQuery.data : undefined;
                        const error = statusQuery?.isError;
                        const versionInfo = parseVersionInfo(status?.version);
                        return (
                          <tr key={instance.id}>
                            <td data-label="设备">
                              <div className="instance-device-cell">
                                <div className="device-icon">
                                  <Icon name="server" />
                                </div>
                                <div>
                                  <div className="instance-device-name">
                                    {instance.device.name}
                                  </div>
                                  <div className="instance-device-meta">
                                    {instance.device.ip}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td data-label="地址">
                              <span className="endpoint endpoint-strong">
                                {instance.endpoint}
                              </span>
                            </td>
                            <td data-label="状态">
                              <div className="instance-status-cell">
                                <span
                                  className={`dot ${error ? 'danger' : status ? 'healthy' : ''}`}
                                />
                                {error ? '不可达' : status ? '在线' : '检查中'}
                              </div>
                            </td>
                            <td data-label="版本">
                              <span className="mono-small" title={status?.version}>
                                {versionInfo.version}
                              </span>
                              {status ? (
                                <div
                                  className="faint mono"
                                  style={{ fontSize: 9.5, marginTop: 1 }}
                                >
                                  rev {status.revision}
                                  {versionInfo.buildShort
                                    ? ` · ${versionInfo.buildShort}`
                                    : ''}
                                </div>
                              ) : null}
                            </td>
                            <td data-label="规则">
                              <span className="mono-small">
                                {status ? status.runtime.rules.toLocaleString('en-US') : '—'}
                              </span>
                            </td>
                            <td data-label="域名条目">
                              <span className="mono-small">
                                {status
                                  ? status.runtime.domain_entries.toLocaleString('en-US')
                                  : '—'}
                              </span>
                            </td>
                            <td data-label="运行时长">
                              <span className="mono-small">
                                {status ? formatUptime(status.uptime_secs) : '—'}
                              </span>
                            </td>
                            <td className="text-right table-action-cell" data-label="">
                              <button
                                className="btn-link"
                                type="button"
                                onClick={() =>
                                  navigate(
                                    `/autoproxy?instance=${encodeURIComponent(instance.id)}`
                                  )
                                }
                              >
                                打开 <Icon name="arrow-right" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="table-foot">
                <span>规则和域名条目来自 AutoProxy 的 /api/v1/status。</span>
                {statuses.some((status) => status.isError) ? (
                  <span style={{ color: 'var(--block)' }}>有实例不可达</span>
                ) : null}
              </div>
            </section>
          ) : null}

          {gatewaysocksInstances.length > 0 ? (
            <section className="card mt-16" style={{ overflow: 'hidden' }}>
              <div className="panel-head">
                <div>
                  <div className="panel-title">
                    <Icon name="network" />
                    Gatewaysocks 实例
                  </div>
                  <div className="panel-sub">
                    只读；状态来自 /meta，一台设备可以有多个实例
                  </div>
                </div>
                <Button size="sm" icon="plus" onClick={() => openAddGatewaysocks()}>
                  添加实例
                </Button>
              </div>
              <div style={{ padding: '10px 0 0' }}>
                <div className="table-scroll">
                  <table className="instances-table">
                    <thead>
                      <tr>
                        <th>设备</th>
                        <th>实例</th>
                        <th>访问地址</th>
                        <th>状态</th>
                        <th>网关 IP</th>
                        <th>接口</th>
                        <th>版本</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {gatewaysocksInstances.map((instance, index) => {
                        const query = gatewaysocksMetas[index];
                        const meta = query?.isSuccess ? query.data : undefined;
                        const error = query?.isError;
                        const versionInfo = parseVersionInfo(meta?.version_string);
                        return (
                          <tr key={instance.id}>
                            <td data-label="设备">
                              <div className="instance-device-cell">
                                <div className="device-icon">
                                  <Icon name="server" />
                                </div>
                                <div>
                                  <div className="instance-device-name">
                                    {instance.device.name}
                                  </div>
                                  <div className="instance-device-meta">
                                    {instance.device.ip}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td data-label="实例">
                              <span className="mono-small">
                                {gatewaysocksLabel(instance, meta)}
                              </span>
                            </td>
                            <td data-label="访问地址">
                              <span className="endpoint endpoint-strong">
                                {instance.endpoint}
                              </span>
                            </td>
                            <td data-label="状态">
                              <div className="instance-status-cell">
                                <span
                                  className={`dot ${error ? 'danger' : meta ? 'healthy' : ''}`}
                                />
                                {error ? '不可达' : meta ? '在线' : '检查中'}
                              </div>
                            </td>
                            <td data-label="网关 IP">
                              <span className="mono-small">{meta?.gateway_ip ?? '—'}</span>
                            </td>
                            <td data-label="接口">
                              <span className="mono-small">{meta?.interface || '—'}</span>
                            </td>
                            <td data-label="版本">
                              <span className="mono-small" title={meta?.version_string}>
                                {versionInfo.version}
                              </span>
                              {meta ? (
                                <div
                                  className="faint mono"
                                  style={{ fontSize: 9.5, marginTop: 1 }}
                                >
                                  API v{meta.api_version}
                                </div>
                              ) : null}
                            </td>
                            <td className="text-right table-action-cell" data-label="">
                              <button
                                className="btn-link"
                                type="button"
                                onClick={() =>
                                  navigate(
                                    `/gatewaysocks?instance=${encodeURIComponent(instance.id)}`
                                  )
                                }
                              >
                                打开 <Icon name="arrow-right" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="table-foot">
                <span>显示网关 IP、接口和版本；TCP / UDP 连接明细在实例页查看。</span>
                {gatewaysocksMetas.some((query) => query.isError) ? (
                  <span style={{ color: 'var(--block)' }}>有实例不可达</span>
                ) : null}
              </div>
            </section>
          ) : null}

          {stunnelInstances.length > 0 ? (
            <section className="card mt-16" style={{ overflow: 'hidden' }}>
              <div className="panel-head">
                <div>
                  <div className="panel-title">
                    <Icon name="shield" />
                    STunnel 实例
                  </div>
                  <div className="panel-sub">
                    只读；状态来自 /meta 与 /status，支持 client 与 server
                  </div>
                </div>
                <Button size="sm" icon="plus" onClick={() => openAddStunnel()}>
                  添加实例
                </Button>
              </div>
              <div style={{ padding: '10px 0 0' }}>
                <div className="table-scroll">
                  <table className="instances-table">
                    <thead>
                      <tr>
                        <th>设备</th>
                        <th>实例</th>
                        <th>访问地址</th>
                        <th>状态</th>
                        <th>角色 / 隧道</th>
                        <th>活跃连接</th>
                        <th>版本</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {stunnelInstances.map((instance, index) => {
                        const metaQ = stunnelMetas[index];
                        const statusQ = stunnelStatuses[index];
                        const meta = metaQ?.isSuccess ? metaQ.data : undefined;
                        const status = statusQ?.isSuccess ? statusQ.data : undefined;
                        const health = stunnelHealth(metaQ, statusQ);
                        return (
                          <tr key={instance.id}>
                            <td data-label="设备">
                              <div className="instance-device-cell">
                                <div className="device-icon">
                                  <Icon name="server" />
                                </div>
                                <div>
                                  <div className="instance-device-name">
                                    {instance.device.name}
                                  </div>
                                  <div className="instance-device-meta">
                                    {instance.device.ip}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td data-label="实例">
                              <span className="mono-small">
                                {stunnelLabel(instance, meta)}
                              </span>
                            </td>
                            <td data-label="访问地址">
                              <span className="endpoint endpoint-strong">
                                {instance.endpoint}
                              </span>
                            </td>
                            <td data-label="状态">
                              <div className="instance-status-cell">
                                <span className={`dot ${health.tone}`.trim()} />
                                {health.label}
                              </div>
                            </td>
                            <td data-label="角色 / 隧道">
                              <span className="mono-small">
                                {meta
                                  ? meta.role === 'client'
                                    ? `${stunnelRoleLabel(meta.role)} · ${meta.config.tunnel_type}`
                                    : `${stunnelRoleLabel(meta.role)} · tlstcp + ${meta.config.quic.server_type}`
                                  : '—'}
                              </span>
                              {meta?.role === 'client' && meta.config.tunnel_type === 'hybrid' ? (
                                <div
                                  className="faint mono"
                                  style={{ fontSize: 9.5, marginTop: 1 }}
                                >
                                  {status?.role === 'client' && status.hybrid
                                    ? `当前 ${status.hybrid.active_transport} · 主用 ${status.hybrid.quic_backend}`
                                    : meta.config.hybrid
                                      ? `主用 ${meta.config.hybrid.quic_backend} / tlstcp`
                                      : null}
                                </div>
                              ) : null}
                            </td>
                            <td data-label="活跃连接">
                              <span className="mono-small">
                                {status
                                  ? status.role === 'client'
                                    ? `代理 ${status.active_connections.proxy.total} · 传输 ${status.active_connections.transport.total}`
                                    : `传输 ${status.active_connections.transport.total}`
                                  : '—'}
                              </span>
                            </td>
                            <td data-label="版本">
                              <span className="mono-small" title={meta?.version}>
                                {meta ? meta.build.pkg_version : '—'}
                              </span>
                              {meta?.build.commit ? (
                                <div
                                  className="faint mono"
                                  style={{ fontSize: 9.5, marginTop: 1 }}
                                >
                                  {meta.build.commit}
                                  {meta.build.git_clean ? '' : '*'}
                                </div>
                              ) : null}
                            </td>
                            <td className="text-right table-action-cell" data-label="">
                              <button
                                className="btn-link"
                                type="button"
                                onClick={() =>
                                  navigate(`/stunnel?instance=${encodeURIComponent(instance.id)}`)
                                }
                              >
                                打开 <Icon name="arrow-right" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="table-foot">
                <span>显示隧道连接状态、活跃连接和版本；完整配置与反向代理在实例页查看。</span>
                {stunnelMetas.some((q) => q.isError) || stunnelStatuses.some((q) => q.isError) ? (
                  <span style={{ color: 'var(--block)' }}>有实例不可达</span>
                ) : null}
              </div>
            </section>
          ) : null}

          {hasError ? (
            <div className="help-text mt-12">
              不可达的实例仍保留在清单中；恢复服务后状态会自动更新。
            </div>
          ) : null}
        </>
      )}

      <DeviceFormModal
        open={deviceModalOpen}
        onClose={() => setDeviceModalOpen(false)}
        onSaved={() => undefined}
      />
      <InstanceFormModal
        open={instanceModalOpen}
        devices={devices}
        instances={autoproxyInstances}
        defaultDeviceId={defaultDeviceId}
        onClose={() => setInstanceModalOpen(false)}
        onSaved={(instance) => {
          navigate(`/autoproxy?instance=${encodeURIComponent(instance.id)}`);
        }}
        onNeedDevice={() => {
          setInstanceModalOpen(false);
          setDeviceModalOpen(true);
        }}
      />
      <GatewaysocksInstanceFormModal
        open={gatewaysocksModalOpen}
        devices={devices}
        instances={gatewaysocksInstances}
        defaultDeviceId={gatewaysocksDefaultDeviceId}
        onClose={() => setGatewaysocksModalOpen(false)}
        onSaved={(instance) => {
          navigate(`/gatewaysocks?instance=${encodeURIComponent(instance.id)}`);
        }}
        onNeedDevice={() => {
          setGatewaysocksModalOpen(false);
          setDeviceModalOpen(true);
        }}
      />
      <StunnelInstanceFormModal
        open={stunnelModalOpen}
        devices={devices}
        instances={stunnelInstances}
        defaultDeviceId={stunnelDefaultDeviceId}
        onClose={() => setStunnelModalOpen(false)}
        onSaved={(instance) => {
          navigate(`/stunnel?instance=${encodeURIComponent(instance.id)}`);
        }}
        onNeedDevice={() => {
          setStunnelModalOpen(false);
          setDeviceModalOpen(true);
        }}
      />
    </>
  );
}

function DeviceSummaryCard({
  device,
  autoproxyInstances,
  gatewaysocksInstances,
  stunnelInstances,
  statusByInstance,
  metaByInstance,
  stunnelByInstance,
  onAddInstance,
  onAddGatewaysocks,
  onAddStunnel,
}: {
  device: Device;
  autoproxyInstances: AutoproxyInstanceView[];
  gatewaysocksInstances: GatewaysocksInstanceView[];
  stunnelInstances: StunnelInstanceView[];
  statusByInstance: Map<string, { isSuccess: boolean; isError: boolean }>;
  metaByInstance: Map<string, { isSuccess: boolean; isError: boolean; data?: GatewaysocksMeta }>;
  stunnelByInstance: Map<
    string,
    {
      meta: { isSuccess: boolean; isError: boolean; data?: StunnelMeta };
      status: { isSuccess: boolean; isError: boolean; data?: StunnelStatus };
    }
  >;
  onAddInstance: () => void;
  onAddGatewaysocks: () => void;
  onAddStunnel: () => void;
}) {
  const total =
    autoproxyInstances.length + gatewaysocksInstances.length + stunnelInstances.length;

  return (
    <section className="card device-card real">
      <div className="device-top">
        <div className="device-icon">
          <Icon name="server" />
        </div>
        <div className="device-title-block">
          <div className="device-name">{device.name}</div>
          <div className="device-meta">{device.ip}</div>
        </div>
        <Link className="btn-link device-manage-link" to="/devices">
          管理 <Icon name="chevron-right" />
        </Link>
      </div>
      <div className="device-services">
        {total === 0 ? (
          <div className="device-service-link is-empty">
            <span className="dot" />
            <span>未配置服务</span>
            <div className="device-empty-actions">
              <button className="btn-link" type="button" onClick={onAddInstance}>
                添加 AutoProxy
              </button>
              <button className="btn-link" type="button" onClick={onAddGatewaysocks}>
                添加 Gatewaysocks
              </button>
              <button className="btn-link" type="button" onClick={onAddStunnel}>
                添加 STunnel
              </button>
            </div>
          </div>
        ) : (
          <>
            {autoproxyInstances.map((instance) => {
              const query = statusByInstance.get(instance.id);
              const tone = query?.isError ? 'danger' : query?.isSuccess ? 'healthy' : '';
              return (
                <Link
                  key={instance.id}
                  className="device-service-link"
                  to={`/autoproxy?instance=${encodeURIComponent(instance.id)}`}
                >
                  <span className={`dot ${tone}`} />
                  <span className="svc-mark tone-mint">AP</span>
                  <span className="device-svc-name">AutoProxy</span>
                  <span className="endpoint">{instance.endpoint}</span>
                  <Icon name="chevron-right" className="device-svc-arrow" />
                </Link>
              );
            })}
            {gatewaysocksInstances.map((instance) => {
              const query = metaByInstance.get(instance.id);
              const tone = query?.isError ? 'danger' : query?.isSuccess ? 'healthy' : '';
              return (
                <Link
                  key={instance.id}
                  className="device-service-link"
                  to={`/gatewaysocks?instance=${encodeURIComponent(instance.id)}`}
                >
                  <span className={`dot ${tone}`} />
                  <span className="svc-mark tone-blue">GS</span>
                  <span className="device-svc-name">Gatewaysocks</span>
                  <span className="svc-chip-tag">
                    {gatewaysocksLabel(instance, query?.data)}
                  </span>
                  <span className="endpoint">{instance.endpoint}</span>
                  <Icon name="chevron-right" className="device-svc-arrow" />
                </Link>
              );
            })}
            {stunnelInstances.map((instance) => {
              const queries = stunnelByInstance.get(instance.id);
              const health = stunnelHealth(queries?.meta, queries?.status);
              return (
                <Link
                  key={instance.id}
                  className="device-service-link"
                  to={`/stunnel?instance=${encodeURIComponent(instance.id)}`}
                >
                  <span className={`dot ${health.tone}`.trim()} />
                  <span className="svc-mark tone-violet">ST</span>
                  <span className="device-svc-name">STunnel</span>
                  <span className="svc-chip-tag">
                    {stunnelLabel(instance, queries?.meta?.data)}
                  </span>
                  <span className="endpoint">{instance.endpoint}</span>
                  <Icon name="chevron-right" className="device-svc-arrow" />
                </Link>
              );
            })}
          </>
        )}
      </div>
      <div className="device-foot">
        <span>
          AP {autoproxyInstances.length} · GS {gatewaysocksInstances.length} · ST{' '}
          {stunnelInstances.length}
        </span>
        <span className="mono-small">设备 IP {device.ip}</span>
      </div>
    </section>
  );
}
