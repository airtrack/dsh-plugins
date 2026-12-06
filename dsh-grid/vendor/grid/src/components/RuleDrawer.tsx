import { useEffect, useMemo, useState } from 'react';
import type { Rule, RuleAction, RuleInput, RuleType, Meta, DomainSet, MmdbSet } from '../../shared/types';
import { createRule, updateRule } from '../api/autoproxy';
import { ApiError } from '../api/http';
import { useToast } from './Toast';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateInstance } from '../lib/queries';
import { Drawer } from './Modal';
import { Field } from './primitives';
import { errorMessage, RULE_TYPE_LABELS } from '../lib/format';

interface Props {
  open: boolean;
  instanceId: string;
  rule?: Rule | null;
  rules: Rule[];
  meta?: Meta;
  domainSets: DomainSet[];
  mmdbSets: MmdbSet[];
  revision?: number;
  onClose: () => void;
  onSaved: () => void;
}

const TYPES: RuleType[] = ['DomainSuffixSet', 'DomainKeyword', 'IpNet', 'GeoIp', 'Direct'];
const ACTIONS: RuleAction[] = ['Proxy', 'Direct', 'Block', 'NotFound'];

const TYPE_HELP: Record<RuleType, string> = {
  Direct: '直接规则：没有匹配字段，所有目标都会命中。它本身不是「直连」，命中后的处理由「执行规则（rule）」决定。通常放在最后。',
  IpNet: '匹配目标 IP 是否落在 CIDR 网段内；不支持域名。',
  DomainKeyword: '域名包含该子串即匹配，不支持通配符。',
  DomainSuffixSet: '匹配域名后缀集合，例如集合中的 example.com 也会匹配 a.example.com。',
  GeoIp: '按目标 IP 的国家/地区匹配。只参与 TCP/UDP，不影响 DNS。',
};

const ACTION_HELP: Partial<Record<RuleAction, string>> = {
  Proxy: '命中后走代理组；留空使用默认组。',
  Direct: '命中后直连。',
  Block: '命中后阻断连接。',
  NotFound: '不产生结论，继续向下匹配。通常不需要。',
};

