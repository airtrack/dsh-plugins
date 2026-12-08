import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { StunnelInstanceView } from '../../shared/types';
import { deleteStunnelInstance } from '../api/inventory';
import { ConfirmDialog } from '../components/Modal';
import { ManageStunnelInstancesModal } from '../components/ManageStunnelInstancesModal';
import { StunnelInstanceFormModal } from '../components/StunnelInstanceFormModal';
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
  useInventory,
  useStunnelMeta,
  useStunnelMetas,
  useStunnelStatus,
  useStunnelStatuses,
} from '../lib/queries';
import { errorMessage } from '../lib/format';
import {
  stunnelFullLabel,
  stunnelHealth,
  stunnelLabel,
  stunnelReverseCount,
  stunnelRoleLabel,
} from '../lib/stunnel';
import { OverviewTab } from './stunnel/OverviewTab';
import { ReverseProxyTab } from './stunnel/ReverseProxyTab';
import type { StunnelTab } from './stunnel/types';

const TABS: Array<{ id: StunnelTab; label: string; icon: string }> = [
  { id: 'overview', label: '概览', icon: 'activity' },
  { id: 'reverse', label: '反向代理', icon: 'route' },
];

function isTab(value: string | null): value is StunnelTab {
  return Boolean(value) && TABS.some((tab) => tab.id === value);
}

