import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { MmdbSet } from '../../../shared/types';
import { deleteMmdb, mmdbDownloadUrl, uploadMmdb } from '../../api/autoproxy';
import { ApiError } from '../../api/http';
import { ConfirmDialog, Modal } from '../../components/Modal';
import { Icon } from '../../components/Icon';
import { Button, EmptyState, ErrorState, Field, IconButton, Spinner } from '../../components/primitives';
import { useToast } from '../../components/Toast';
import { useMmdbSets, qk, invalidateInstance } from '../../lib/queries';
import { errorMessage, formatBytes, formatDate } from '../../lib/format';

interface Props {
  instanceId: string;
}

export function GeoipTab({ instanceId }: Props) {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const mmdbQuery = useMmdbSets(instanceId);
  const sets = mmdbQuery.data?.mmdb_sets ?? [];
  const revision = mmdbQuery.data?.revision;

  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<MmdbSet | null>(null);
  const [conflict, setConflict] = useState('');
  const writesDisabled = mmdbQuery.isFetching || busy;

  const exists = sets.some((set) => set.name === name.trim());

  function openUpload() {
    setFile(null);
    setName('');
    setError('');
    setUploadOpen(true);
  }

  function selectFile(nextFile: File | null) {
    setFile(nextFile);
    setError('');
    if (!nextFile) return;
    if (nextFile.size > 256 * 1024 * 1024) {
      setError('MMDB 文件不能超过 256 MB');
      return;
    }
    const base = nextFile.name.replace(/\.mmdb$/i, '');
    if (!name) setName(base.replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 128));
  }

  async function upload(event: React.FormEvent) {
    event.preventDefault();
    if (!file) {
      setError('请选择 .mmdb 文件');
      return;
    }
    if (!/^[A-Za-z0-9._-]{1,128}$/.test(name.trim())) {
      setError('名称只能是 1–128 个字母、数字、点、下划线或短横线');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await uploadMmdb(instanceId, name.trim(), file, revision);
      await invalidateInstance(queryClient, instanceId);
      notify('MMDB 已上传');
      setUploadOpen(false);
      if (fileRef.current) fileRef.current.value = '';
    } catch (uploadError) {
      if (uploadError instanceof ApiError) {
        setError(errorMessage(uploadError));
        if (uploadError.status === 412) {
          setConflict('配置已被其他窗口修改，请关闭后刷新再试。');
        }
      } else {
        setError('上传失败');
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await deleteMmdb(instanceId, deleting.name, revision);
      await invalidateInstance(queryClient, instanceId);
      notify('MMDB 已删除');
      setDeleting(null);
    } catch (deleteError) {
      notify(errorMessage(deleteError), 'error');
      if (deleteError instanceof ApiError && deleteError.status === 409) {
        setConflict(
          `${deleteError.message}${deleteError.usedBy?.length ? `（引用规则：${deleteError.usedBy.join('、')}）` : ''}`
        );
      }
      if (deleteError instanceof ApiError && deleteError.status === 412) {
        setConflict('配置已被其他窗口修改，请重新加载后再操作。');
        queryClient.invalidateQueries({ queryKey: qk.mmdb(instanceId) });
      }
      setDeleting(null);
    } finally {
      setBusy(false);
    }
  }

  if (mmdbQuery.isLoading) {
    return <div className="card"><Spinner label="加载 GeoIP" /></div>;
  }

  if (mmdbQuery.isError) {
    return (
      <ErrorState
        title="无法读取 GeoIP 集合"
        message={errorMessage(mmdbQuery.error)}
        onRetry={() => mmdbQuery.refetch()}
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
                queryClient.invalidateQueries({ queryKey: qk.mmdb(instanceId) });
              }}
            >
              重新加载
            </Button>
          </div>
        </div>
      ) : null}

      <div className="toolbar">
        <div className="spacer" />
        <span className="result-count">1 个文件 · 上限 256 MB</span>
        <Button variant="primary" icon="upload" disabled={writesDisabled} onClick={openUpload}>
          上传 MMDB
        </Button>
      </div>

      <div className="banner">
        <Icon name="info" />
        <span className="banner-text">
          GeoIP 只参与 TCP / UDP 决策，不影响 DNS。上传同名文件会替换当前文件；删除被 GeoIP 规则引用的文件会被拒绝。
        </span>
      </div>

      <div className="mt-12">
        {sets.length === 0 ? (
          <EmptyState
            icon="globe"
            title="还没有 MMDB"
            description="上传 Country.mmdb 后，可以创建 GeoIP 规则，按目标 IP 的国家/地区分流。"
            actions={
              <Button variant="primary" icon="upload" disabled={writesDisabled} onClick={openUpload}>
                上传 MMDB
              </Button>
            }
          />
        ) : (
          <div className="card rule-card">
            <div className="table-scroll">
              <table className="rule-table geoip-table responsive-table">
                <thead>
                  <tr>
                    <th>名称</th>
                    <th>大小</th>
                    <th>上传时间</th>
                    <th>SHA-256</th>
                    <th>引用</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {sets.map((set) => (
                    <tr key={set.name}>
                      <td data-label="名称">
                        <div className="type-cell">
                          <span className="type-icon"><Icon name="globe" /></span>
                          <span>
                            <div className="type-label">{set.name}</div>
                            <div className="faint mono" style={{ fontSize: 10, marginTop: 1 }}>{set.name}.mmdb</div>
                          </span>
                        </div>
                      </td>
                      <td data-label="大小"><span className="mono-small">{formatBytes(set.size)}</span></td>
                      <td data-label="上传时间"><span className="mono-small" style={{ color: 'var(--faint)' }}>{formatDate(set.uploaded_at)}</span></td>
                      <td data-label="SHA-256"><span className="mono-small" style={{ color: 'var(--faint)' }}>{set.sha256.slice(0, 8)}…{set.sha256.slice(-4)}</span></td>
                      <td data-label="引用">
                        {set.used_by.length > 0 ? (
                          <span className="pill" title={set.used_by.join(', ')}>被 {set.used_by.length} 条规则引用</span>
                        ) : (
                          <span className="pill unknown">未被引用</span>
                        )}
                      </td>
                      <td className="row-actions" data-label="">
                        <div className="row-action-group">
                          <a className="icon-btn" href={mmdbDownloadUrl(instanceId, set.name)} download aria-label="下载">
                            <Icon name="download" />
                          </a>
                          <IconButton
                            icon="trash"
                            label={set.used_by.length ? '被规则引用，不能删除' : '删除'}
                            tone="danger"
                            disabled={set.used_by.length > 0 || writesDisabled}
                            onClick={() => setDeleting(set)}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-foot">
              <span>上传会计算 SHA-256；下载用于备份或核对源文件。</span>
              <span>删除被引用的文件会返回 409</span>
            </div>
          </div>
        )}
      </div>

      <Modal
        open={uploadOpen}
        title="上传 MMDB"
        subtitle="二进制文件将通过 BFF 流式转发到 AutoProxy"
        icon="upload"
        onClose={busy ? () => undefined : () => setUploadOpen(false)}
        footer={
          <>
            <button className="btn ghost" type="button" onClick={() => setUploadOpen(false)} disabled={busy}>
              取消
            </button>
            <button className="btn primary" type="submit" form="mmdb-form" disabled={busy}>
              {busy ? <span className="spinner" /> : null}
              上传
            </button>
          </>
        }
      >
        <form id="mmdb-form" onSubmit={upload}>
          {error ? <div className="form-error">{error}</div> : null}
          <div className="file-drop" style={{ marginBottom: 14 }}>
            <input
              ref={fileRef}
              id="mmdb-file"
              type="file"
              accept=".mmdb,application/octet-stream"
              onChange={(event) => selectFile(event.target.files?.[0] ?? null)}
            />
            <label htmlFor="mmdb-file">选择 .mmdb 文件</label>
            <span> 或把文件拖到这里；上限 256 MB</span>
            {file ? (
              <div className="file-name">
                {file.name} · {formatBytes(file.size)}
              </div>
            ) : null}
          </div>
          <Field label="集合名称" htmlFor="mmdb-name" help="引用 GeoIP 规则时使用；同名上传会替换当前文件。">
            <input
              id="mmdb-name"
              className="text-input mono"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Country"
              spellCheck={false}
            />
          </Field>
          {exists ? (
            <div className="banner warn">
              <span className="banner-text">已存在同名集合，本次上传会替换当前文件。</span>
            </div>
          ) : null}
          <div className="help-text">服务端只校验 content-type 和大小，不验证文件内容；请确认来源可靠。</div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="删除 MMDB"
        message={
          <>
            确定删除 <strong>{deleting?.name}</strong> 吗？如果仍被 GeoIP 规则引用，AutoProxy 会拒绝删除。
          </>
        }
        confirmLabel="删除 MMDB"
        busy={busy}
        onConfirm={remove}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
