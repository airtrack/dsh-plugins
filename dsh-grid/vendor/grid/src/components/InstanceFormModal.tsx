import { useEffect, useMemo, useState } from 'react';
import type { AutoproxyInstanceView, Device } from '../../shared/types';
import { ApiError } from '../api/http';
import { createAutoproxyInstance, updateAutoproxyInstance } from '../api/inventory';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from './Toast';
import { Field } from './primitives';
import { Modal } from './Modal';

interface Props {
  open: boolean;
  instance?: AutoproxyInstanceView | null;
  devices: Device[];
  instances: AutoproxyInstanceView[];
  defaultDeviceId?: string;
  onClose: () => void;
  onSaved: (instance: AutoproxyInstanceView) => void;
  onNeedDevice?: () => void;
}

function endpointPreview(device: Device | undefined, port: string): string {
  if (!device) return '—';
  const host = device.ip.includes(':') ? `[${device.ip}]` : device.ip;
  const portNumber = Number(port);
  const validPort = Number.isInteger(portNumber) && portNumber > 0 && portNumber < 65536;
  return `http://${host}:${validPort ? portNumber : '端口'}`;
}

export function InstanceFormModal({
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
  const [port, setPort] = useState('9090');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);

  const availableDevices = useMemo(() => {
    const usedByOthers = new Set(
      instances.filter((item) => item.id !== instance?.id).map((item) => item.deviceId)
    );
    return devices.filter((device) => !usedByOthers.has(device.id));
  }, [devices, instances, instance]);

  useEffect(() => {
    if (!open) return;
    const preferred =
      instance?.deviceId ||
      defaultDeviceId ||
      availableDevices[0]?.id ||
      devices[0]?.id ||
      '';
    setDeviceId(preferred);
    setPort(String(instance?.port ?? 9090));
    setErrors({});
    setServerError('');
    setBusy(false);
  }, [open, instance, defaultDeviceId, availableDevices, devices]);

  const selectedDevice = devices.find((device) => device.id === deviceId);

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!deviceId) next.deviceId = '请选择设备';
    const portNumber = Number(port);
    if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
      next.port = '端口必须是 1–65535 的整数';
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
      const input = { deviceId, port: Number(port) };
      const saved = instance
        ? await updateAutoproxyInstance(instance.id, input)
        : await createAutoproxyInstance(input);
      notify(instance ? 'AutoProxy 实例已更新' : 'AutoProxy 实例已添加');
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
      onSaved(saved);
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrors(error.fields);
        setServerError(Object.keys(error.fields).length ? '' : error.message);
      } else {
        setServerError('保存 AutoProxy 实例失败');
      }
    } finally {
      setBusy(false);
    }
  }

  if (devices.length === 0) {
    return (
      <Modal
        open={open}
        title="添加 AutoProxy 实例"
        icon="target"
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
          <span className="banner-text">AutoProxy 实例需要一个已经添加的设备 IP。请先在「设备」页添加机器名称和 IP。</span>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      title={instance ? '编辑 AutoProxy 实例' : '添加 AutoProxy 实例'}
      subtitle="AutoProxy Admin API 的访问地址 = 设备 IP + 端口"
      icon="target"
      onClose={busy ? () => undefined : onClose}
      footer={
        <>
          <button className="btn ghost" type="button" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button className="btn primary" type="submit" form="instance-form" disabled={busy || availableDevices.length === 0}>
            {busy ? <span className="spinner" /> : null}
            {instance ? '保存修改' : '添加实例'}
          </button>
        </>
      }
    >
      <form id="instance-form" onSubmit={submit}>
        {availableDevices.length === 0 ? (
          <div className="banner warn">
            <span className="banner-text">所有设备都已经添加过 AutoProxy 实例。一个设备在本版本只支持一个实例。</span>
          </div>
        ) : null}
        {serverError ? <div className="form-error">{serverError}</div> : null}
        <Field label="设备" htmlFor="instance-device" error={errors.deviceId}>
          <select
            id="instance-device"
            className="select-input"
            value={deviceId}
            onChange={(event) => setDeviceId(event.target.value)}
            disabled={availableDevices.length === 0}
          >
            {availableDevices.length === 0 ? <option value="">没有可用设备</option> : null}
            {availableDevices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.name} · {device.ip}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Admin API 端口"
          htmlFor="instance-port"
          error={errors.port}
          help="在设备的 autoproxy.toml 中对应 [admin] listen 的端口，默认 9090。"
        >
          <input
            id="instance-port"
            className="text-input mono"
            value={port}
            onChange={(event) => setPort(event.target.value.replace(/[^\d]/g, ''))}
            inputMode="numeric"
            placeholder="9090"
            spellCheck={false}
          />
        </Field>
        <div className="banner info">
          <span className="banner-text">
            访问地址预览：<span className="mono">{endpointPreview(selectedDevice, port)}</span>
            <br />
            保存后 BFF 会通过这个地址访问 AutoProxy 的 <span className="mono">/api/v1/*</span>。
          </span>
        </div>
      </form>
    </Modal>
  );
}
