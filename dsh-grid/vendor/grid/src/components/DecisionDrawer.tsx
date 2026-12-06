import { useEffect, useMemo, useState } from 'react';
import type { Decision, Rule } from '../../shared/types';
import { decide } from '../api/autoproxy';
import { errorMessage, RULE_TYPE_LABELS, ruleConditionText } from '../lib/format';
import { Drawer } from './Modal';
import { Field } from './primitives';
import { Icon } from './Icon';

interface Props {
  open: boolean;
  instanceId: string;
  instanceLabel: string;
  rules: Rule[];
  onClose: () => void;
}

type Transport = 'tcp' | 'dns' | 'udp';

const TRANSPORT_LABEL: Record<Transport, string> = {
  tcp: 'TCP',
  dns: 'DNS',
  udp: 'UDP',
};

const TRANSPORT_PLACEHOLDER: Record<Transport, string> = {
  tcp: 'example.com:443',
  dns: 'example.com',
  udp: '1.2.3.4:53',
};

const DECISION_LABEL: Record<Decision['decision'], string> = {
  direct: '直连',
  proxy: '代理',
  block: '阻断',
};

const DECISION_CLASS: Record<Decision['decision'], string> = {
  direct: 'direct',
  proxy: 'proxy',
  block: 'block',
};

const TRACE_RESULT_LABEL: Record<string, string> = {
  direct: '直连',
  proxy: '代理',
  block: '阻断',
  not_found: '未命中',
};

