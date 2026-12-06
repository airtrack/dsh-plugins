import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { GatewaysocksInstanceView } from '../../shared/types';
import { deleteGatewaysocksInstance } from '../api/inventory';
import { ConfirmDialog } from '../components/Modal';
import { GatewaysocksInstanceFormModal } from '../components/GatewaysocksInstanceFormModal';
import { ManageGatewaysocksInstancesModal } from '../components/ManageGatewaysocksInstancesModal';
import { Icon } from '../components/Icon';
import { useToast } from '../components/Toast';
import {
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  PageHead,
  Spinner,
  useDocumentTitle,
} from '../components/primitives';
import {
  useGatewaysocksMeta,
  useGatewaysocksMetas,
  useGatewaysocksNetstat,
  useInventory,
} from '../lib/queries';
import { errorMessage, parseVersionInfo } from '../lib/format';
import { gatewaysocksFullLabel, gatewaysocksLabel } from '../lib/gatewaysocks';
import { OverviewTab } from './gatewaysocks/OverviewTab';
import { TcpTab } from './gatewaysocks/TcpTab';
import { UdpTab } from './gatewaysocks/UdpTab';
import type { GatewaysocksTab } from './gatewaysocks/types';

const TABS: Array<{ id: GatewaysocksTab; label: string; icon: string }> = [
  { id: 'overview', label: '概览', icon: 'activity' },
  { id: 'tcp', label: 'TCP 连接', icon: 'network' },
  { id: 'udp', label: 'UDP 套接字', icon: 'route' },
];

function isTab(value: string | null): value is GatewaysocksTab {
  return Boolean(value) && TABS.some((tab) => tab.id === value);
}

