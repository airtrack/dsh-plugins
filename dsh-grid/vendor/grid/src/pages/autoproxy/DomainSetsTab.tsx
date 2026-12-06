import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import type { DomainSet } from '../../../shared/types';
import {
  addEntries,
  createDomainSet,
  deleteDomainSet,
  deleteEntry,
  domainSetExportUrl,
  getEntries,
  importDomains,
  updateDomainSet,
} from '../../api/autoproxy';
import { ApiError } from '../../api/http';
import { ImportModal } from '../../components/ImportModal';
import { ConfirmDialog, Modal } from '../../components/Modal';
import { Icon } from '../../components/Icon';
import {
  Button,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Spinner,
} from '../../components/primitives';
import { useToast } from '../../components/Toast';
import { useDomainSets, qk, invalidateInstance } from '../../lib/queries';
import { errorMessage, formatDate, splitTextLines } from '../../lib/format';

interface Props {
  instanceId: string;
}

export function DomainSetsTab({ instanceId }: Props) {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const setsQuery = useDomainSets(instanceId);
  const sets = setsQuery.data?.domain_sets ?? [];
  const revision = setsQuery.data?.revision;

  const [selectedName, setSelectedName] = useState('');
  const [prefix, setPrefix] = useState('');
  const debouncedPrefix = useDeferredValue(prefix);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [deletingSet, setDeletingSet] = useState<DomainSet | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<string | null>(null);
  const [conflict, setConflict] = useState('');
  const [busy, setBusy] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createDesc, setCreateDesc] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [entryText, setEntryText] = useState('');
  const [nameError, setNameError] = useState('');
  const writesDisabled = setsQuery.isFetching || busy;

  const selectedSet = sets.find((set) => set.name === selectedName);

  useEffect(() => {
    if (sets.length === 0) {
      if (selectedName) setSelectedName('');
      return;
    }
    if (!sets.some((set) => set.name === selectedName)) {
      setSelectedName(sets[0].name);
    }
  }, [sets, selectedName]);

  useEffect(() => {
    setPrefix('');
  }, [selectedName]);

  const entriesQuery = useInfiniteQuery({
    queryKey: qk.entries(instanceId, selectedName || 'none', debouncedPrefix),
    queryFn: ({ pageParam }) =>
      getEntries(instanceId, selectedName, {
        prefix: debouncedPrefix,
        after: pageParam ?? undefined,
        limit: 200,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_after ?? undefined,
    enabled: Boolean(selectedName),
    retry: 0,
    staleTime: 5_000,
  });

  const entries = useMemo(
    () => entriesQuery.data?.pages.flatMap((page) => page.entries) ?? [],
    [entriesQuery.data]
  );
  const total = entriesQuery.data?.pages[0]?.total ?? selectedSet?.count ?? 0;

  function handleApiError(error: unknown) {
    notify(errorMessage(error), 'error');
    if (error instanceof ApiError && error.status === 412) {
      setConflict('配置已被其他窗口修改，请重新加载后再操作。');
      queryClient.invalidateQueries({ queryKey: qk.domainSets(instanceId) });
      if (selectedName) queryClient.invalidateQueries({ queryKey: ['autoproxy', instanceId, 'entries', selectedName] });
    }
    if (error instanceof ApiError && error.status === 409) {
      setConflict(
        `${error.message}${error.usedBy?.length ? `（引用规则：${error.usedBy.join('、')}）` : ''}`
      );
    }
  }

  async function createSet(event: React.FormEvent) {
    event.preventDefault();
    const name = createName.trim();
    if (!/^[A-Za-z0-9._-]{1,128}$/.test(name)) {
      setNameError('名称只能是 1–128 个字母、数字、点、下划线或短横线');
      return;
    }
    setNameError('');
    setBusy(true);
    try {
      await createDomainSet(
        instanceId,
        { name, description: createDesc.trim() || undefined },
        revision
      );
      await invalidateInstance(queryClient, instanceId);
      setSelectedName(name);
      setCreateOpen(false);
      setCreateName('');
      setCreateDesc('');
      notify('域名集已创建');
    } catch (error) {
      handleApiError(error);
    } finally {
      setBusy(false);
    }
  }

  async function saveDescription(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedSet) return;
    setBusy(true);
    try {
      await updateDomainSet(instanceId, selectedSet.name, editDesc.trim() || null, revision);
      await invalidateInstance(queryClient, instanceId);
      setEditOpen(false);
      notify('描述已更新');
    } catch (error) {
      handleApiError(error);
    } finally {
      setBusy(false);
    }
  }

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedSet) return;
    const domains = splitTextLines(entryText);
    if (domains.length === 0) {
      notify('请输入至少一个域名', 'error');
      return;
    }
    if (domains.length > 5000) {
      notify('一次最多添加 5,000 条；更大的列表请使用导入', 'error');
      return;
    }
    setBusy(true);
    try {
      const result = await addEntries(instanceId, selectedSet.name, domains, revision);
      await invalidateInstance(queryClient, instanceId);
      setAddOpen(false);
      setEntryText('');
      notify(`已添加 ${result.added} 条域名`);
    } catch (error) {
      handleApiError(error);
    } finally {
      setBusy(false);
    }
  }

  async function removeSet() {
    if (!deletingSet) return;
    setBusy(true);
    try {
      await deleteDomainSet(instanceId, deletingSet.name, revision);
      await invalidateInstance(queryClient, instanceId);
      setDeletingSet(null);
      setSelectedName('');
      notify('域名集已删除');
    } catch (error) {
      handleApiError(error);
    } finally {
      setBusy(false);
    }
  }

  async function removeEntry() {
    if (!selectedSet || !deletingEntry) return;
    setBusy(true);
    try {
      await deleteEntry(instanceId, selectedSet.name, deletingEntry, revision);
      await invalidateInstance(queryClient, instanceId);
      setDeletingEntry(null);
      notify('域名条目已删除');
    } catch (error) {
      handleApiError(error);
    } finally {
      setBusy(false);
    }
  }

  if (setsQuery.isLoading) {
    return <div className="card"><Spinner label="加载域名集" /></div>;
  }

  if (setsQuery.isError) {
    return (
      <ErrorState
        title="无法读取域名集"
        message={errorMessage(setsQuery.error)}
        onRetry={() => setsQuery.refetch()}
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
                queryClient.invalidateQueries({ queryKey: qk.domainSets(instanceId) });
                if (selectedName) {
                  queryClient.invalidateQueries({ queryKey: ['autoproxy', instanceId, 'entries', selectedName] });
                }
              }}
            >
              重新加载
            </Button>
          </div>
        </div>
      ) : null}

      <div className="domain-set-layout">
        <aside className="card domain-set-list">
          <div className="set-side-head">
            <div className="panel-title">
              <Icon name="layers" />
              域名集
            </div>
            <IconButton icon="plus" label="新建域名集" onClick={() => setCreateOpen(true)} disabled={writesDisabled} />
          </div>
          {sets.length === 0 ? (
            <div className="nav-sub-empty" style={{ padding: '12px 9px' }}>
              还没有域名集
            </div>
          ) : (
            <div className="domain-set-scroll">
              {sets.map((set) => (
                <button
                  key={set.name}
                  type="button"
                  className={`domain-set-item ${set.name === selectedName ? 'active' : ''}`}
                  onClick={() => setSelectedName(set.name)}
                >
                  <span className="dot" style={{ background: set.used_by.length ? 'var(--accent)' : undefined }} />
                  <span className="set-name">{set.name}</span>
                  <span className="set-count">{set.count.toLocaleString('en-US')}</span>
                </button>
              ))}
            </div>
          )}
          <div className="help-text" style={{ padding: '8px 9px 3px' }}>
            {sets.length} 个集合 · {sets.reduce((totalCount, set) => totalCount + set.count, 0).toLocaleString('en-US')} 条域名
          </div>
        </aside>

        {sets.length === 0 ? (
          <EmptyState
            icon="layers"
            title="还没有域名集"
            description="域名集保存一组域名后缀，规则可以引用它。大列表可通过文本导入。"
            actions={
              <Button variant="primary" icon="plus" onClick={() => setCreateOpen(true)}>
                新建域名集
              </Button>
            }
          />
        ) : selectedSet ? (
          <section className="card card-pad">
            <div className="domain-set-head">
              <div style={{ minWidth: 0 }}>
                <h2>{selectedSet.name}</h2>
                <div className="domain-set-desc">{selectedSet.description || '暂无描述'}</div>
                <div className="domain-set-badges">
                  <span className="pill">{selectedSet.count.toLocaleString('en-US')} 条</span>
                  <span className="meta-chip">更新于 {formatDate(selectedSet.updated_at)}</span>
                  {selectedSet.used_by.length > 0 ? (
                    <span className="pill" title={selectedSet.used_by.join(', ')}>
                      被 {selectedSet.used_by.length} 条规则引用
                    </span>
                  ) : (
                    <span className="pill unknown">未被引用</span>
                  )}
                </div>
              </div>
              <div className="domain-set-actions">
                <Button size="sm" icon="edit" disabled={writesDisabled} onClick={() => { setEditDesc(selectedSet.description ?? ''); setEditOpen(true); }}>
                  编辑描述
                </Button>
                <Button size="sm" icon="upload" disabled={writesDisabled} onClick={() => setImportOpen(true)}>
                  导入
                </Button>
                <a className="btn sm" href={domainSetExportUrl(instanceId, selectedSet.name)} download>
                  <Icon name="download" />
                  导出
                </a>
                <Button
                  size="sm"
                  variant="danger"
                  icon="trash"
                  disabled={selectedSet.used_by.length > 0 || writesDisabled}
                  onClick={() => setDeletingSet(selectedSet)}
                  title={
                    selectedSet.used_by.length > 0
                      ? `被 ${selectedSet.used_by.length} 条规则引用，不能删除`
                      : '删除域名集'
                  }
                >
                  删除
                </Button>
              </div>
            </div>

            <div className="toolbar">
              <label className="input search-wide">
                <Icon name="search" />
                <input
                  value={prefix}
                  onChange={(event) => setPrefix(event.target.value)}
                  placeholder="按前缀搜索域名…"
                  aria-label="按前缀搜索域名"
                />
              </label>
              <div className="spacer" />
              <span className="result-count">
                已加载 {entries.length} / {total.toLocaleString('en-US')}
              </span>
              <Button variant="primary" icon="plus" onClick={() => setAddOpen(true)} disabled={writesDisabled}>
                添加条目
              </Button>
            </div>
            <div className="hint">
              <Icon name="info" />
              服务端前缀搜索 · 条目是后缀匹配：example.com 也匹配 a.example.com，不匹配 notexample.com。
            </div>

            <div className="table-scroll subtable">
              {entriesQuery.isLoading ? (
                <Spinner label="加载条目" />
              ) : entriesQuery.isError ? (
                <div style={{ padding: 14 }}>
                  <ErrorState
                    title="无法读取条目"
                    message={errorMessage(entriesQuery.error)}
                    onRetry={() => entriesQuery.refetch()}
                  />
                </div>
              ) : entries.length === 0 ? (
                <div className="empty-inline">
                  {prefix ? '没有匹配这个前缀的域名。' : '这个域名集还没有条目。'}
                </div>
              ) : (
                <table className="rule-table entry-table responsive-table">
                  <thead>
                    <tr>
                      <th>域名</th>
                      <th>备注</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((entry) => (
                      <tr key={entry.domain}>
                        <td data-label="域名"><span className="entry-domain">{entry.domain}</span></td>
                        <td data-label="备注"><span className="entry-note">{entry.note || '—'}</span></td>
                        <td className="row-actions" data-label="">
                          <div className="row-action-group">
                            <IconButton
                              icon="trash"
                              label="删除条目"
                              tone="danger"
                              onClick={() => setDeletingEntry(entry.domain)}
                              disabled={writesDisabled}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {entriesQuery.hasNextPage ? (
                <div className="pagination-bar">
                  <span>已显示 200 条/页</span>
                  <span className="spacer" />
                  <Button
                    size="sm"
                    icon="chevron-down"
                    loading={entriesQuery.isFetchingNextPage}
                    onClick={() => entriesQuery.fetchNextPage()}
                  >
                    加载更多
                  </Button>
                </div>
              ) : null}
            </div>
          </section>
        ) : (
          <div className="card"><Spinner label="选择域名集" /></div>
        )}
      </div>

      <Modal
        open={createOpen}
        title="新建域名集"
        subtitle="名称用于规则引用，创建后可批量导入域名"
        icon="layers"
        onClose={busy ? () => undefined : () => setCreateOpen(false)}
        footer={
          <>
            <button className="btn ghost" type="button" onClick={() => setCreateOpen(false)} disabled={busy}>
              取消
            </button>
            <button className="btn primary" type="submit" form="create-set-form" disabled={busy}>
              {busy ? <span className="spinner" /> : null}
              创建
            </button>
          </>
        }
      >
        <form id="create-set-form" onSubmit={createSet}>
          <Field
            label="名称"
            htmlFor="set-name"
            error={nameError}
            help="1–128 个字符，仅限字母、数字、点、下划线和短横线。"
          >
            <input
              id="set-name"
              className="text-input mono"
              value={createName}
              onChange={(event) => setCreateName(event.target.value)}
              placeholder="例如：ads"
              autoFocus
              spellCheck={false}
            />
          </Field>
          <Field label="描述" htmlFor="set-description" optional>
            <textarea
              id="set-description"
              className="textarea"
              value={createDesc}
              onChange={(event) => setCreateDesc(event.target.value)}
              placeholder="这个集合用来做什么？"
            />
          </Field>
        </form>
      </Modal>

      <Modal
        open={editOpen}
        title="编辑描述"
        subtitle={selectedSet?.name}
        icon="edit"
        onClose={busy ? () => undefined : () => setEditOpen(false)}
        footer={
          <>
            <button className="btn ghost" type="button" onClick={() => setEditOpen(false)} disabled={busy}>
              取消
            </button>
            <button className="btn primary" type="submit" form="edit-set-form" disabled={busy}>
              {busy ? <span className="spinner" /> : null}
              保存
            </button>
          </>
        }
      >
        <form id="edit-set-form" onSubmit={saveDescription}>
          <Field label="描述" htmlFor="set-edit-description" optional>
            <textarea
              id="set-edit-description"
              className="textarea"
              value={editDesc}
              onChange={(event) => setEditDesc(event.target.value)}
              autoFocus
            />
          </Field>
        </form>
      </Modal>

      <Modal
        open={addOpen}
        title="添加域名条目"
        subtitle={`${selectedSet?.name ?? ''} · 每行一个域名`}
        icon="plus"
        onClose={busy ? () => undefined : () => setAddOpen(false)}
        footer={
          <>
            <button className="btn ghost" type="button" onClick={() => setAddOpen(false)} disabled={busy}>
              取消
            </button>
            <button className="btn primary" type="submit" form="add-entries-form" disabled={busy}>
              {busy ? <span className="spinner" /> : null}
              添加
            </button>
          </>
        }
      >
        <form id="add-entries-form" onSubmit={add}>
          <Field
            label="域名"
            htmlFor="entry-text"
            help={`${splitTextLines(entryText).length.toLocaleString('en-US')} 条有效行 · 空行和 # 开头的行会忽略 · 单次上限 5,000`}
          >
            <textarea
              id="entry-text"
              className="textarea mono tall"
              value={entryText}
              onChange={(event) => setEntryText(event.target.value)}
              placeholder={'ads.example.com\ntracker.example.net'}
              spellCheck={false}
            />
          </Field>
        </form>
      </Modal>

      <ImportModal
        open={importOpen}
        title="导入域名列表"
        subtitle={`${selectedSet?.name ?? ''} · 文本导入上限 64 MB`}
        entityLabel="域名"
        onClose={() => setImportOpen(false)}
        onImport={(text, mode, strict) =>
          importDomains(instanceId, selectedSet?.name ?? '', text, mode, strict, revision)
        }
        onDone={() => {
          void invalidateInstance(queryClient, instanceId);
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingSet)}
        title="删除域名集"
        message={
          <>
            确定删除 <strong>{deletingSet?.name}</strong> 吗？如果仍被规则引用，AutoProxy 会拒绝删除。
          </>
        }
        confirmLabel="删除域名集"
        busy={busy}
        onConfirm={removeSet}
        onClose={() => setDeletingSet(null)}
      />

      <ConfirmDialog
        open={Boolean(deletingEntry)}
        title="删除条目"
        message={
          <>
            确定从 <strong>{selectedSet?.name}</strong> 删除 <strong>{deletingEntry}</strong> 吗？
          </>
        }
        confirmLabel="删除条目"
        busy={busy}
        onConfirm={removeEntry}
        onClose={() => setDeletingEntry(null)}
      />
    </>
  );
}
