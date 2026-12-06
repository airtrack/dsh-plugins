import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { AutoproxyInstanceView } from '../../shared/types';
import { deleteAutoproxyInstance } from '../api/inventory';
import { ConfirmDialog } from '../components/Modal';
import { InstanceFormModal } from '../components/InstanceFormModal';
import { ManageInstancesModal } from '../components/ManageInstancesModal';
import { DecisionDrawer } from '../components/DecisionDrawer';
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
import { useInventory, useRules, useStatus, useStatuses } from '../lib/queries';
import { errorMessage, formatUptime, parseVersionInfo } from '../lib/format';
import { OverviewTab } from './autoproxy/OverviewTab';
import { RulesTab } from './autoproxy/RulesTab';
import { DomainSetsTab } from './autoproxy/DomainSetsTab';
import { HostsTab } from './autoproxy/HostsTab';
import { GeoipTab } from './autoproxy/GeoipTab';
import { ConfigTab } from './autoproxy/ConfigTab';
import type { StatusTab } from './autoproxy/types';

const TABS: Array<{ id: StatusTab; label: string; icon: string }> = [
  { id: 'overview', label: '概览', icon: 'activity' },
  { id: 'rules', label: '规则', icon: 'route' },
  { id: 'domains', label: '域名集', icon: 'layers' },
  { id: 'hosts', label: 'Hosts', icon: 'network' },
  { id: 'geoip', label: 'GeoIP', icon: 'globe' },
  { id: 'config', label: '配置', icon: 'settings' },
];

function isTab(value: string | null): value is StatusTab {
  return Boolean(value) && TABS.some((tab) => tab.id === value);
}

