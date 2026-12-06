import { ApiError } from '../api/http';
import type { Rule, RuleAction, RuleType } from '../../shared/types';

export function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '—';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days} 天 ${hours} 小时`;
  if (hours > 0) return `${hours} 小时 ${minutes} 分`;
  if (minutes > 0) return `${minutes} 分钟`;
  return `${Math.max(1, Math.floor(seconds))} 秒`;
}

export function shortVersion(value: string | null | undefined): string {
  if (!value) return '—';
  const match = value.match(/\d+\.\d+(?:\.\d+)?(?:[-+][\w.]+)?/);
  return match ? match[0] : value;
}

export interface VersionInfo {
  raw: string;
  version: string;
  commit?: string;
  builtAt?: string;
  /** Commit + build date, e.g. `8ed427c5* · 2026-11-25 00:19:37`. */
  buildLabel?: string;
  /** Build date for tight spaces, e.g. `11-25 00:19`. */
  buildShort?: string;
}

export function parseVersionInfo(value: string | null | undefined): VersionInfo {
  const raw = (value ?? '').trim();
  const version = raw ? shortVersion(raw) : '—';
  if (!raw) return { raw, version: '—' };

  const dateMatch = raw.match(/(\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?)/);
  const hashMatch = raw.match(/\b[0-9a-f]{7,40}\*?/i);
  const commit = hashMatch?.[0];
  const builtAt = dateMatch?.[1];
  const buildLabel = [commit, builtAt].filter(Boolean).join(' · ') || undefined;
  let buildShort: string | undefined;
  if (builtAt) buildShort = builtAt.slice(5, 16);
  else if (commit) buildShort = commit;
  return { raw, version, commit, builtAt, buildLabel, buildShort };
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatRelative(value: string | null | undefined): string {
  if (!value) return '—';
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return value;
  const delta = Math.round((time - Date.now()) / 1000);
  const abs = Math.abs(delta);
  if (abs < 45) return delta >= 0 ? '刚刚' : '刚才';
  if (abs < 3600) return `${Math.round(abs / 60)} 分钟${delta >= 0 ? '后' : '前'}`;
  if (abs < 86400) return `${Math.round(abs / 3600)} 小时${delta >= 0 ? '后' : '前'}`;
  return formatDate(value);
}

export function errorMessage(error: unknown, fallback = '操作失败'): string {
  if (error instanceof ApiError) {
    if (error.status === 412) {
      return `${error.message}。配置已在其他窗口更新${error.revision !== undefined ? `（当前 rev ${error.revision}）` : ''}，请刷新后重试。`;
    }
    if (error.status === 0) return error.message;
    if (Object.keys(error.fields).length > 0) {
      return `${error.message}：${Object.values(error.fields).join('；')}`;
    }
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return fallback;
}

export function shortId(value: string, length = 9): string {
  return value.length <= length ? value : `${value.slice(0, length)}…`;
}

export const RULE_TYPE_LABELS: Record<RuleType, string> = {
  Direct: '直接规则',
  IpNet: 'IP 段',
  DomainKeyword: '域名关键词',
  DomainSuffixSet: '域名后缀集',
  GeoIp: 'GeoIP',
};

export const RULE_TYPE_DESCRIPTIONS: Record<RuleType, string> = {
  Direct: '无匹配字段',
  IpNet: 'IP 网段',
  DomainKeyword: '域名关键字',
  DomainSuffixSet: '域名后缀集',
  GeoIp: 'MMDB 国家/地区',
};

export const RULE_TYPE_ICONS: Record<RuleType, string> = {
  Direct: 'zap',
  IpNet: 'network',
  DomainKeyword: 'type',
  DomainSuffixSet: 'layers',
  GeoIp: 'globe',
};

export const ACTION_LABELS: Record<RuleAction, string> = {
  Proxy: '代理',
  Direct: '直连',
  Block: '阻断',
  NotFound: '继续',
};

export const ACTION_CLASS: Record<RuleAction, string> = {
  Proxy: 'proxy',
  Direct: 'direct',
  Block: 'block',
  NotFound: 'continue',
};

export function ruleMatchText(rule: Rule): string {
  switch (rule.type) {
    case 'Direct':
      return '所有目标';
    case 'IpNet':
      return rule.ipnet ?? '—';
    case 'DomainKeyword':
      return rule.keyword ?? '—';
    case 'DomainSuffixSet':
      return rule.set ?? '—';
    case 'GeoIp':
      return `${rule.mmdb ?? '—'} / ${rule.country ?? '—'}`;
    default:
      return '—';
  }
}

export function ruleConditionText(rule: Rule): string {
  switch (rule.type) {
    case 'Direct':
      return '无条件（所有目标）';
    case 'IpNet':
      return `ipnet = ${rule.ipnet ?? '—'}`;
    case 'DomainKeyword':
      return `keyword = ${rule.keyword ?? '—'}`;
    case 'DomainSuffixSet':
      return `name = ${rule.set ?? '—'}`;
    case 'GeoIp':
      return `name = ${rule.mmdb ?? '—'} · country = ${rule.country ?? '—'}`;
    default:
      return '—';
  }
}

export function ruleTitle(rule: Rule): string {
  const parts = [RULE_TYPE_LABELS[rule.type], ruleConditionText(rule)];
  if (rule.rule === 'Proxy' && rule.group) parts.push(`组 ${rule.group}`);
  return parts.join(' · ');
}

export function splitTextLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
}

export function isLikelyIp(value: string): boolean {
  const ip = value.trim();
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) {
    return ip.split('.').every((part) => {
      const n = Number(part);
      return n >= 0 && n <= 255;
    });
  }
  return /^[0-9a-fA-F:]+$/.test(ip) && ip.includes(':');
}

export function pluralize(count: number, singular: string, plural = singular): string {
  return count === 1 ? singular : plural;
}
