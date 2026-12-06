import type {
  Device,
  GatewaysocksInstanceView,
  GatewaysocksMeta,
} from '../../shared/types';
import { Modal } from './Modal';
import { Icon } from './Icon';
import { Button } from './primitives';
import { gatewaysocksLabel } from '../lib/gatewaysocks';

interface Props {
  open: boolean;
  devices: Device[];
  instances: GatewaysocksInstanceView[];
  metas?: Array<GatewaysocksMeta | undefined>;
  onClose: () => void;
  onAdd: () => void;
  onEdit: (instance: GatewaysocksInstanceView) => void;
  onDelete: (instance: GatewaysocksInstanceView) => void;
}

export function ManageGatewaysocksInstancesModal({
  open,
  devices,
  instances,
  metas,
  onClose,
  onAdd,
  onEdit,
  onDelete,
}: Props) {
  const countByDevice = devices.map((device) => ({
    device,
    count: instances.filter((instance) => instance.deviceId === device.id).length,
  }));

  return (
    <Modal
      open={open}
      title="Gatewaysocks 实例"
      subtitle="一台设备可以运行多个实例；Grid 用 netstat 端口区分它们"
      icon="network"
      wide
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" type="button" onClick={onClose}>
            关闭
          </button>
          <Button variant="primary" icon="plus" onClick={onAdd} disabled={devices.length === 0}>
            添加实例
          </Button>
        </>
      }
    >
      {instances.length === 0 ? (
        <div className="empty-inline">还没有 Gatewaysocks 实例</div>
      ) : (
        <div className="instance-manage-list">
          {instances.map((instance, index) => (
            <div key={instance.id} className="instance-manage-row">
              <div className="device-icon" style={{ width: 28, height: 28, borderRadius: 8 }}>
                <Icon name="network" size={13} />
              </div>
              <div style={{ minWidth: 130 }}>
                <div className="instance-device-name">
                  {gatewaysocksLabel(instance, metas?.[index])}
                </div>
                <div className="instance-device-meta">
                  {instance.device.name} · {instance.device.ip}
                </div>
              </div>
              <span className="endpoint">{instance.endpoint}</span>
              <div className="actions">
                <button className="btn-link" type="button" onClick={() => onEdit(instance)}>
                  <Icon name="edit" />
                  编辑
                </button>
                <button
                  className="btn-link"
                  type="button"
                  onClick={() => onDelete(instance)}
                  style={{ color: 'var(--block)' }}
                >
                  <Icon name="trash" />
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {devices.length === 0 ? (
        <div className="banner info mt-16">
          <span className="banner-text">
            需要先添加设备。Gatewaysocks 的访问地址由「设备 IP + netstat 端口」组成。
          </span>
        </div>
      ) : (
        <div className="help-text mt-12">
          各设备实例数：
          {countByDevice
            .map(({ device, count }) => `${device.name} ${count} 个`)
            .join(' · ')}
        </div>
      )}
      <div className="help-text">
        修改设备 IP 后，实例地址会自动更新；修改端口请编辑实例。删除实例只会移除控制台配置，不会停止设备上的
        gatewaysocks。
      </div>
    </Modal>
  );
}