export function AutoproxyPage() {
  useDocumentTitle('AutoProxy');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const inventory = useInventory();
  const devices = inventory.data?.devices ?? [];
  const instances = inventory.data?.autoproxyInstances ?? [];
  const instanceStatuses = useStatuses(instances);

  const requestedInstance = searchParams.get('instance');
  const selected = useMemo(
    () => instances.find((instance) => instance.id === requestedInstance) ?? instances[0],
    [instances, requestedInstance]
  );
  const tabParam = searchParams.get('tab');
  const tab: StatusTab = isTab(tabParam) ? tabParam : 'overview';
  const statusQuery = useStatus(selected?.id ?? null);
  const rulesQuery = useRules(selected?.id ?? null);

  const [manageOpen, setManageOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingInstance, setEditingInstance] = useState<AutoproxyInstanceView | null>(null);
  const [defaultDeviceId, setDefaultDeviceId] = useState<string | undefined>();
  const [decisionOpen, setDecisionOpen] = useState(false);
  const [deletingInstance, setDeletingInstance] = useState<AutoproxyInstanceView | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    if (!inventory.isSuccess || instances.length === 0) return;
    if (!requestedInstance || !instances.some((instance) => instance.id === requestedInstance)) {
      const params = new URLSearchParams(searchParams);
      params.set('instance', instances[0].id);
      setSearchParams(params, { replace: true });
    }
  }, [inventory.isSuccess, instances, requestedInstance, searchParams, setSearchParams]);

  useEffect(() => {
    setDecisionOpen(false);
  }, [selected?.id]);

  function updateParams(patch: Record<string, string>) {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) params.set(key, value);
    setSearchParams(params);
  }

  function selectInstance(instance: AutoproxyInstanceView) {
    updateParams({ instance: instance.id });
    setDecisionOpen(false);
  }

  function goTab(next: StatusTab) {
    updateParams({ tab: next });
  }

  function openAddInstance() {
    setManageOpen(false);
    setEditingInstance(null);
    const available = devices.find(
      (device) => !instances.some((instance) => instance.deviceId === device.id)
    );
    setDefaultDeviceId(available?.id);
    setFormOpen(true);
  }

  function openEditInstance(instance: AutoproxyInstanceView) {
    setManageOpen(false);
    setEditingInstance(instance);
    setFormOpen(true);
  }

  async function confirmDeleteInstance() {
    if (!deletingInstance) return;
    setDeleteBusy(true);
    try {
      await deleteAutoproxyInstance(deletingInstance.id);
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
      notify('AutoProxy 实例已删除');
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
        <PageHead eyebrow="服务" title="AutoProxy" intro="正在加载清单…" />
        <Spinner label="加载 AutoProxy" />
      </>
    );
  }

  if (inventory.isError) {
    return (
      <>
        <PageHead eyebrow="服务" title="AutoProxy" />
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
          title="AutoProxy"
          intro="管理部署在两台设备上的 AutoProxy；先添加设备，再为每台设备填写 Admin API 端口。"
          actions={
            devices.length === 0 ? (
              <Link className="btn primary" to="/devices">
                <Icon name="server" />
                先去添加设备
              </Link>
            ) : (
              <Button variant="primary" icon="plus" onClick={openAddInstance}>
                添加 AutoProxy 实例
              </Button>
            )
          }
        />
        <EmptyState
          icon="target"
          title={devices.length === 0 ? '还没有可用设备' : '还没有 AutoProxy 实例'}
          description={
            devices.length === 0
              ? 'AutoProxy 的访问地址是「设备 IP + Admin 端口」。先添加设备名称和 IP。'
              : '选择一台已添加的设备，填写 AutoProxy Admin API 的端口。本版本每台设备支持一个实例。'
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
                  添加 AutoProxy 实例
                </Button>
                <Link className="btn" to="/devices">
                  管理设备
                </Link>
              </>
            )
          }
        />

        <InstanceFormModal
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
        <DeviceHint />
      </>
    );
  }

  const status = statusQuery.isSuccess ? statusQuery.data : undefined;
  const counts = status?.runtime;
  const versionInfo = parseVersionInfo(status?.version);

  return (
    <>
      <div className="svc-header">
        <div className="svc-title-wrap">
          <div className="svc-icon-lg tone-mint">AP</div>
          <div>
            <div className="svc-title-row">
              <h1 className="svc-title">AutoProxy</h1>
              {statusQuery.isLoading ? (
                <span className="pill"><span className="spinner" style={{ width: 10, height: 10 }} />检查中</span>
              ) : statusQuery.isError ? (
                <span className="pill danger"><span className="dot danger" />不可达</span>
              ) : status ? (
                <span className="pill healthy"><span className="dot healthy" />运行中</span>
              ) : (
                <span className="pill danger"><span className="dot danger" />不可达</span>
              )}
            </div>
            <div className="svc-sub">
              按规则分流 TCP / UDP / DNS · {selected.device.name} · 每 30 秒刷新状态
            </div>
            <div className="meta-chips">
              <span className="meta-chip">{selected.endpoint}</span>
              {status ? <span className="meta-chip" title={status.version}>v{versionInfo.version}</span> : null}
              {status && versionInfo.buildLabel ? (
                <span className="meta-chip" title={versionInfo.raw}>构建 {versionInfo.buildLabel}</span>
              ) : null}
              {status ? <span className="meta-chip"><span className="dot healthy" />rev {status.revision}</span> : null}
              {status ? <span className="meta-chip">运行 {formatUptime(status.uptime_secs)}</span> : null}
              {!status && !statusQuery.isLoading ? <span className="meta-chip">检查 Admin API</span> : null}
            </div>
          </div>
        </div>
        <div className="svc-actions">
          <div className="instance-switch" role="tablist" aria-label="选择 AutoProxy 实例">
            {instances.map((instance) => {
              const index = instances.findIndex((item) => item.id === instance.id);
              const query = instanceStatuses[index];
              const tone = query?.isError ? 'danger' : query?.isSuccess ? 'healthy' : '';
              return (
                <button
                  key={instance.id}
                  type="button"
                  className={instance.id === selected.id ? 'active' : ''}
                  onClick={() => selectInstance(instance)}
                >
                  <span className={`dot ${tone}`} />
                  <span className="instance-switch-label">{instance.device.name}</span>
                </button>
              );
            })}
          </div>
          <div className="actions">
            <Button size="sm" icon="sliders" onClick={() => setManageOpen(true)}>
              管理实例
            </Button>
            <Button variant="primary" icon="target" onClick={() => setDecisionOpen(true)}>
              决策测试
            </Button>
            <IconButton
              icon="refresh"
              label="刷新当前实例"
              onClick={() => {
                queryClient.invalidateQueries({ queryKey: ['autoproxy', selected.id] });
                notify('正在刷新实例');
              }}
            />
          </div>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map((item) => {
          const count =
            item.id === 'rules'
              ? counts?.rules
              : item.id === 'domains'
                ? counts?.domain_sets
                : item.id === 'hosts'
                  ? counts?.hosts
                  : item.id === 'geoip'
                    ? counts?.mmdb_sets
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
          <OverviewTab
            instanceId={selected.id}
            onNavigateTab={goTab}
            onOpenDecision={() => setDecisionOpen(true)}
          />
        ) : null}
        {tab === 'rules' ? (
          <RulesTab instanceId={selected.id} />
        ) : null}
        {tab === 'domains' ? <DomainSetsTab instanceId={selected.id} /> : null}
        {tab === 'hosts' ? <HostsTab instanceId={selected.id} /> : null}
        {tab === 'geoip' ? <GeoipTab instanceId={selected.id} /> : null}
        {tab === 'config' ? <ConfigTab instanceId={selected.id} /> : null}
      </div>

      <DecisionDrawer
        open={decisionOpen}
        instanceId={selected.id}
        instanceLabel={selected.device.name}
        rules={rulesQuery.data?.rules ?? []}
        onClose={() => setDecisionOpen(false)}
      />

      <ManageInstancesModal
        open={manageOpen}
        devices={devices}
        instances={instances}
        onClose={() => setManageOpen(false)}
        onAdd={openAddInstance}
        onEdit={openEditInstance}
        onDelete={(instance) => {
          setManageOpen(false);
          setDeletingInstance(instance);
        }}
      />

      <InstanceFormModal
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
        title="删除 AutoProxy 实例"
        message={
          <>
            确定删除 <strong>{deletingInstance?.device.name}</strong> 上的 AutoProxy 实例吗？只会移除控制台配置，不会停止设备上的 AutoProxy。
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

function DeviceHint() {
  return (
    <div className="banner info mt-16">
      <Icon name="info" />
      <span className="banner-text">
        提示：AutoProxy Admin API 默认只监听 <span className="mono">127.0.0.1:9090</span>。如果 BFF 与 AutoProxy 不在同一台机器，需要在设备的{' '}
        <span className="mono">autoproxy.toml</span> 中把 <span className="mono">[admin] listen</span> 改为可被控制台访问的内网地址，并限制防火墙来源。
      </span>
    </div>
  );
}
