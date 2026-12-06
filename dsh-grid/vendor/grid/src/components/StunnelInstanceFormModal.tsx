import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Device, StunnelInstanceView } from '../../shared/types';
import { ApiError } from '../api/http';
import { createStunnelInstance, updateStunnelInstance } from '../api/inventory';
import { nextStunnelPort } from '../lib/stunnel';
import { useToast } from './Toast';
import { Field } from './primitives';
import { Modal } from './Modal';

interface Props {
  open: boolean;
  instance?: StunnelInstanceView | null;
  devices: Device[];
  instances: StunnelInstanceView[];
  defaultDeviceId?: string;
  onClose: () => void;
  onSaved: (instance: StunnelInstanceView) => void;
  onNeedDevice?: () => void;
}

function endpointPreview(device: Device | undefined, port: string): string {
  if (!device) return '—';
  const host = device.ip.includes(':') ? `[${device.ip}]` : device.ip;
  const portNumber = Number(port);
  const validPort = Number.isInteger(portNumber) && portNumber > 0 && portNumber < 65536;
  return `http://${host}:${validPort ? portNumber : '端口'}`;
}

export function StunnelInstanceFormModal({
  open,
  instance,
  devices,
  instances,
  defaultDeviceId,
  onClose,
  onSaved,
  onNeedDevice,
}: Props) {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [deviceId, setDeviceId] = useState('');
  const [name, setName] = useState('');
  const [port, setPort] = useState('9091');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);

  const selectedDevice = devices.find((device) => device.id === deviceId);
  const deviceInstances = useMemo(
    () => instances.filter((item) => item.deviceId === deviceId && item.id !== instance?.id),
    [instances, deviceId, instance]
  );

  useEffect(() => {
    if (!open) return;
    const preferred = instance?.deviceId || defaultDeviceId || devices[0]?.id || '';
    setDeviceId(preferred);
    setName(instance?.name ?? '');
    setPort(String(instance?.port ?? nextStunnelPort(instances, preferred)));
    setErrors({});
    setServerError('');
    setBusy(false);
  }, [open, instance, defaultDeviceId, devices, instances]);

  function chooseDevice(nextDeviceId: string) {
    setDeviceId(nextDeviceId);
    if (!instance) setPort(String(nextStunnelPort(instances, nextDeviceId)));
    setErrors({});
  }

  function validate(): boolean {
    const next: Record<string, string> = {};
    const trimmedName = name.trim();
    if (!deviceId) next.deviceId = '请选择设备';
    if (trimmedName.length > 64) {
      next.name = '实例名称不能超过 64 个字符';
    } else if (
      trimmedName &&
      deviceInstances.some(
        (item) => item.name?.trim().toLowerCase() === trimmedName.toLowerCase()
      )
    ) {
      next.name = '该设备上已有同名 STunnel 实例';
    }

    const portNumber = Number(port);
    if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
      next.port = '端口必须是 1–65535 的整数';
    } else if (deviceInstances.some((item) => item.port === portNumber)) {
      next.port = '该端口已被本设备上的另一个 STunnel 实例使用';
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!validate()) return;
    setBusy(true);
    setServerError('');
    try {
      const input = { deviceId, name: name.trim(), port: Number(port) };
      const saved = instance
        ? await updateStunnelInstance(instance.id, input)
        : await createStunnelInstance(input);
      notify(instance ? 'STunnel 实例已更新' : 'STunnel 实例已添加');
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
      if (instance) {
        await queryClient.invalidateQueries({ queryKey: ['stunnel', instance.id] });
      }
      onSaved(saved);
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrors(error.fields);
        setServerError(Object.keys(error.fields).length ? '' : error.message);
      } else {
        setServerError('保存 STunnel 实例失败');
      }
    } finally {
      setBusy(false);
    }
  }

  if (devices.length === 0) {
    return (
      <Modal
        open={open}
        title="添加 STunnel 实例"
        icon="shield"
        onClose={onClose}
        footer={
          <>
            <button className="btn ghost" type="button" onClick={onClose}>
              关闭
            </button>
            <button className="btn primary" type="button" onClick={onNeedDevice}>
              先去添加设备
            </button>
          </>
        }
      >
        <div className="banner info">
          <span className="banner-text">
            STunnel 实例需要一个已经添加的设备 IP。请先在「设备」页添加机器名称和 IP。
          </span>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      title={instance ? '编辑 STunnel 实例' : '添加 STunnel 实例'}
      subtitle="访问地址 = 设备 IP + [admin] 端口；支持 client 与 server"
      icon="shield"
      onClose={busy ? () => undefined : onClose}
      footer={
        <>
          <button className="btn ghost" type="button" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button className="btn primary" type="submit" form="stunnel-instance-form" disabled={busy}>
            {busy ? <span className="spinner" /> : null}
            {instance ? '保存修改' : '添加实例'}
          </button>
        </>
      }
    >
      <form id="stunnel-instance-form" onSubmit={submit}>
        {serverError ? <div className="form-error">{serverError}</div> : null}
        <Field label="设备" htmlFor="stunnel-instance-device" error={errors.deviceId}>
          <select
            id="stunnel-instance-device"
            className="select-input"
            value={deviceId}
            onChange={(event) => chooseDevice(event.target.value)}
          >
            {devices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.name} · {device.ip}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="实例名称"
          htmlFor="stunnel-instance-name"
          error={errors.name}
          optional
          help="用于区分同一设备上的 client / server 或多个实例；留空时自动显示角色与隧道类型。"
        >
          <input
            id="stunnel-instance-name"
            className="text-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如 客户端 · s2n-quic 或 出口节点"
            maxLength={64}
            spellCheck={false}
          />
        </Field>
        <Field
          label="管理端口"
          htmlFor="stunnel-instance-port"
          error={errors.port}
          help="对应 stunnel 配置中的 [admin] listen 端口（示例配置 client 为 9090，server 为 9091）。"
        >
          <input
            id="stunnel-instance-port"
            className="text-input mono"
            value={port}
            onChange={(event) => setPort(event.target.value.replace(/[^\d]/g, ''))}
            inputMode="numeric"
            placeholder="9091"
            spellCheck={false}
          />
        </Field>
        <div className="banner info">
          <span className="banner-text">
            访问地址预览：<span className="mono">{endpointPreview(selectedDevice, port)}</span>
            <br />
            保存后 BFF 会通过只读接口 <span className="mono">/meta</span> 和{' '}
            <span className="mono">/status</span> 读取该实例（自动识别 client 或 server 角色）。
          </span>
        </div>
        {deviceInstances.length > 0 ? (
          <div className="help-text mt-12">
            该设备上已有 {deviceInstances.length} 个 STunnel 实例；请确认新实例的{' '}
            <span className="mono">[admin] listen</span> 端口不与它们冲突。
          </div>
        ) : null}
        <div className="help-text">
          <span className="mono">[admin] listen</span> 默认未启用；如果 BFF 不在同一台机器上，请监听到 BFF 可访问的内网地址。
        </div>
      </form>
    </Modal>
  );
}
