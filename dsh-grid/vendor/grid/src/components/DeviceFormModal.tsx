import { useEffect, useState } from 'react';
import type { Device } from '../../shared/types';
import { ApiError } from '../api/http';
import { createDevice, updateDevice } from '../api/inventory';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from './Toast';
import { Field } from './primitives';
import { Modal } from './Modal';
import { isLikelyIp } from '../lib/format';

interface Props {
  open: boolean;
  device?: Device | null;
  onClose: () => void;
  onSaved: (device: Device) => void;
}

export function DeviceFormModal({ open, device, onClose, onSaved }: Props) {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [ip, setIp] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(device?.name ?? '');
    setIp(device?.ip ?? '');
    setErrors({});
    setServerError('');
    setBusy(false);
  }, [open, device]);

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = '请输入设备名称';
    if (!ip.trim()) next.ip = '请输入 IP 地址';
    else if (!isLikelyIp(ip.trim())) next.ip = '请输入有效的 IPv4 或 IPv6 地址';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!validate()) return;
    setBusy(true);
    setServerError('');
    try {
      const saved = device
        ? await updateDevice(device.id, { name: name.trim(), ip: ip.trim() })
        : await createDevice({ name: name.trim(), ip: ip.trim() });
      notify(device ? '设备已更新' : '设备已添加');
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
      onSaved(saved);
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrors(error.fields);
        setServerError(Object.keys(error.fields).length ? '' : error.message);
      } else {
        setServerError('添加设备失败');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      title={device ? '编辑设备' : '添加设备'}
      subtitle="设备名称和 IP 用于识别机器，也是服务实例的访问地址来源"
      icon="server"
      onClose={busy ? () => undefined : onClose}
      footer={
        <>
          <button className="btn ghost" type="button" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button className="btn primary" type="submit" form="device-form" disabled={busy}>
            {busy ? <span className="spinner" /> : null}
            {device ? '保存修改' : '添加设备'}
          </button>
        </>
      }
    >
      <form id="device-form" onSubmit={submit}>
        {serverError ? <div className="form-error">{serverError}</div> : null}
        <Field label="设备名称" htmlFor="device-name" error={errors.name}>
          <input
            id="device-name"
            className="text-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：Mac mini / 客厅主机"
            autoFocus
          />
        </Field>
        <Field
          label="IP 地址"
          htmlFor="device-ip"
          error={errors.ip}
          help="AutoProxy 和 Gatewaysocks 实例都会通过这个 IP + 端口访问。修改 IP 会同步影响该设备上的实例。"
        >
          <input
            id="device-ip"
            className="text-input mono"
            value={ip}
            onChange={(event) => setIp(event.target.value)}
            placeholder="例如：10.0.0.21"
            spellCheck={false}
          />
        </Field>
      </form>
    </Modal>
  );
}