export function GatewaysocksPage() {
  useDocumentTitle('Gatewaysocks');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const inventory = useInventory();
  const devices = inventory.data?.devices ?? [];
  const instances = inventory.data?.gatewaysocksInstances ?? [];
  const instanceMetas = useGatewaysocksMetas(instances);

  const requestedInstance = searchParams.get('instance');
  const selected = useMemo(
    () => instances.find((instance) => instance.id === requestedInstance) ?? instances[0],
    [instances, requestedInstance]
  );
  const tabParam = searchParams.get('tab');
  const tab: GatewaysocksTab = isTab(tabParam) ? tabParam : 'overview';
  const metaQuery = useGatewaysocksMeta(selected?.id ?? null);
  const netstatQuery = useGatewaysocksNetstat(selected?.id ?? null);

  const [manageOpen, setManageOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingInstance, setEditingInstance] = useState<GatewaysocksInstanceView | null>(null);
  const [defaultDeviceId, setDefaultDeviceId] = useState<string | undefined>();
  const [deletingInstance, setDeletingInstance] = useState<GatewaysocksInstanceView | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    if (!inventory.isSuccess || instances.length === 0) return;
    if (!requestedInstance || !instances.some((instance) => instance.id === requestedInstance)) {
      const params = new URLSearchParams(searchParams);
      params.set('instance', instances[0].id);
      setSearchParams(params, { replace: true });
    }
  }, [inventory.isSuccess, instances, requestedInstance, searchParams, setSearchParams]);

  function updateParams(patch: Record<string, string>) {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) params.set(key, value);
    setSearchParams(params);
  }

  function selectInstance(instance: GatewaysocksInstanceView) {
    updateParams({ instance: instance.id });
  }

  function goTab(next: GatewaysocksTab) {
    updateParams({ tab: next });
  }

  function openAddInstance() {
    setManageOpen(false);
    setEditingInstance(null);
    setDefaultDeviceId(devices[0]?.id);
    setFormOpen(true);
  }

  function openEditInstance(instance: GatewaysocksInstanceView) {
    setManageOpen(false);
    setEditingInstance(instance);
    setFormOpen(true);
  }

  async function confirmDeleteInstance() {
    if (!deletingInstance) return;
    setDeleteBusy(true);
    try {
      await deleteGatewaysocksInstance(deletingInstance.id);
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
      notify('Gatewaysocks 实例已删除');
      setDeletingInstance(null);
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      setDeleteBusy(false);
    }
  }

  if (inventory.isLoading) {
    return (
      <>
        <PageHead eyebrow="服务" title="Gatewaysocks" intro="正在加载清单…" />
        <Spinner label="加载 Gatewaysocks" />
      </>
    );
  }

  if (inventory.isError) {
    return (
      <>
        <PageHead eyebrow="服务" title="Gatewaysocks" />
        <ErrorState
          title="无法读取控制台清单"
          message={errorMessage(inventory.error)}
          onRetry={() => inventory.refetch()}
        />
      </>
    );
  }

  if (!selected) {
    return (
      <>
        <PageHead
          eyebrow="服务"
          title="Gatewaysocks"
          intro="把子网设备的 TCP / UDP 流量中继到 SOCKS5；一台设备可以运行多个实例，每个实例使用不同的网关 IP。"
          actions={
            devices.length === 0 ? (
              <Link className="btn primary" to="/devices">
                <Icon name="server" />
                先去添加设备
              </Link>
            ) : (
              <Button variant="primary" icon="plus" onClick={openAddInstance}>
                添加 Gatewaysocks 实例
              </Button>
            )
          }
        />
        <EmptyState
          icon="network"
          title={devices.length === 0 ? '还没有可用设备' : '还没有 Gatewaysocks 实例'}
          description={
            devices.length === 0
              ? 'Gatewaysocks 的访问地址是「设备 IP + netstat 端口」。先添加设备名称和 IP。'
              : '选择设备并填写 --netstat 端口。同一台设备可以添加多个实例：每个实例用不同的网关 IP 和 netstat 端口区分。'
          }
          actions={
            devices.length === 0 ? (
              <Link className="btn primary" to="/devices">
                <Icon name="plus" />
                添加设备
              </Link>
            ) : (
              <>
                <Button variant="primary" icon="plus" onClick={openAddInstance}>
                  添加 Gatewaysocks 实例
                </Button>
                <Link className="btn" to="/devices">
                  管理设备
                </Link>
              </>
            )
          }
        />

        <div className="banner info mt-16">
          <Icon name="info" />
          <span className="banner-text">
            Gatewaysocks 的 HTTP API 是只读的。每个实例通过{' '}
            <span className="mono">--netstat</span> 暴露 <span className="mono">/meta</span> 和{' '}
            <span className="mono">/netstat</span>；默认只监听{' '}
            <span className="mono">127.0.0.1</span>，需要改成 BFF 可访问的地址。
          </span>
        </div>

        <GatewaysocksInstanceFormModal
          open={formOpen}
          devices={devices}
          instances={instances}
          defaultDeviceId={defaultDeviceId}
          onClose={() => setFormOpen(false)}
          onSaved={(instance) => {
            updateParams({ instance: instance.id });
          }}
          onNeedDevice={() => {
            setFormOpen(false);
            navigate('/devices');
          }}
        />
      </>
    );
  }

  const meta = metaQuery.data;
  const versionInfo = parseVersionInfo(meta?.version_string);
  const netstat = netstatQuery.data;
  const deletingMeta = deletingInstance
    ? instanceMetas[instances.findIndex((instance) => instance.id === deletingInstance.id)]?.data
    : undefined;
  const deletingLabel = deletingInstance
    ? gatewaysocksLabel(deletingInstance, deletingMeta)
    : '';

  return (
    <>
      <div className="svc-header">
        <div className="svc-title-wrap">
          <div className="svc-icon-lg tone-blue">GS</div>
          <div>
            <div className="svc-title-row">
              <h1 className="svc-title">Gatewaysocks</h1>
              {metaQuery.isLoading ? (
                <span className="pill">
                  <span className="spinner" style={{ width: 10, height: 10 }} />
                  检查中
                </span>
              ) : metaQuery.isError ? (
                <span className="pill danger">
                  <span className="dot danger" />
                  不可达
                </span>
              ) : (
                <span className="pill healthy">
                  <span className="dot healthy" />
                  运行中
                </span>
              )}
              <span className="meta-chip">
                <Icon name="lock" size={10} />
                只读
              </span>
            </div>
            <div className="svc-sub">
              TCP / UDP 网关代理 · {selected.device.name} · 每 30 秒刷新元数据，每 10 秒刷新连接
            </div>
            <div className="meta-chips">
              <span className="meta-chip">{selected.endpoint}</span>
              {meta ? <span className="meta-chip">网关 {meta.gateway_ip}</span> : null}
              {meta?.interface ? <span className="meta-chip">{meta.interface}</span> : null}
              {meta ? <span className="meta-chip">SOCKS5 {meta.socks5}</span> : null}
              {meta ? <span className="meta-chip">v{versionInfo.version}</span> : null}
              {meta ? <span className="meta-chip">API v{meta.api_version}</span> : null}
              {!meta && !metaQuery.isLoading ? <span className="meta-chip">检查 /meta</span> : null}
            </div>
          </div>
        </div>
        <div className="svc-actions">
          <div className="instance-switch" role="tablist" aria-label="选择 Gatewaysocks 实例">
            {instances.map((instance, index) => {
              const query = instanceMetas[index];
              const tone = query?.isError ? 'danger' : query?.isSuccess ? 'healthy' : '';
              return (
                <button
                  key={instance.id}
                  type="button"
                  className={instance.id === selected.id ? 'active' : ''}
                  onClick={() => selectInstance(instance)}
                  title={`${instance.device.name} · ${instance.endpoint}`}
                >
                  <span className={`dot ${tone}`} />
                  <span className="instance-switch-label">
                    {gatewaysocksFullLabel(instance, query?.data)}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="actions">
            <Button size="sm" icon="sliders" onClick={() => setManageOpen(true)}>
              管理实例
            </Button>
            <IconButton
              icon="refresh"
              label="刷新当前实例"
              onClick={() => {
                queryClient.invalidateQueries({ queryKey: ['gatewaysocks', selected.id] });
                notify('正在刷新实例');
              }}
            />
          </div>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map((item) => {
          const count =
            item.id === 'tcp'
              ? netstat?.tcp.length
              : item.id === 'udp'
                ? netstat?.udp.length
                : undefined;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`tab ${tab === item.id ? 'active' : ''}`}
              onClick={() => goTab(item.id)}
            >
              <Icon name={item.icon} />
              {item.label}
              {count !== undefined ? <span className="count">{count}</span> : null}
            </button>
          );
        })}
      </div>

      <div className="tabcontent">
        {tab === 'overview' ? (
          <OverviewTab instanceId={selected.id} onNavigateTab={goTab} />
        ) : null}
        {tab === 'tcp' ? <TcpTab instanceId={selected.id} /> : null}
        {tab === 'udp' ? <UdpTab instanceId={selected.id} /> : null}
      </div>

      <ManageGatewaysocksInstancesModal
        open={manageOpen}
        devices={devices}
        instances={instances}
        metas={instanceMetas.map((query) => query.data)}
        onClose={() => setManageOpen(false)}
        onAdd={openAddInstance}
        onEdit={openEditInstance}
        onDelete={(instance) => {
          setManageOpen(false);
          setDeletingInstance(instance);
        }}
      />

      <GatewaysocksInstanceFormModal
        open={formOpen}
        instance={editingInstance}
        devices={devices}
        instances={instances}
        defaultDeviceId={defaultDeviceId}
        onClose={() => {
          setFormOpen(false);
          setEditingInstance(null);
        }}
        onSaved={(instance) => {
          setFormOpen(false);
          setEditingInstance(null);
          updateParams({ instance: instance.id });
        }}
        onNeedDevice={() => {
          setFormOpen(false);
          navigate('/devices');
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingInstance)}
        title="删除 Gatewaysocks 实例"
        message={
          <>
            确定删除 <strong>{deletingInstance?.device.name}</strong> 上的{' '}
            <strong>{deletingLabel}</strong> 实例吗？只会移除控制台配置，不会停止设备上的
            gatewaysocks。
          </>
        }
        confirmLabel="删除实例"
        busy={deleteBusy}
        onConfirm={confirmDeleteInstance}
        onClose={() => setDeletingInstance(null)}
      />
    </>
  );
}