export function StunnelPage() {
  useDocumentTitle('STunnel');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const inventory = useInventory();
  const devices = inventory.data?.devices ?? [];
  const instances = inventory.data?.stunnelInstances ?? [];
  const instanceMetas = useStunnelMetas(instances);
  const instanceStatuses = useStunnelStatuses(instances);

  const requestedInstance = searchParams.get('instance');
  const selected = useMemo(
    () => instances.find((instance) => instance.id === requestedInstance) ?? instances[0],
    [instances, requestedInstance]
  );
  const tabParam = searchParams.get('tab');
  const tab: StunnelTab = isTab(tabParam) ? tabParam : 'overview';
  const metaQuery = useStunnelMeta(selected?.id ?? null);
  const statusQuery = useStunnelStatus(selected?.id ?? null);

  const [manageOpen, setManageOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingInstance, setEditingInstance] = useState<StunnelInstanceView | null>(null);
  const [defaultDeviceId, setDefaultDeviceId] = useState<string | undefined>();
  const [deletingInstance, setDeletingInstance] = useState<StunnelInstanceView | null>(null);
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

  function selectInstance(instance: StunnelInstanceView) {
    updateParams({ instance: instance.id });
  }

  function goTab(next: StunnelTab) {
    updateParams({ tab: next });
  }

  function openAddInstance() {
    setManageOpen(false);
    setEditingInstance(null);
    setDefaultDeviceId(devices[0]?.id);
    setFormOpen(true);
  }

  function openEditInstance(instance: StunnelInstanceView) {
    setManageOpen(false);
    setEditingInstance(instance);
    setFormOpen(true);
  }

  async function confirmDeleteInstance() {
    if (!deletingInstance) return;
    setDeleteBusy(true);
    try {
      await deleteStunnelInstance(deletingInstance.id);
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
      notify('STunnel 实例已删除');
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
        <PageHead eyebrow="服务" title="STunnel" intro="正在加载清单…" />
        <Spinner label="加载 STunnel" />
      </>
    );
  }

  if (inventory.isError) {
    return (
      <>
        <PageHead eyebrow="服务" title="STunnel" />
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
          title="STunnel"
          intro="基于 QUIC / TLS-TCP / Hybrid 的加密代理隧道；支持接入 client 与 server 实例的只读状态。"
          actions={
            devices.length === 0 ? (
              <Link className="btn primary" to="/devices">
                <Icon name="server" />
                先去添加设备
              </Link>
            ) : (
              <Button variant="primary" icon="plus" onClick={openAddInstance}>
                添加 STunnel 实例
              </Button>
            )
          }
        />
        <EmptyState
          icon="shield"
          title={devices.length === 0 ? '还没有可用设备' : '还没有 STunnel 实例'}
          description={
            devices.length === 0
              ? 'STunnel 的访问地址是「设备 IP + 管理端口」。先添加设备名称和 IP。'
              : '选择设备并填写 [admin] listen 端口；Grid 会自动识别实例是 client 还是 server。'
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
                  添加 STunnel 实例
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
            STunnel 的管理接口是只读且默认关闭的。需要在配置文件中设置{' '}
            <span className="mono">[admin] listen</span> 暴露 <span className="mono">/meta</span> 和{' '}
            <span className="mono">/status</span> 到 BFF 可访问的地址。
          </span>
        </div>

        <StunnelInstanceFormModal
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
  const status = statusQuery.data;
  const health = stunnelHealth(metaQuery, statusQuery);
  const reverseCount = stunnelReverseCount(status, meta);
  const deletingMeta = deletingInstance
    ? instanceMetas[instances.findIndex((instance) => instance.id === deletingInstance.id)]?.data
    : undefined;
  const deletingLabel = deletingInstance ? stunnelLabel(deletingInstance, deletingMeta) : '';

  return (
    <>
      <div className="svc-header">
        <div className="svc-title-wrap">
          <div className="svc-icon-lg tone-violet">ST</div>
          <div>
            <div className="svc-title-row">
              <h1 className="svc-title">STunnel</h1>
              {metaQuery.isLoading && statusQuery.isLoading ? (
                <span className="pill">
                  <span className="spinner" style={{ width: 10, height: 10 }} />
                  检查中
                </span>
              ) : (
                <span className={`pill ${health.tone}`.trim()}>
                  <span className={`dot ${health.tone}`.trim()} />
                  {health.label}
                </span>
              )}
              {meta ? <span className="meta-chip">{stunnelRoleLabel(meta.role)}</span> : null}
              <span className="meta-chip">
                <Icon name="lock" size={10} />
                只读
              </span>
            </div>
            <div className="svc-sub">
              加密隧道 · {selected.device.name} · 每 30 秒刷新元数据，每 10 秒刷新状态
            </div>
            <div className="meta-chips">
              <span className="meta-chip">{selected.endpoint}</span>
              {meta?.role === 'client' ? (
                <>
                  <span className="meta-chip">
                    {meta.config.tunnel_type === 'hybrid' && meta.config.hybrid
                      ? `hybrid (${meta.config.hybrid.quic_backend})`
                      : meta.config.tunnel_type}
                  </span>
                  {status?.role === 'client' && status.hybrid ? (
                    <span className="meta-chip">当前传输 {status.hybrid.active_transport}</span>
                  ) : null}
                  <span className="meta-chip">SOCKS5 {meta.config.socks5_listen}</span>
                  <span className="meta-chip">HTTP {meta.config.http_listen}</span>
                  <span className="meta-chip">目标 {meta.config.server_addr}</span>
                </>
              ) : null}
              {meta?.role === 'server' ? (
                <>
                  <span className="meta-chip">监听 {meta.config.listen}</span>
                  <span className="meta-chip">QUIC {meta.config.quic.server_type}</span>
                </>
              ) : null}
              {meta ? (
                <span className="meta-chip" title={meta.version}>
                  v{meta.build.pkg_version}
                  {meta.build.commit ? ` · ${meta.build.commit}${meta.build.git_clean ? '' : '*'}` : ''}
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <div className="svc-actions">
          <div className="instance-switch" role="tablist" aria-label="选择 STunnel 实例">
            {instances.map((instance, index) => {
              const itemMeta = instanceMetas[index];
              const itemStatus = instanceStatuses[index];
              const itemHealth = stunnelHealth(itemMeta, itemStatus);
              return (
                <button
                  key={instance.id}
                  type="button"
                  className={instance.id === selected.id ? 'active' : ''}
                  onClick={() => selectInstance(instance)}
                  title={`${instance.device.name} · ${instance.endpoint}`}
                >
                  <span className={`dot ${itemHealth.tone}`.trim()} />
                  <span className="instance-switch-label">
                    {stunnelFullLabel(instance, itemMeta?.data)}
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
                queryClient.invalidateQueries({ queryKey: ['stunnel', selected.id] });
                notify('正在刷新实例');
              }}
            />
          </div>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map((item) => {
          const count = item.id === 'reverse' ? reverseCount : undefined;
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
        {tab === 'reverse' ? <ReverseProxyTab instanceId={selected.id} /> : null}
      </div>

      <ManageStunnelInstancesModal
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

      <StunnelInstanceFormModal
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
        title="删除 STunnel 实例"
        message={
          <>
            确定删除 <strong>{deletingInstance?.device.name}</strong> 上的{' '}
            <strong>{deletingLabel}</strong> 实例吗？只会移除控制台配置，不会停止设备上的 stunnel。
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
