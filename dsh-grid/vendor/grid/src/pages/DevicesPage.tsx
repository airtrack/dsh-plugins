import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type {
  AutoproxyInstanceView,
  Device,
  GatewaysocksInstanceView,
  StunnelInstanceView,
} from '../../shared/types';
import { DeviceFormModal } from '../components/DeviceFormModal';
import { ConfirmDialog } from '../components/Modal';
import { Icon } from '../components/Icon';
import { useToast } from '../components/Toast';
import {
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  PageHead,
  useDocumentTitle,
} from '../components/primitives';
import { deleteDevice } from '../api/inventory';
import {
  useGatewaysocksMetas,
  useInventory,
  useStatuses,
  useStunnelMetas,
  useStunnelStatuses,
} from '../lib/queries';
import { errorMessage, formatDate } from '../lib/format';
import { gatewaysocksLabel } from '../lib/gatewaysocks';
import { stunnelHealth, stunnelLabel } from '../lib/stunnel';

export function DevicesPage() {
  useDocumentTitle('设备');
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const inventory = useInventory();
  const devices = inventory.data?.devices ?? [];
  const autoproxyInstances = inventory.data?.autoproxyInstances ?? [];
  const gatewaysocksInstances = inventory.data?.gatewaysocksInstances ?? [];
  const stunnelInstances = inventory.data?.stunnelInstances ?? [];
  const statuses = useStatuses(autoproxyInstances);
  const gatewaysocksMetas = useGatewaysocksMetas(gatewaysocksInstances);
  const stunnelMetas = useStunnelMetas(stunnelInstances);
  const stunnelStatuses = useStunnelStatuses(stunnelInstances);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Device | null>(null);
  const [deleting, setDeleting] = useState<Device | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const statusByInstance = useMemo(() => {
    const map = new Map<string, { isError: boolean; isSuccess: boolean }>();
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

  function openAdd() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(device: Device) {
    setEditing(device);
    setFormOpen(true);
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await deleteDevice(deleting.id);
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
      notify('设备已删除');
      setDeleting(null);
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      setDeleteBusy(false);
    }
  }

  if (inventory.isLoading) {
    return (
      <>
        <PageHead eyebrow="设备" title="设备管理" intro="正在加载设备…" />
        <div className="loading-panel">
          <span className="spinner" />
          加载设备
        </div>
      </>
    );
  }

  if (inventory.isError) {
    return (
      <>
        <PageHead eyebrow="设备" title="设备管理" />
        <ErrorState
          title="无法读取设备清单"
          message={errorMessage(inventory.error)}
          onRetry={() => inventory.refetch()}
        />
      </>
    );
  }

  return (
    <>
      <PageHead
        eyebrow="设备"
        title="设备管理"
        intro="设备只保存名称和 IP。AutoProxy、Gatewaysocks 和 STunnel 实例都通过「设备 IP + 端口」访问；修改 IP 会同步影响该设备上的实例。"
        actions={
          <Button variant="primary" icon="plus" onClick={openAdd}>
            添加设备
          </Button>
        }
      />

      {devices.length === 0 ? (
        <EmptyState
          icon="server"
          title="还没有设备"
          description="先添加家里运行后台服务的机器。每台设备需要名称和一个 IP。"
          actions={
            <Button variant="primary" icon="plus" onClick={openAdd}>
              添加第一台设备
            </Button>
          }
        />
      ) : (
        <section className="card" style={{ overflow: 'hidden' }}>
          <div className="panel-head">
            <div>
              <div className="panel-title">
                <Icon name="server" />
                设备清单
              </div>
              <div className="panel-sub">
                {devices.length} 台设备 · AutoProxy 每台一个实例，Gatewaysocks / STunnel 每台可多个
              </div>
            </div>
            <div className="actions">
              <Link className="btn sm" to="/autoproxy">
                <Icon name="target" />
                管理 AutoProxy
              </Link>
              <Link className="btn sm" to="/gatewaysocks">
                <Icon name="network" />
                管理 Gatewaysocks
              </Link>
              <Link className="btn sm" to="/stunnel">
                <Icon name="shield" />
                管理 STunnel
              </Link>
            </div>
          </div>
          <div className="table-scroll" style={{ marginTop: 10 }}>
            <table className="instances-table">
              <thead>
                <tr>
                  <th>设备</th>
                  <th>IP 地址</th>
                  <th>服务实例</th>
                  <th>更新时间</th>
                  <th style={{ width: 90 }}></th>
                </tr>
              </thead>
              <tbody>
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
                  const instanceCount =
                    deviceAutoproxy.length + deviceGatewaysocks.length + deviceStunnel.length;
                  return (
                    <tr key={device.id}>
                      <td data-label="设备">
                        <div className="instance-device-cell">
                          <div className="device-icon">
                            <Icon name="server" />
                          </div>
                          <div>
                            <div className="instance-device-name">{device.name}</div>
                            <div className="instance-device-meta">
                              设备 ID {device.id.replace('dev_', '').slice(0, 8)}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td data-label="IP 地址">
                        <span className="mono-small">{device.ip}</span>
                      </td>
                      <td data-label="服务实例">
                        {instanceCount === 0 ? (
                          <span className="faint" style={{ fontSize: 10 }}>
                            未配置
                          </span>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {deviceAutoproxy.map((instance) => {
                              const query = statusByInstance.get(instance.id);
                              return (
                                <InstanceChip
                                  key={instance.id}
                                  service="AP"
                                  instance={instance}
                                  tone={query?.isError ? 'danger' : query?.isSuccess ? 'healthy' : ''}
                                />
                              );
                            })}
                            {deviceGatewaysocks.map((instance) => {
                              const query = metaByInstance.get(instance.id);
                              return (
                                <InstanceChip
                                  key={instance.id}
                                  service="GS"
                                  instance={instance}
                                  tone={query?.isError ? 'danger' : query?.isSuccess ? 'healthy' : ''}
                                  label={gatewaysocksLabel(instance, query?.data)}
                                />
                              );
                            })}
                            {deviceStunnel.map((instance) => {
                              const queries = stunnelByInstance.get(instance.id);
                              const health = stunnelHealth(queries?.meta, queries?.status);
                              return (
                                <InstanceChip
                                  key={instance.id}
                                  service="ST"
                                  instance={instance}
                                  tone={health.tone}
                                  label={stunnelLabel(instance, queries?.meta?.data)}
                                />
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td data-label="更新时间">
                        <span className="mono-small">{formatDate(device.updatedAt)}</span>
                      </td>
                      <td className="table-action-cell" data-label="">
                        <div className="table-actions">
                          <IconButton icon="edit" label="编辑设备" onClick={() => openEdit(device)} />
                          <IconButton
                            icon="trash"
                            label={
                              instanceCount
                                ? '请先删除该设备上的服务实例'
                                : '删除设备'
                            }
                            tone="danger"
                            disabled={instanceCount > 0}
                            onClick={() => setDeleting(device)}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="table-foot">
            <span>
              设备 IP 是服务实例访问地址的一部分；删除设备前需要先移除其上的所有服务实例。
            </span>
            <span>共 {devices.length} 台</span>
          </div>
        </section>
      )}

      <DeviceFormModal
        open={formOpen}
        device={editing}
        onClose={() => setFormOpen(false)}
        onSaved={() => undefined}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="删除设备"
        message={
          <>
            确定删除 <strong>{deleting?.name}</strong>（{deleting?.ip}）吗？该操作不会影响设备上的服务，但设备会从控制台移除。
          </>
        }
        confirmLabel="删除设备"
        busy={deleteBusy}
        onConfirm={confirmDelete}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}

function InstanceChip({
  service,
  instance,
  tone = '',
  label,
}: {
  service: 'AP' | 'GS' | 'ST';
  instance: AutoproxyInstanceView | GatewaysocksInstanceView | StunnelInstanceView;
  tone?: '' | 'healthy' | 'warning' | 'danger';
  label?: string;
}) {
  const to =
    service === 'AP'
      ? `/autoproxy?instance=${encodeURIComponent(instance.id)}`
      : service === 'GS'
        ? `/gatewaysocks?instance=${encodeURIComponent(instance.id)}`
        : `/stunnel?instance=${encodeURIComponent(instance.id)}`;
  const color =
    service === 'AP'
      ? 'var(--green)'
      : service === 'GS'
        ? 'var(--blue)'
        : 'var(--proxy)';
  return (
    <Link to={to} className="instance-chip">
      <span className={`dot ${tone}`.trim()} />
      <span className="mono instance-chip-svc" style={{ color }}>
        {service}
      </span>
      {label ? (
        <span className="service-instance-chip-label">{label}</span>
      ) : null}
      <span className="mono instance-chip-endpoint">{instance.endpoint}</span>
      <Icon name="chevron-right" size={11} />
    </Link>
  );
}
