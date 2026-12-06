import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Rule, RuleAction, RuleType } from '../../../shared/types';
import { deleteRule, reorderRules } from '../../api/autoproxy';
import { ApiError } from '../../api/http';
import { RuleDrawer } from '../../components/RuleDrawer';
import { ConfirmDialog } from '../../components/Modal';
import { Icon } from '../../components/Icon';
import { ActionBadge, Button, EmptyState, ErrorState, IconButton, Spinner } from '../../components/primitives';
import { useToast } from '../../components/Toast';
import { useDomainSets, useMeta, useMmdbSets, useRules, qk, invalidateInstance } from '../../lib/queries';
import {
  ACTION_LABELS,
  errorMessage,
  RULE_TYPE_DESCRIPTIONS,
  RULE_TYPE_ICONS,
  RULE_TYPE_LABELS,
  ruleConditionText,
  ruleMatchText,
} from '../../lib/format';

interface Props {
  instanceId: string;
}

export function RulesTab({ instanceId }: Props) {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const rulesQuery = useRules(instanceId);
  const metaQuery = useMeta(instanceId);
  const domainSetsQuery = useDomainSets(instanceId);
  const mmdbQuery = useMmdbSets(instanceId);

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [typeFilter, setTypeFilter] = useState<'all' | RuleType>('all');
  const [actionFilter, setActionFilter] = useState<'all' | RuleAction>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<Rule | null>(null);
  const [deleting, setDeleting] = useState<Rule | null>(null);
  const [conflict, setConflict] = useState('');
  const [dragOver, setDragOver] = useState<number | null>(null);
  const dragFrom = useRef<number | null>(null);

  const rules = rulesQuery.data?.rules ?? [];
  const revision = rulesQuery.data?.revision;

  const reorderMutation = useMutation({
    mutationFn: (vars: { ids: string[]; revision?: number }) =>
      reorderRules(instanceId, vars.ids, vars.revision),
    onSuccess: (data) => {
      queryClient.setQueryData(qk.rules(instanceId), data);
      invalidateInstance(queryClient, instanceId);
      notify('规则顺序已保存');
    },
    onError: (error) => {
      notify(errorMessage(error), 'error');
      if (error instanceof ApiError && error.status === 412) {
        setConflict(
          error.revision !== undefined
            ? `配置已被其他窗口修改（当前 rev ${error.revision}）。请重新加载后再排序。`
            : '配置已被其他窗口修改，请重新加载。'
        );
      }
      queryClient.invalidateQueries({ queryKey: qk.rules(instanceId) });
    },
  });

  const writesDisabled = rulesQuery.isFetching || reorderMutation.isPending;

  const deleteMutation = useMutation({
    mutationFn: (rule: Rule) => deleteRule(instanceId, rule.id, revision),
    onSuccess: () => {
      void invalidateInstance(queryClient, instanceId);
      notify('规则已删除');
      setDeleting(null);
    },
    onError: (error) => {
      notify(errorMessage(error), 'error');
      if (error instanceof ApiError && error.status === 412) {
        setConflict('配置已被其他窗口修改，请重新加载。');
        queryClient.invalidateQueries({ queryKey: qk.rules(instanceId) });
      }
      setDeleting(null);
    },
  });

  const filtered = useMemo(() => {
    const keyword = deferredSearch.trim().toLowerCase();
    return rules.filter((rule) => {
      if (typeFilter !== 'all' && rule.type !== typeFilter) return false;
      if (actionFilter !== 'all' && rule.rule !== actionFilter) return false;
      if (!keyword) return true;
      const haystack = [
        rule.id,
        RULE_TYPE_LABELS[rule.type],
        rule.type,
        ruleMatchText(rule),
        ruleConditionText(rule),
        rule.description ?? '',
        rule.group ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(keyword);
    });
  }, [rules, deferredSearch, typeFilter, actionFilter]);

  const catchAllShadowed = rules.some(
    (rule, index) => rule.type === 'Direct' && rule.rule !== 'NotFound' && index < rules.length - 1
  );

  function openCreate() {
    if (writesDisabled) return;
    setEditingRule(null);
    setDrawerOpen(true);
  }

  function openEdit(rule: Rule) {
    if (writesDisabled) return;
    setEditingRule(rule);
    setDrawerOpen(true);
  }

  function optimisticOrder(nextRules: Rule[]) {
    const current = rulesQuery.data;
    if (!current) return;
    const normalized = nextRules.map((rule, index) => ({ ...rule, position: index }));
    queryClient.setQueryData(qk.rules(instanceId), {
      revision: current.revision,
      rules: normalized,
    });
    reorderMutation.mutate(
      { ids: normalized.map((rule) => rule.id), revision: current.revision },
      {
        onError: () => {
          queryClient.setQueryData(qk.rules(instanceId), current);
        },
      }
    );
  }

  function moveRule(from: number, to: number) {
    if (writesDisabled) return;
    if (from === to || from < 0 || to < 0 || from >= rules.length || to >= rules.length) return;
    const next = [...rules];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    optimisticOrder(next);
  }

  function handleDrop(to: number) {
    const from = dragFrom.current;
    dragFrom.current = null;
    setDragOver(null);
    if (from === null) return;
    moveRule(from, to);
  }

  if (rulesQuery.isLoading) {
    return (
      <div className="card">
        <Spinner label="加载规则" />
      </div>
    );
  }

  if (rulesQuery.isError) {
    return (
      <ErrorState
        title="无法读取规则"
        message={errorMessage(rulesQuery.error)}
        onRetry={() => rulesQuery.refetch()}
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
                queryClient.invalidateQueries({ queryKey: qk.rules(instanceId) });
                queryClient.invalidateQueries({ queryKey: qk.status(instanceId) });
              }}
            >
              重新加载
            </Button>
          </div>
        </div>
      ) : null}

      {catchAllShadowed ? (
        <div className="banner warn mb-12">
          <Icon name="alert" />
          <span className="banner-text">
            有一条 Direct「直接规则」不在最后，它后面的规则不会生效。它不是「直连」；命中后的处理由「执行规则」决定。
          </span>
        </div>
      ) : null}

      <div className="toolbar">
        <label className="input search-wide">
          <Icon name="search" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索规则 ID、匹配值、说明…"
            aria-label="搜索规则"
          />
        </label>
        <select
          className="select-input toolbar-select"
          value={typeFilter}
          onChange={(event) => setTypeFilter(event.target.value as 'all' | RuleType)}
          aria-label="按类型筛选"
          style={{ width: 136 }}
        >
          <option value="all">所有类型</option>
          {(Object.keys(RULE_TYPE_LABELS) as RuleType[]).map((type) => (
            <option key={type} value={type}>
              {RULE_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
        <select
          className="select-input toolbar-select"
          value={actionFilter}
          onChange={(event) => setActionFilter(event.target.value as 'all' | RuleAction)}
          aria-label="按动作筛选"
          style={{ width: 144 }}
        >
          <option value="all">所有执行规则</option>
          {(Object.keys(ACTION_LABELS) as RuleAction[]).map((action) => (
            <option key={action} value={action}>
              {ACTION_LABELS[action]}
            </option>
          ))}
        </select>
        <div className="spacer" />
        <span className="result-count">
          {filtered.length}/{rules.length} 条 · rev {revision ?? '—'}
        </span>
        <Button variant="primary" icon="plus" onClick={openCreate} disabled={writesDisabled}>
          添加规则
        </Button>
      </div>
      <div className="hint">
        <Icon name="info" />
        按顺序匹配，命中即停。Direct 是「直接规则」（无匹配字段），命中后的处理看「执行规则」；它不是直连。拖拽左侧手柄或使用行内上下箭头调整优先级。
      </div>

      {rules.length === 0 ? (
        <EmptyState
          icon="route"
          title="还没有规则"
          description="AutoProxy 在没有规则命中时默认直连。创建第一条规则开始分流；可以先用域名集或域名关键词。"
          actions={
            <Button variant="primary" icon="plus" onClick={openCreate}>
              添加第一条规则
            </Button>
          }
        />
      ) : (
        <div className="card rule-card">
          <div className="table-scroll">
            <table className="rule-table rules-table">
              <thead>
                <tr>
                  <th>序号</th>
                  <th>类型 / 匹配条件</th>
                  <th>执行规则</th>
                  <th>代理组</th>
                  <th>说明</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((rule) => {
                  const index = rules.findIndex((item) => item.id === rule.id);
                  const isDirectLast = rule.type === 'Direct' && index < rules.length - 1;
                  return (
                    <tr
                      key={rule.id}
                      className={dragOver === index ? 'drag-over' : ''}
                      onDragOver={(event) => {
                        event.preventDefault();
                        if (dragOver !== index) setDragOver(index);
                      }}
                      onDragLeave={() => setDragOver((current) => (current === index ? null : current))}
                      onDrop={(event) => {
                        event.preventDefault();
                        handleDrop(index);
                      }}
                    >
                      <td className="rule-index">
                        <div className="grip-row">
                          <span
                            className="grip"
                            draggable
                            title="拖拽调整顺序"
                            onDragStart={(event) => {
                              dragFrom.current = index;
                              event.dataTransfer.effectAllowed = 'move';
                              event.dataTransfer.setData('text/plain', String(index));
                            }}
                            onDragEnd={() => {
                              dragFrom.current = null;
                              setDragOver(null);
                            }}
                          >
                            <Icon name="grip" />
                          </span>
                          <span className="num">{index + 1}</span>
                        </div>
                      </td>
                      <td className="rule-condition-cell">
                        <div className="condition-cell">
                          <span className={`type-icon type-icon-${rule.type.toLowerCase()}`}>
                            <Icon name={RULE_TYPE_ICONS[rule.type]} />
                          </span>
                          <div className="condition-body">
                            <div className="condition-main">
                              <span className="rule-type-badge">{rule.type}</span>
                              <span className="condition-text">{ruleConditionText(rule)}</span>
                            </div>
                            <div className="condition-sub">{RULE_TYPE_DESCRIPTIONS[rule.type]}</div>
                          </div>
                        </div>
                        {isDirectLast ? (
                          <div className="rule-warning">
                            <Icon name="alert" />
                            Direct 不在最后，后续规则不会生效
                          </div>
                        ) : null}
                      </td>
                      <td className="rule-action-cell">
                        <ActionBadge action={rule.rule} />
                      </td>
                      <td className="group-cell">
                        {rule.rule === 'Proxy' ? (
                          <span className={`group-chip ${rule.group ? 'accent' : ''}`}>
                            {rule.group || '默认'}
                          </span>
                        ) : (
                          <span className="faint mono">—</span>
                        )}
                      </td>
                      <td className={`rule-desc-cell ${rule.description ? '' : 'is-empty'}`}>
                        <div className="desc" title={rule.description ?? ''}>
                          {rule.description || '—'}
                        </div>
                      </td>
                      <td className="row-actions">
                        <div className="row-action-group">
                          <IconButton
                            icon="arrow-up"
                            label="上移"
                            disabled={index === 0 || writesDisabled}
                            onClick={() => moveRule(index, index - 1)}
                          />
                          <IconButton
                            icon="arrow-down"
                            label="下移"
                            disabled={index === rules.length - 1 || writesDisabled}
                            onClick={() => moveRule(index, index + 1)}
                          />
                          <IconButton icon="edit" label="编辑规则" onClick={() => openEdit(rule)} disabled={writesDisabled} />
                          <IconButton
                            icon="trash"
                            label="删除规则"
                            tone="danger"
                            onClick={() => setDeleting(rule)}
                            disabled={writesDisabled}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filtered.length === 0 ? (
            <div className="empty-inline">没有符合筛选条件的规则。</div>
          ) : null}
          <div className="table-foot">
            <span>
              共 <span className="mono">{rules.length}</span> 条 · 上限{' '}
              {metaQuery.data?.limits.max_rules.toLocaleString('en-US') ?? '10,000'}
            </span>
            <span>
              当前 rev <span className="mono">{revision ?? '—'}</span>
            </span>
          </div>
        </div>
      )}

      <RuleDrawer
        open={drawerOpen}
        instanceId={instanceId}
        rule={editingRule}
        rules={rules}
        meta={metaQuery.data}
        domainSets={domainSetsQuery.data?.domain_sets ?? []}
        mmdbSets={mmdbQuery.data?.mmdb_sets ?? []}
        revision={revision}
        onClose={() => setDrawerOpen(false)}
        onSaved={() => undefined}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="删除规则"
        message={
          <>
            确定删除 <strong>{deleting ? ruleConditionText(deleting) : ''}</strong> 这条规则吗？删除后立即生效。
          </>
        }
        confirmLabel="删除规则"
        busy={deleteMutation.isPending}
        onConfirm={() => deleting && deleteMutation.mutate(deleting)}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
