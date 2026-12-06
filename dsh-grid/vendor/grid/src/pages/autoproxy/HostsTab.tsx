import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { HostEntry } from '../../../shared/types';
import { deleteHost, hostsExportUrl, importHosts, upsertHost } from '../../api/autoproxy';
import { ApiError } from '../../api/http';
import { ImportModal } from '../../components/ImportModal';
import { ConfirmDialog, Modal } from '../../components/Modal';
import { Icon } from '../../components/Icon';
import { Button, EmptyState, ErrorState, Field, IconButton, Spinner } from '../../components/primitives';
import { useToast } from '../../components/Toast';
import { useHosts, qk, invalidateInstance } from '../../lib/queries';
import { errorMessage, isLikelyIp } from '../../lib/format';

interface Props {
  instanceId: string;
}

interface HostForm {
  domain: string;
  ipv4: string;
  ipv6: string;
}

const EMPTY_FORM: HostForm = { domain: '', ipv4: '', ipv6: '' };

export function HostsTab({ instanceId }: Props) {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const hostsQuery = useHosts(instanceId);
  const hosts = hostsQuery.data?.hosts ?? [];
  const revision = hostsQuery.data?.revision;

  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<HostEntry | null>(null);
  const [form, setForm] = useState<HostForm>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [deleting, setDeleting] = useState<HostEntry | null>(null);
  const [conflict, setConflict] = useState('');
  const writesDisabled = hostsQuery.isFetching || busy;

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return hosts;
    return hosts.filter((host) =>
      [host.domain, host.ipv4 ?? '', host.ipv6 ?? ''].join(' ').toLowerCase().includes(keyword)
    );
  }, [hosts, search]);

  function openAdd() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormErrors({});
    setFormOpen(true);
  }

  function openEdit(host: HostEntry) {
    setEditing(host);
    setForm({ domain: host.domain, ipv4: host.ipv4 ?? '', ipv6: host.ipv6 ?? '' });
    setFormErrors({});
    setFormOpen(true);
  }

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!form.domain.trim()) next.domain = '请输入域名';
    if (!form.ipv4.trim() && !form.ipv6.trim()) {
      next.ipv4 = 'IPv4 和 IPv6 至少填一个';
      next.ipv6 = 'IPv4 和 IPv6 至少填一个';
    }
    if (form.ipv4.trim() && !isLikelyIp(form.ipv4.trim())) next.ipv4 = 'IPv4 地址无效';
    if (form.ipv6.trim() && !form.ipv6.trim().includes(':')) next.ipv6 = 'IPv6 地址无效';
    setFormErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!validate()) return;
    setBusy(true);
    const domain = (editing?.domain ?? form.domain).trim();
    try {
      await upsertHost(
        instanceId,
        domain,
        {
          ipv4: form.ipv4.trim() || null,
          ipv6: form.ipv6.trim() || null,
        },
        revision
      );
      await invalidateInstance(queryClient, instanceId);
      notify(editing ? 'Hosts 条目已更新' : 'Hosts 条目已添加');
      setFormOpen(false);
      setEditing(null);
    } catch (error) {
      if (error instanceof ApiError) {
        setFormErrors(error.fields);
        if (error.status === 412) {
          setConflict('配置已被其他窗口修改，请关闭后刷新再试。');
        } else if (Object.keys(error.fields).length === 0) {
          notify(error.message, 'error');
        }
      } else {
        notify('保存 Hosts 失败', 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await deleteHost(instanceId, deleting.domain, revision);
      await invalidateInstance(queryClient, instanceId);
      notify('Hosts 条目已删除');
      setDeleting(null);
    } catch (error) {
      notify(errorMessage(error), 'error');
      if (error instanceof ApiError && error.status === 412) {
        setConflict('配置已被其他窗口修改，请重新加载后再操作。');
        queryClient.invalidateQueries({ queryKey: qk.hosts(instanceId) });
      }
      setDeleting(null);
    } finally {
      setBusy(false);
    }
  }

  if (hostsQuery.isLoading) {
    return <div className="card"><Spinner label="加载 Hosts" /></div>;
  }

  if (hostsQuery.isError) {
    return (
      <ErrorState
        title="无法读取 Hosts"
        message={errorMessage(hostsQuery.error)}
        onRetry={() => hostsQuery.refetch()}
      />
    );
  }

  return (
    <>
      {conflict ? (
        <div className="banner warn mb-12">
          <Icon name="alert" />
          <span className="banner-text">{conflict}</span>
          <div className="banner-actions">
            <Button
              size="sm"
              icon="refresh"
              onClick={() => {
                setConflict('');
                queryClient.invalidateQueries({ queryKey: qk.hosts(instanceId) });
              }}
            >
              重新加载
            </Button>
          </div>
        </div>
      ) : null}

      <div className="toolbar">
        <label className="input search-wide">
          <Icon name="search" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索域名或 IP…"
            aria-label="搜索 Hosts"
          />
        </label>
        <div className="spacer" />
        <span className="result-count">{hosts.length} 条</span>
        <Button icon="upload" disabled={writesDisabled} onClick={() => setImportOpen(true)}>
          导入
        </Button>
        <a className="btn" href={hostsExportUrl(instanceId)} download>
          <Icon name="download" />
          导出
        </a>
        <Button variant="primary" icon="plus" disabled={writesDisabled} onClick={openAdd}>
          新增
        </Button>
      </div>

      <div className="banner">
        <Icon name="info" />
        <span className="banner-text">
          Hosts 优先于规则：命中后 TCP 固定直连该 IP，DNS 直接返回该 IP。删除后该域名重新走规则或上游 DNS。
        </span>
      </div>

      <div className="mt-12">
        {hosts.length === 0 ? (
          <EmptyState
            icon="network"
            title="还没有 Hosts 条目"
            description="Hosts 用来把域名固定到指定 IP，优先级高于规则。也可以从 /etc/hosts 文本导入。"
            actions={
              <Button variant="primary" icon="plus" disabled={writesDisabled} onClick={openAdd}>
                新增 Hosts
              </Button>
            }
          />
        ) : (
          <div className="card rule-card">
            <div className="table-scroll">
              <table className="rule-table hosts-table responsive-table">
                <thead>
                  <tr>
                    <th>域名</th>
                    <th>IPv4</th>
                    <th>IPv6</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((host) => (
                    <tr key={host.domain}>
                      <td data-label="域名"><span className="entry-domain">{host.domain}</span></td>
                      <td data-label="IPv4"><span className="mono-small">{host.ipv4 || '—'}</span></td>
                      <td data-label="IPv6"><span className="mono-small" style={{ color: 'var(--faint)' }}>{host.ipv6 || '—'}</span></td>
                      <td className="row-actions" data-label="">
                        <div className="row-action-group">
                          <IconButton icon="edit" label="编辑" disabled={writesDisabled} onClick={() => openEdit(host)} />
                          <IconButton icon="trash" label="删除" tone="danger" disabled={writesDisabled} onClick={() => setDeleting(host)} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filtered.length === 0 ? <div className="empty-inline">没有匹配的 Hosts 条目。</div> : null}
            <div className="table-foot">
              <span>全量返回 · 共 <span className="mono">{hosts.length}</span> 条</span>
              <span>替换全部请使用导入的 replace 模式</span>
            </div>
          </div>
        )}
      </div>

      <Modal
        open={formOpen}
        title={editing ? '编辑 Hosts' : '新增 Hosts'}
        subtitle="域名 → IP 覆盖，优先于规则"
        icon={editing ? 'edit' : 'plus'}
        onClose={busy ? () => undefined : () => setFormOpen(false)}
        footer={
          <>
            <button className="btn ghost" type="button" onClick={() => setFormOpen(false)} disabled={busy}>
              取消
            </button>
            <button className="btn primary" type="submit" form="host-form" disabled={busy}>
              {busy ? <span className="spinner" /> : null}
              {editing ? '保存修改' : '添加'}
            </button>
          </>
        }
      >
        <form id="host-form" onSubmit={submit}>
          {conflict ? <div className="form-error">{conflict}</div> : null}
          <Field label="域名" htmlFor="host-domain" error={formErrors.domain}>
            <input
              id="host-domain"
              className="text-input mono"
              value={form.domain}
              onChange={(event) => setForm({ ...form, domain: event.target.value })}
              disabled={Boolean(editing)}
              placeholder="router.lan"
              autoFocus={!editing}
              spellCheck={false}
            />
          </Field>
          <div className="form-grid">
            <Field label="IPv4" htmlFor="host-ipv4" error={formErrors.ipv4} optional>
              <input
                id="host-ipv4"
                className="text-input mono"
                value={form.ipv4}
                onChange={(event) => setForm({ ...form, ipv4: event.target.value })}
                placeholder="10.0.0.1"
                spellCheck={false}
              />
            </Field>
            <Field label="IPv6" htmlFor="host-ipv6" error={formErrors.ipv6} optional>
              <input
                id="host-ipv6"
                className="text-input mono"
                value={form.ipv6}
                onChange={(event) => setForm({ ...form, ipv6: event.target.value })}
                placeholder="fe80::1"
                spellCheck={false}
              />
            </Field>
          </div>
          <div className="help-text">IPv4 和 IPv6 至少填写一个。编辑时域名不可修改；如需改名，请删除后重新添加。</div>
        </form>
      </Modal>

      <ImportModal
        open={importOpen}
        title="导入 Hosts"
        subtitle="支持 /etc/hosts 文本格式"
        entityLabel="Hosts"
        onClose={() => setImportOpen(false)}
        onImport={(text, mode, strict) =>
          importHosts(instanceId, text, mode, strict, revision)
        }
        onDone={() => {
          void invalidateInstance(queryClient, instanceId);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="删除 Hosts 条目"
        message={
          <>
            确定删除 <strong>{deleting?.domain}</strong> 吗？删除后该域名重新走规则或上游 DNS。
          </>
        }
        confirmLabel="删除条目"
        busy={busy}
        onConfirm={remove}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
