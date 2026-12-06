import type { AutoproxyInstanceView, Device } from '../../shared/types';
import { Modal } from './Modal';
import { Icon } from './Icon';
import { Button } from './primitives';

interface Props {
  open: boolean;
  devices: Device[];
  instances: AutoproxyInstanceView[];
  onClose: () => void;
  onAdd: () => void;
  onEdit: (instance: AutoproxyInstanceView) => void;
  onDelete: (instance: AutoproxyInstanceView) => void;
}

export function ManageInstancesModal({
  open,
  devices,
  instances,
  onClose,
  onAdd,
  onEdit,
  onDelete,
}: Props) {
  const available = devices.filter(
    (device) => !instances.some((instance) => instance.deviceId === device.id)
  );

  return (
    <Modal
      open={open}
      title="AutoProxy 实例"
      subtitle="每个设备一个实例；地址由设备 IP + Admin 端口组成"
      icon="target"
      wide
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" type="button" onClick={onClose}>
            关闭
          </button>
          <Button variant="primary" icon="plus" onClick={onAdd} disabled={available.length === 0}>
            添加实例
          </Button>
        </>
      }
    >
      {instances.length === 0 ? (
        <div className="empty-inline">还没有 AutoProxy 实例</div>
      ) : (
        <div className="instance-manage-list">
          {instances.map((instance) => (
            <div key={instance.id} className="instance-manage-row">
              <div className="device-icon" style={{ width: 28, height: 28, borderRadius: 8 }}>
                <Icon name="server" size={13} />
              </div>
              <div style={{ minWidth: 110 }}>
                <div className="instance-device-name">{instance.device.name}</div>
                <div className="instance-device-meta">{instance.device.ip}</div>
              </div>
              <span className="endpoint">{instance.endpoint}</span>
              <div className="actions">
                <button className="btn-link" type="button" onClick={() => onEdit(instance)}>
                  <Icon name="edit" />
                  编辑
                </button>
                <button className="btn-link" type="button" onClick={() => onDelete(instance)} style={{ color: 'var(--block)' }}>
                  <Icon name="trash" />
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {available.length === 0 ? (
        <div className="banner info mt-16">
          <span className="banner-text">所有设备都已配置 AutoProxy 实例；需要新增时先在「设备管理」添加设备。</span>
        </div>
      ) : (
        <div className="help-text mt-12">
          还可添加 {available.length} 台设备：{available.map((device) => device.name).join('、')}
        </div>
      )}
      <div className="help-text">
        修改设备 IP 后，实例地址会自动更新；修改端口请编辑实例。
      </div>
    </Modal>
  );
}