export function RuleDrawer({
  open,
  instanceId,
  rule,
  rules,
  meta,
  domainSets,
  mmdbSets,
  revision,
  onClose,
  onSaved,
}: Props) {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [type, setType] = useState<RuleType>('DomainSuffixSet');
  const [action, setAction] = useState<RuleAction>('Proxy');
  const [group, setGroup] = useState('');
  const [description, setDescription] = useState('');
  const [ipnet, setIpnet] = useState('');
  const [keyword, setKeyword] = useState('');
  const [set, setSet] = useState('');
  const [mmdb, setMmdb] = useState('');
  const [country, setCountry] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);

  const groups = useMemo(() => meta?.proxy_groups ?? [], [meta]);

  useEffect(() => {
    if (!open) return;
    setType(rule?.type ?? 'DomainSuffixSet');
    setAction(rule?.rule ?? 'Proxy');
    setGroup(rule?.group ?? '');
    setDescription(rule?.description ?? '');
    setIpnet(rule?.ipnet ?? '');
    setKeyword(rule?.keyword ?? '');
    setSet(rule?.set ?? domainSets[0]?.name ?? '');
    setMmdb(rule?.mmdb ?? mmdbSets[0]?.name ?? '');
    setCountry(rule?.country ?? '');
    setErrors({});
    setServerError('');
    setBusy(false);
  }, [open, rule, domainSets, mmdbSets]);

  useEffect(() => {
    if (!open) return;
    if (type === 'DomainSuffixSet' && !set) setSet(domainSets[0]?.name ?? '');
    if (type === 'GeoIp' && !mmdb) setMmdb(mmdbSets[0]?.name ?? '');
    // Only fill when switching types; do not override a user's selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, open]);

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (type === 'IpNet' && !ipnet.trim()) next.ipnet = '请输入 CIDR，例如 10.0.0.0/8';
    if (type === 'DomainKeyword' && !keyword.trim()) next.keyword = '请输入域名关键词';
    if (type === 'DomainSuffixSet' && !set) next.set = '请选择域名集';
    if (type === 'GeoIp') {
      if (!mmdb) next.mmdb = '请选择 MMDB 集合';
      if (!/^[A-Za-z]{2}$/.test(country.trim())) next.country = '请输入两位国家/地区代码，例如 US';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function buildInput(): RuleInput {
    const base = {
      type,
      rule: action,
      description: description.trim() || null,
      ...(action === 'Proxy' ? { group: group || null } : { group: null }),
    };
    if (type === 'IpNet') return { ...base, ipnet: ipnet.trim() };
    if (type === 'DomainKeyword') return { ...base, keyword: keyword.trim() };
    if (type === 'DomainSuffixSet') return { ...base, set };
    if (type === 'GeoIp') return { ...base, mmdb, country: country.trim().toUpperCase() };
    return base as RuleInput;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!validate()) return;
    setBusy(true);
    setServerError('');
    try {
      if (rule) {
        await updateRule(instanceId, rule.id, buildInput(), revision);
        notify('规则已更新');
      } else {
        const input = buildInput();
        const last = rules[rules.length - 1];
        if (last && last.type === 'Direct' && last.rule !== 'NotFound') {
          input.position = last.position;
        }
        await createRule(instanceId, input, revision);
        notify('规则已添加');
      }
      await invalidateInstance(queryClient, instanceId);
      onSaved();
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrors((current) => ({ ...current, ...error.fields }));
        setServerError(Object.keys(error.fields).length ? '' : error.message);
      } else {
        setServerError(errorMessage(error, '保存规则失败'));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={open}
      title={rule ? '编辑规则' : '添加规则'}
      subtitle={rule ? `${rule.id} · 修改后立即生效` : '新规则默认追加到末尾；保存后可拖拽或用上下箭头排序'}
      icon={rule ? 'edit' : 'plus'}
      wide
      onClose={busy ? () => undefined : onClose}
      footer={
        <>
          <button className="btn ghost" type="button" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button className="btn primary" type="submit" form="rule-form" disabled={busy}>
            {busy ? <span className="spinner" /> : null}
            {rule ? '保存修改' : '添加规则'}
          </button>
        </>
      }
    >
      <form id="rule-form" onSubmit={submit}>
        {serverError ? <div className="form-error">{serverError}</div> : null}
        <div className="form-grid">
          <Field label="规则类型" htmlFor="rule-type" help={TYPE_HELP[type]}>
            <select
              id="rule-type"
              className="select-input"
              value={type}
              onChange={(event) => setType(event.target.value as RuleType)}
            >
              {TYPES.map((item) => (
                <option key={item} value={item}>
                  {RULE_TYPE_LABELS[item]}（{item}）
                </option>
              ))}
            </select>
          </Field>
          <Field label="执行规则" htmlFor="rule-action" help={ACTION_HELP[action]}>
            <select
              id="rule-action"
              className="select-input"
              value={action}
              onChange={(event) => setAction(event.target.value as RuleAction)}
            >
              {ACTIONS.map((item) => (
                <option key={item} value={item}>
                  {item === 'Proxy'
                    ? '代理（Proxy）'
                    : item === 'Direct'
                      ? '直连（Direct）'
                      : item === 'Block'
                        ? '阻断（Block）'
                        : '继续匹配（NotFound）'}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {action === 'Proxy' ? (
          <Field label="代理组" htmlFor="rule-group" optional>
            <select
              id="rule-group"
              className="select-input"
              value={group}
              onChange={(event) => setGroup(event.target.value)}
            >
              <option value="">使用默认组</option>
              {groups.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name} · {item.http}
                </option>
              ))}
            </select>
          </Field>
        ) : null}

        {type === 'IpNet' ? (
          <Field label="CIDR 网段" htmlFor="rule-ipnet" error={errors.ipnet}>
            <input
              id="rule-ipnet"
              className="text-input mono"
              value={ipnet}
              onChange={(event) => setIpnet(event.target.value)}
              placeholder="10.0.0.0/8"
              spellCheck={false}
            />
          </Field>
        ) : null}

        {type === 'DomainKeyword' ? (
          <Field label="域名关键词" htmlFor="rule-keyword" error={errors.keyword} help="匹配包含该子串的域名，无需写 *。">
            <input
              id="rule-keyword"
              className="text-input mono"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="google"
              spellCheck={false}
            />
          </Field>
        ) : null}

        {type === 'DomainSuffixSet' ? (
          <Field
            label="域名集"
            htmlFor="rule-set"
            error={errors.set}
            help={domainSets.length === 0 ? '还没有域名集，请先在「域名集」页新建。' : '命中集合中任意后缀。'}
          >
            <select
              id="rule-set"
              className="select-input"
              value={set}
              onChange={(event) => setSet(event.target.value)}
            >
              {domainSets.length === 0 ? <option value="">暂无域名集</option> : null}
              {domainSets.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name} · {item.count.toLocaleString('en-US')} 条
                </option>
              ))}
            </select>
          </Field>
        ) : null}

        {type === 'GeoIp' ? (
          <div className="form-grid">
            <Field
              label="MMDB 集合"
              htmlFor="rule-mmdb"
              error={errors.mmdb}
              help={mmdbSets.length === 0 ? '还没有 MMDB，请先在「GeoIP」页上传。' : undefined}
            >
              <select
                id="rule-mmdb"
                className="select-input"
                value={mmdb}
                onChange={(event) => setMmdb(event.target.value)}
              >
                {mmdbSets.length === 0 ? <option value="">暂无 MMDB</option> : null}
                {mmdbSets.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="国家/地区代码" htmlFor="rule-country" error={errors.country} help="ISO 3166-1 alpha-2，例如 US、JP、HK。">
              <input
                id="rule-country"
                className="text-input mono"
                value={country}
                onChange={(event) => setCountry(event.target.value.toUpperCase().slice(0, 2))}
                placeholder="US"
                maxLength={2}
                spellCheck={false}
              />
            </Field>
          </div>
        ) : null}

        <Field label="说明" htmlFor="rule-description" optional>
          <textarea
            id="rule-description"
            className="textarea"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="这条规则是做什么的？"
            style={{ minHeight: 80 }}
          />
        </Field>

        {type === 'Direct' && action !== 'NotFound' ? (
          <div className="banner warn">
            <span className="banner-text">Direct 是直接规则：无匹配字段，所有目标都会命中，必须放在最后；它本身不是直连，命中后的处理由「执行规则（rule）」决定。</span>
          </div>
        ) : null}
      </form>
    </Drawer>
  );
}