export function DecisionDrawer({ open, instanceId, instanceLabel, rules, onClose }: Props) {
  const [transport, setTransport] = useState<Transport>('tcp');
  const [target, setTarget] = useState('');
  const [queryType, setQueryType] = useState<'A' | 'AAAA'>('A');
  const [ignoreCache, setIgnoreCache] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Decision | null>(null);

  useEffect(() => {
    if (!open) return;
    setTransport('tcp');
    setTarget('');
    setQueryType('A');
    setIgnoreCache(true);
    setBusy(false);
    setError('');
    setResult(null);
  }, [open]);

  useEffect(() => {
    setResult(null);
    setError('');
  }, [transport]);

  const ruleById = useMemo(() => new Map(rules.map((rule) => [rule.id, rule])), [rules]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!target.trim()) {
      setError('请输入测试目标');
      return;
    }
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const decision = await decide(instanceId, {
        target: target.trim(),
        transport,
        ...(transport === 'dns' ? { query_type: queryType } : {}),
        ...(transport === 'tcp' ? { ignore_cache: ignoreCache } : {}),
      });
      setResult(decision);
    } catch (submitError) {
      setError(errorMessage(submitError, '决策测试失败'));
    } finally {
      setBusy(false);
    }
  }

  const matchedRule = result?.matched_rule ? ruleById.get(result.matched_rule.id) : undefined;
  const matchedIndex = matchedRule ? rules.findIndex((rule) => rule.id === matchedRule.id) + 1 : null;

  return (
    <Drawer
      open={open}
      title="决策测试"
      subtitle={`AutoProxy · ${instanceLabel} · 使用当前已保存配置`}
      icon="target"
      onClose={busy ? () => undefined : onClose}
      footer={
        <>
          <Icon name="info" />
          测试不会修改规则；Hosts 优先于规则，GeoIP 不影响 DNS。
        </>
      }
    >
      <form onSubmit={submit}>
        <div className="field">
          <label className="field-label">传输</label>
          <div className="segmented">
            {(['tcp', 'dns', 'udp'] as Transport[]).map((item) => (
              <button
                key={item}
                type="button"
                className={transport === item ? 'active' : ''}
                onClick={() => setTransport(item)}
              >
                {TRANSPORT_LABEL[item]}
              </button>
            ))}
          </div>
        </div>

        <Field
          label="目标"
          htmlFor="decision-target"
          help={
            transport === 'tcp'
              ? 'TCP 目标格式：host:port 或 IP:port。'
              : transport === 'dns'
                ? 'DNS 目标只填写域名。'
                : 'UDP 目标必须是 IP:port。'
          }
        >
          <input
            id="decision-target"
            className="text-input mono"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            placeholder={TRANSPORT_PLACEHOLDER[transport]}
            spellCheck={false}
            autoFocus
          />
        </Field>

        {transport === 'dns' ? (
          <Field label="查询类型" htmlFor="decision-query-type">
            <select
              id="decision-query-type"
              className="select-input"
              value={queryType}
              onChange={(event) => setQueryType(event.target.value as 'A' | 'AAAA')}
            >
              <option value="A">A（IPv4）</option>
              <option value="AAAA">AAAA（IPv6）</option>
            </select>
          </Field>
        ) : null}

        {transport === 'tcp' ? (
          <label className="check-row" style={{ marginBottom: 14 }}>
            <input
              type="checkbox"
              checked={ignoreCache}
              onChange={(event) => setIgnoreCache(event.target.checked)}
            />
            忽略 DNS 路径缓存
          </label>
        ) : null}

        {error ? <div className="form-error">{error}</div> : null}

        <button className="btn primary w-full" type="submit" disabled={busy} style={{ height: 38 }}>
          {busy ? <span className="spinner" /> : <Icon name="play" />}
          运行测试
        </button>
      </form>

      {result ? (
        <div className="decision-result mt-16">
          <div className="decision-head">
            <div className="decision-title">
              <span className={`badge ${DECISION_CLASS[result.decision]}`}>
                <span className="bdot" />
                {DECISION_LABEL[result.decision]}
              </span>
              {result.group ? <span className="group-chip accent">{result.group}</span> : null}
            </div>
            <div className="decision-sub">
              {result.hosts_override
                ? `Hosts 覆盖命中：${result.hosts_override}，规则未参与`
                : matchedRule
                  ? `命中第 ${matchedIndex} 条 · ${RULE_TYPE_LABELS[matchedRule.type]} · ${ruleConditionText(matchedRule)}`
                  : '没有命中规则，使用直连'}
            </div>
          </div>
          <div className="decision-meta">
            <div>
              <span>耗时</span>
              <strong>{result.elapsed_ms} ms</strong>
            </div>
            <div>
              <span>DNS 缓存</span>
              <strong>{result.dns_cache ?? '—'}</strong>
            </div>
            <div>
              <span>Hosts</span>
              <strong>{result.hosts_override ?? '未覆盖'}</strong>
            </div>
          </div>
          {result.group_ignored ? (
            <div className="banner info" style={{ margin: 12 }}>
              <span className="banner-text">UDP 忽略规则里的代理组，固定使用默认组。</span>
            </div>
          ) : null}
          <div className="decision-trace">
            <div className="decision-trace-title">
              <span>决策轨迹</span>
              <span>
                检查 {result.trace.length} 条 · {result.transport}
              </span>
            </div>
            {result.trace.length === 0 ? (
              <div className="empty-inline">Hosts 命中，规则未参与决策。</div>
            ) : (
              <div className="trace-list-full">
                {result.trace.map((trace) => {
                  const rule = ruleById.get(trace.rule_id);
                  const hit = result.matched_rule?.id === trace.rule_id;
                  return (
                    <div key={trace.rule_id} className={`trace-row ${hit ? 'hit' : ''}`}>
                      <span className="trace-dot" />
                      <span className="trace-rule-id">{rule ? `#${rules.findIndex((item) => item.id === rule.id) + 1}` : shortRuleId(trace.rule_id)}</span>
                      <span className="trace-name">
                        {rule
                          ? `${RULE_TYPE_LABELS[rule.type]} · ${ruleConditionText(rule)}`
                          : trace.rule_id}
                      </span>
                      <span className="trace-result">
                        {TRACE_RESULT_LABEL[trace.result] ?? trace.result}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </Drawer>
  );
}

function shortRuleId(id: string): string {
  if (id.length <= 8) return id;
  return id.startsWith('r-') ? id.slice(0, 8) : id.slice(0, 6);
}
