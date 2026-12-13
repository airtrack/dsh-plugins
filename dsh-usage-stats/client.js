window.__ModuleLoader__.load({
  id: '@local/dsh-usage-stats',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const ENDPOINT = '/plugin-usage-stats'
    const BUDGET_KEY = 'dsh.usage-stats.budget-cny'
    const DEFAULT_BUDGET = 150
    const NUMBER_LOCALE = (() => {
      try {
        return navigator.language || 'en'
      } catch {
        return 'en'
      }
    })()

    const DICT = {
      zh: {
        'nav.label': '用量与资源',
        'page.title': '用量与资源',
        'page.subtitle': '基于本机真实会话日志的 Token、成本与运行状态',
        'header.source': '本机 · 真实会话',
        'header.updated': '统计于',
        'header.refreshing': '正在重算',
        'header.live': '运行中',
        'action.refresh': '刷新',
        'action.retry': '重试',
        'loading.title': '正在剖析会话日志',
        'loading.hint': '首次统计需要读取完整会话日志，可能需要几秒。',
        'error.title': '无法读取统计数据',
        'error.hint': '请确认插件的 Host 半已加载，然后重试。',
        'error.banner': '刷新失败，当前显示的是上次统计。',
        'error.timeout': '刷新超时，请重试。',
        'kpi.totalTokens': '总 Token 消耗',
        'kpi.sessions': '会话数量',
        'kpi.estCost': '估算成本',
        'kpi.budgetUsage': '本月预算使用',
        'kpi.input': '输入',
        'kpi.cache': '缓存读取',
        'kpi.output': '输出',
        'kpi.root': '主会话',
        'kpi.subagent': '子代理',
        'kpi.live': '实时',
        'kpi.month': '本月',
        'kpi.today': '今日',
        'kpi.used': '已用',
        'kpi.budget': '预算',
        'kpi.remaining': '剩余',
        'account.balance': '账户余额',
        'account.bonus': '赠送',
        'account.unavailable': '余额暂不可用',
        'kpi.over': '超出',
        'kpi.budgetLocal': '仅保存在此浏览器',
        'kpi.budgetAria': '每月预算（人民币）',
        'timeline.title': 'Token 消耗时间线',
        'timeline.subtitle': '按本地日期汇总真实用量，柱高为 Token',
        'range.7': '7 天',
        'range.30': '30 天',
        'range.90': '90 天',
        'range.all': '全部',
        'legend.input': '未缓存输入',
        'legend.cache': '缓存读取',
        'legend.output': '输出',
        'timeline.empty': '所选时间范围内没有 Token 用量',
        'cpu.title': 'CPU 与运行状态',
        'cpu.subtitle': 'Host 每 5 秒采样',
        'cpu.utilization': 'CPU 占用',
        'cpu.sampling': '采样中',
        'cpu.statusIdle': '空闲',
        'cpu.statusNormal': '正常',
        'cpu.statusBusy': '繁忙',
        'cpu.statusHigh': '高负载',
        'cpu.load': '负载均值',
        'cpu.process': 'Harness 进程',
        'cpu.memory': '系统内存（含缓存）',
        'cpu.rss': '进程内存',
        'cpu.cores': '核心',
        'cpu.uptime': '系统运行',
        'cpu.host': '主机',
        'cpu.updated': '采样于',
        'sessions.title': '各会话用量',
        'sessions.subtitle': '来自真实会话日志的 Token 与估算成本',
        'sessions.count': '共',
        'sessions.unit': '个会话',
        'sessions.sortUpdated': '最近',
        'sessions.sortTokens': 'Token',
        'sessions.sortCost': '成本',
        'table.session': '会话',
        'table.model': '模型',
        'table.tokens': 'Token',
        'table.cost': '成本',
        'table.time': '时间',
        'session.untitled': '未命名会话',
        'session.subagent': '子代理',
        'session.unreadable': '日志不可读，未计入 Token 与成本',
        'session.unreadableBadge': '无法统计',
        'session.breakdown': '输入',
        'session.cache': '缓存',
        'session.output': '输出',
        'session.empty': '没有会话记录',
        'pricing.title': '成本口径',
        'pricing.note': '成本按 DeepSeek 官方人民币峰谷价直接计算：缓存命中、缓存未命中与输出分别计价；峰时按北京时间工作日 09–12、14–18 点，未应用法定节假日。',
        'pricing.unknown': '以下模型缺少定价，按 deepseek-flash 估算：',
        'footer.local': 'Host 数据路由仅接受已登录的 DSH 浏览器请求。',
        'unit.day': '天',
        'unit.hour': '小时',
        'unit.minute': '分',
        'unit.second': '秒',
        'unit.token': 'token',
      },
      en: {
        'nav.label': 'Usage & Resources',
        'page.title': 'Usage & Resources',
        'page.subtitle': 'Tokens, estimated cost, and live host load from real local session logs',
        'header.source': 'Local · real sessions',
        'header.updated': 'Updated',
        'header.refreshing': 'Recalculating',
        'header.live': 'Running',
        'action.refresh': 'Refresh',
        'action.retry': 'Retry',
        'loading.title': 'Folding session logs',
        'loading.hint': 'The first pass reads complete session logs and may take a few seconds.',
        'error.title': 'Could not read usage data',
        'error.hint': 'Make sure the plugin Host half is loaded, then retry.',
        'error.banner': 'Refresh failed; showing the last successful snapshot.',
        'error.timeout': 'Refresh timed out; try again.',
        'kpi.totalTokens': 'Total tokens',
        'kpi.sessions': 'Sessions',
        'kpi.estCost': 'Estimated cost',
        'kpi.budgetUsage': 'Monthly budget',
        'kpi.input': 'Input',
        'kpi.cache': 'Cache read',
        'kpi.output': 'Output',
        'kpi.root': 'main sessions',
        'kpi.subagent': 'subagents',
        'kpi.live': 'live',
        'kpi.month': 'Month',
        'kpi.today': 'Today',
        'kpi.used': 'Used',
        'kpi.budget': 'Budget',
        'kpi.remaining': 'Remaining',
        'account.balance': 'Account balance',
        'account.bonus': 'Bonus',
        'account.unavailable': 'Balance unavailable',
        'kpi.over': 'Over',
        'kpi.budgetLocal': 'Saved in this browser only',
        'kpi.budgetAria': 'Monthly budget in CNY',
        'timeline.title': 'Token usage timeline',
        'timeline.subtitle': 'Real usage by local calendar day; bar height is tokens',
        'range.7': '7d',
        'range.30': '30d',
        'range.90': '90d',
        'range.all': 'All',
        'legend.input': 'Uncached input',
        'legend.cache': 'Cache read',
        'legend.output': 'Output',
        'timeline.empty': 'No token usage in the selected range',
        'cpu.title': 'CPU & runtime',
        'cpu.subtitle': 'Host samples every 5 seconds',
        'cpu.utilization': 'CPU load',
        'cpu.sampling': 'Sampling',
        'cpu.statusIdle': 'Idle',
        'cpu.statusNormal': 'Normal',
        'cpu.statusBusy': 'Busy',
        'cpu.statusHigh': 'High load',
        'cpu.load': 'Load avg',
        'cpu.process': 'Harness process',
        'cpu.memory': 'System memory (incl. cache)',
        'cpu.rss': 'Process RSS',
        'cpu.cores': 'Cores',
        'cpu.uptime': 'System uptime',
        'cpu.host': 'Host',
        'cpu.updated': 'Sampled',
        'sessions.title': 'Per-session usage',
        'sessions.subtitle': 'Tokens and estimated cost from each real session log',
        'sessions.count': 'Total',
        'sessions.unit': 'sessions',
        'sessions.sortUpdated': 'Recent',
        'sessions.sortTokens': 'Tokens',
        'sessions.sortCost': 'Cost',
        'table.session': 'Session',
        'table.model': 'Model',
        'table.tokens': 'Tokens',
        'table.cost': 'Cost',
        'table.time': 'Time',
        'session.untitled': 'Untitled session',
        'session.subagent': 'Subagent',
        'session.unreadable': 'Log unreadable; excluded from tokens and cost',
        'session.unreadableBadge': 'Unreadable',
        'session.breakdown': 'In',
        'session.cache': 'Cache',
        'session.output': 'Out',
        'session.empty': 'No sessions recorded',
        'pricing.title': 'Cost basis',
        'pricing.note': 'Calculated directly from the published DeepSeek CNY peak/off-peak prices: cache hit, cache miss, and output priced separately. Peak is Beijing-time weekdays 09–12 and 14–18; public holidays are not applied.',
        'pricing.unknown': 'These models have no price entry and are estimated at deepseek-flash rates:',
        'footer.local': 'The Host data route accepts DSH-authenticated browser requests only.',
        'unit.day': 'd',
        'unit.hour': 'h',
        'unit.minute': 'm',
        'unit.second': 's',
        'unit.token': 'tokens',
      },
    }

    const CSS = `
      .dsh-usage-page {
        height: 100%;
        min-height: 100%;
        box-sizing: border-box;
        overflow-y: auto;
        overflow-x: hidden;
        padding: 26px 30px 34px;
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        font-size: 15px;
        line-height: 1.45;
      }
      .dsh-usage-shell {
        width: 100%;
        max-width: 1180px;
        margin: 0 auto;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .dsh-usage-header {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 18px;
        flex-wrap: wrap;
        padding-bottom: 2px;
      }
      .dsh-usage-header-main { min-width: 0; }
      .dsh-usage-eyebrow {
        display: flex;
        align-items: center;
        gap: 7px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        font-weight: 500;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }
      .dsh-usage-live-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--dsw-alias-state-success-primary);
        flex: none;
      }
      .dsh-usage-title {
        margin: 5px 0 0;
        font-size: 26px;
        line-height: 1.15;
        letter-spacing: -0.025em;
        font-weight: 600;
      }
      .dsh-usage-subtitle {
        margin: 5px 0 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 14px;
      }
      .dsh-usage-header-actions {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
      }
      .dsh-usage-updated {
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        white-space: nowrap;
      }
      .dsh-usage-balance {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        justify-content: center;
        gap: 1px;
        min-height: 32px;
        padding: 4px 10px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 8px;
        background: var(--dsw-alias-bg-layer-1);
        white-space: nowrap;
      }
      .dsh-usage-balance-label {
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        line-height: 1.2;
      }
      .dsh-usage-balance-value {
        color: var(--dsw-alias-label-primary);
        font-size: 17px;
        font-weight: 600;
        line-height: 1.15;
        font-variant-numeric: tabular-nums;
      }
      .dsh-usage-balance-note {
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        line-height: 1.2;
        font-variant-numeric: tabular-nums;
      }
      .dsh-usage-balance.is-muted .dsh-usage-balance-value {
        color: var(--dsw-alias-label-secondary);
        font-size: 13px;
        font-weight: 500;
      }
      .dsh-usage-button {
        appearance: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        min-height: 32px;
        padding: 5px 10px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 8px;
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 13px;
        line-height: 1;
        cursor: pointer;
        transition: background 120ms ease, border-color 120ms ease;
      }
      .dsh-usage-button:hover {
        background: var(--dsw-alias-bg-layer-2);
        border-color: var(--dsw-alias-border-l2);
      }
      .dsh-usage-button:disabled { cursor: default; opacity: 0.62; }
      .dsh-usage-button:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: 2px;
      }
      .dsh-usage-button[aria-pressed="true"] {
        border-color: var(--dsw-alias-brand-primary);
        background: var(--dsw-alias-bg-layer-2);
      }
      .dsh-usage-button-icon { padding: 5px; width: 30px; }
      .dsh-usage-spin { animation: dsh-usage-spin 900ms linear infinite; }
      .dsh-usage-kpis {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 12px;
      }
      .dsh-usage-card {
        background: var(--dsw-alias-bg-layer-1);
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 12px;
      }
      .dsh-usage-kpi {
        position: relative;
        min-width: 0;
        min-height: 156px;
        padding: 14px 15px 13px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        overflow: hidden;
      }
      .dsh-usage-kpi::before {
        content: "";
        position: absolute;
        inset: 0 0 auto 0;
        height: 2px;
        background: var(--dsw-alias-brand-primary);
        opacity: 0.7;
      }
      .dsh-usage-kpi--cost::before { background: var(--dsw-alias-state-success-primary); }
      .dsh-usage-kpi--budget::before { background: var(--dsw-alias-state-warn-primary); }
      .dsh-usage-kpi-label {
        color: var(--dsw-alias-label-secondary);
        font-size: 13px;
        line-height: 1.3;
      }
      .dsh-usage-kpi-value {
        font-size: 30px;
        line-height: 1.1;
        font-weight: 600;
        letter-spacing: -0.035em;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .dsh-usage-token { white-space: nowrap; }
      .dsh-usage-token-unit,
      .dsh-usage-token-aux {
        font-weight: 500;
        letter-spacing: 0;
        color: var(--dsw-alias-label-secondary);
      }
      .dsh-usage-token-aux {
        margin-left: 3px;
        font-weight: 400;
        white-space: nowrap;
      }
      .dsh-usage-kpi-value .dsh-usage-token-unit { font-size: 13px; }
      .dsh-usage-kpi-value .dsh-usage-token-aux { font-size: 11px; }
      .dsh-usage-table .dsh-usage-token-unit { font-size: 11px; }
      .dsh-usage-table .dsh-usage-token-aux { font-size: 11px; }
      .dsh-usage-kpi-sub {
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 1.5;
        font-variant-numeric: tabular-nums;
      }
      .dsh-usage-kpi-sub strong {
        color: var(--dsw-alias-label-primary);
        font-weight: 500;
      }
      .dsh-usage-kpi-foot {
        margin-top: auto;
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        line-height: 1.4;
      }
      .dsh-usage-live-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        margin-left: 5px;
        padding: 1px 6px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2);
        font-size: 11px;
        color: var(--dsw-alias-label-secondary);
        vertical-align: 1px;
      }
      .dsh-usage-progress {
        width: 100%;
        height: 6px;
        margin-top: 4px;
        overflow: hidden;
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2);
      }
      .dsh-usage-progress > span {
        display: block;
        height: 100%;
        border-radius: inherit;
        background: var(--dsw-alias-brand-primary);
        transition: width 260ms ease;
      }
      .dsh-usage-progress.is-over > span { background: var(--dsw-alias-state-error-primary); }
      .dsh-usage-budget-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }
      .dsh-usage-budget-edit {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        white-space: nowrap;
      }
      .dsh-usage-budget-edit input {
        width: 54px;
        box-sizing: border-box;
        padding: 2px 5px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 5px;
        background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 12px;
        font-variant-numeric: tabular-nums;
      }
      .dsh-usage-budget-edit input:focus-visible {
        outline: 1px solid var(--dsw-alias-brand-primary);
        outline-offset: 1px;
      }
      .dsh-usage-budget-currency { opacity: 0.72; }
      .dsh-usage-grid {
        display: grid;
        grid-template-columns: minmax(0, 1.9fr) minmax(280px, 1fr);
        gap: 12px;
        align-items: stretch;
      }
      .dsh-usage-panel {
        min-width: 0;
        padding: 15px;
        display: flex;
        flex-direction: column;
        gap: 11px;
      }
      .dsh-usage-panel-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }
      .dsh-usage-panel-title {
        margin: 0;
        font-size: 16px;
        line-height: 1.25;
        font-weight: 600;
        letter-spacing: -0.01em;
      }
      .dsh-usage-panel-sub {
        margin: 3px 0 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 1.4;
      }
      .dsh-usage-ranges {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-wrap: wrap;
      }
      .dsh-usage-range {
        min-height: 28px;
        padding: 3px 7px;
        font-size: 12px;
      }
      .dsh-usage-chart {
        display: block;
        width: 100%;
        height: auto;
        min-height: 220px;
        overflow: visible;
      }
      .dsh-usage-chart-label {
        fill: var(--dsw-alias-label-secondary);
        font-size: 11px;
        font-variant-numeric: tabular-nums;
      }
      .dsh-usage-chart-grid { stroke: var(--dsw-alias-border-l1); stroke-width: 1; }
      .dsh-usage-chart-bar { opacity: 0.92; }
      .dsh-usage-chart-group:hover .dsh-usage-chart-bar { opacity: 0.68; }
      .dsh-usage-chart-empty {
        min-height: 220px;
        display: flex;
        align-items: center;
        justify-content: center;
        border: 1px dashed var(--dsw-alias-border-l1);
        border-radius: 8px;
        color: var(--dsw-alias-label-secondary);
        font-size: 13px;
      }
      .dsh-usage-legend {
        display: flex;
        align-items: center;
        gap: 13px;
        flex-wrap: wrap;
        margin-top: auto;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
      }
      .dsh-usage-legend-item { display: inline-flex; align-items: center; gap: 5px; }
      .dsh-usage-dot {
        width: 6px;
        height: 6px;
        border-radius: 2px;
        background: var(--dsw-alias-brand-primary);
        flex: none;
      }
      .dsh-usage-dot--cache { background: var(--dsw-alias-state-idle-primary); }
      .dsh-usage-dot--output { background: var(--dsw-alias-state-success-primary); }
      .dsh-usage-cpu-top {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }
      .dsh-usage-gauge {
        width: 118px;
        height: 118px;
        flex: none;
      }
      .dsh-usage-gauge-track { stroke: var(--dsw-alias-border-l1); }
      .dsh-usage-gauge-value {
        fill: var(--dsw-alias-label-primary);
        font-size: 24px;
        font-weight: 600;
        letter-spacing: -0.04em;
        font-variant-numeric: tabular-nums;
      }
      .dsh-usage-gauge-caption {
        fill: var(--dsw-alias-label-secondary);
        font-size: 10px;
      }
      .dsh-usage-cpu-metrics {
        display: flex;
        flex-direction: column;
        gap: 7px;
        min-width: 0;
        flex: 1;
      }
      .dsh-usage-metric {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 10px;
        min-width: 0;
        font-size: 12px;
      }
      .dsh-usage-metric-label {
        color: var(--dsw-alias-label-secondary);
        white-space: nowrap;
      }
      .dsh-usage-metric-value {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
      }
      .dsh-usage-status {
        display: inline-flex;
        align-items: center;
        padding: 2px 7px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        white-space: nowrap;
      }
      .dsh-usage-sparkline {
        display: block;
        width: 100%;
        height: 48px;
        overflow: visible;
      }
      .dsh-usage-sparkline-empty {
        height: 48px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        border: 1px dashed var(--dsw-alias-border-l1);
        border-radius: 6px;
      }
      .dsh-usage-divider {
        height: 1px;
        background: var(--dsw-alias-border-l1);
      }
      .dsh-usage-detail-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 7px 12px;
      }
      .dsh-usage-memory-row {
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      .dsh-usage-memory-line {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
      }
      .dsh-usage-memory-line strong {
        color: var(--dsw-alias-label-primary);
        font-weight: 500;
        font-variant-numeric: tabular-nums;
      }
      .dsh-usage-memory-bar {
        height: 4px;
        border-radius: 999px;
        overflow: hidden;
        background: var(--dsw-alias-bg-layer-2);
      }
      .dsh-usage-memory-bar > span {
        display: block;
        height: 100%;
        border-radius: inherit;
        background: var(--dsw-alias-brand-primary);
      }
      .dsh-usage-cpu-foot {
        margin-top: auto;
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        min-width: 0;
      }
      .dsh-usage-cpu-model {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dsh-usage-cpu-time { white-space: nowrap; }
      .dsh-usage-sessions { overflow: hidden; }
      .dsh-usage-sessions-tools {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }
      .dsh-usage-count {
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        margin-right: 3px;
        white-space: nowrap;
      }
      .dsh-usage-table-scroll {
        overflow: auto;
        max-height: 430px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 8px;
      }
      .dsh-usage-table {
        width: 100%;
        min-width: 800px;
        border-collapse: separate;
        border-spacing: 0;
        font-size: 13px;
      }
      .dsh-usage-table th {
        position: sticky;
        top: 0;
        z-index: 1;
        padding: 9px 11px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        font-weight: 500;
        text-align: left;
        white-space: nowrap;
      }
      .dsh-usage-table td {
        padding: 10px 11px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        vertical-align: middle;
      }
      .dsh-usage-table tbody tr:last-child td { border-bottom: none; }
      .dsh-usage-table tbody tr:hover { background: var(--dsw-alias-bg-layer-2); }
      .dsh-usage-table .num { text-align: right; font-variant-numeric: tabular-nums; }
      .dsh-usage-table .time { white-space: nowrap; color: var(--dsw-alias-label-secondary); }
      .dsh-usage-session-cell { max-width: 350px; }
      .dsh-usage-session-title {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        font-weight: 500;
      }
      .dsh-usage-session-name {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dsh-usage-session-sub {
        margin-top: 3px;
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .dsh-usage-badge {
        flex: none;
        padding: 1px 5px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 4px;
        background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-secondary);
        font-size: 10px;
        font-weight: 500;
        line-height: 1.5;
      }
      .dsh-usage-badge--warn {
        border-color: var(--dsw-alias-state-warn-primary);
        color: var(--dsw-alias-state-warn-primary);
      }
      .dsh-usage-model {
        max-width: 180px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 12px;
      }
      .dsh-usage-empty-row {
        padding: 28px 10px !important;
        text-align: center;
        color: var(--dsw-alias-label-secondary);
      }
      .dsh-usage-banner {
        display: flex;
        align-items: flex-start;
        gap: 7px;
        padding: 8px 11px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-left: 3px solid var(--dsw-alias-state-warn-primary);
        border-radius: 8px;
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 1.5;
      }
      .dsh-usage-banner--error { border-left-color: var(--dsw-alias-state-error-primary); }
      .dsh-usage-loading {
        min-height: 52vh;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        text-align: center;
      }
      .dsh-usage-spinner {
        width: 22px;
        height: 22px;
        box-sizing: border-box;
        border: 2px solid var(--dsw-alias-border-l1);
        border-top-color: var(--dsw-alias-brand-primary);
        border-radius: 50%;
        animation: dsh-usage-spin 900ms linear infinite;
      }
      .dsh-usage-loading-title { font-size: 16px; font-weight: 500; }
      .dsh-usage-loading-hint { color: var(--dsw-alias-label-secondary); font-size: 13px; }
      .dsh-usage-error {
        min-height: 46vh;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        text-align: center;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 12px;
        background: var(--dsw-alias-bg-layer-1);
        padding: 24px;
      }
      .dsh-usage-error h2 { margin: 0; font-size: 18px; font-weight: 600; }
      .dsh-usage-error p {
        margin: 0;
        max-width: 520px;
        color: var(--dsw-alias-label-secondary);
        font-size: 13px;
      }
      .dsh-usage-footer {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        line-height: 1.55;
        padding: 1px 2px 0;
      }
      .dsh-usage-footer > span { max-width: 780px; }
      @keyframes dsh-usage-spin { to { transform: rotate(360deg); } }
      @media (max-width: 980px) {
        .dsh-usage-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .dsh-usage-grid { grid-template-columns: minmax(0, 1fr); }
      }
      @media (max-width: 620px) {
        .dsh-usage-page { padding: 18px 14px 26px; }
        .dsh-usage-kpis { grid-template-columns: minmax(0, 1fr); }
        .dsh-usage-title { font-size: 25px; }
        .dsh-usage-header { align-items: flex-start; }
        .dsh-usage-header-actions { width: 100%; justify-content: space-between; }
        .dsh-usage-cpu-top { align-items: flex-start; }
        .dsh-usage-gauge { width: 100px; height: 100px; }
      }
      @media (prefers-reduced-motion: reduce) {
        .dsh-usage-spinner, .dsh-usage-spin { animation: none; }
        .dsh-usage-progress > span { transition: none; }
      }
    `

    /** Format one compact magnitude with at most three significant digits. */
    function formatTokenMagnitude(value) {
      if (!Number.isFinite(value)) return '0'
      const absolute = Math.abs(value)
      const digits = absolute >= 100 ? 0 : absolute >= 10 ? 1 : 2
      const fixed = value.toFixed(digits)
      return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed
    }

    /**
     * Format a token count in engineering units. M stays the primary unit from
     * one million up to one trillion; T takes over at one trillion.
     */
    function formatTokenCompact(value) {
      const amount = Number.isFinite(value) ? value : 0
      const absolute = Math.abs(amount)
      if (absolute >= 1e12) return formatTokenMagnitude(amount / 1e12) + 'T'
      if (absolute >= 1e6) return formatTokenMagnitude(amount / 1e6) + 'M'
      if (absolute >= 1e3) {
        const thousands = formatTokenMagnitude(amount / 1e3)
        return Number(thousands) >= 1000
          ? formatTokenMagnitude(amount / 1e6) + 'M'
          : thousands + 'K'
      }
      return formatFull(amount)
    }

    /** Format the same count with the Chinese 万/亿/万亿 scale. */
    function formatTokenAux(value) {
      const amount = Number.isFinite(value) ? value : 0
      const absolute = Math.abs(amount)
      if (absolute >= 1e12) return formatTokenMagnitude(amount / 1e12) + '万亿'
      if (absolute >= 1e8) return formatTokenMagnitude(amount / 1e8) + '亿'
      if (absolute >= 1e4) return formatTokenMagnitude(amount / 1e4) + '万'
      return ''
    }

    /**
     * Render a token count as an M/T value with the optional Chinese-scale
     * reading beside it.
     */
    function TokenAmount({ value, t, aux }) {
      const auxiliary = aux ? formatTokenAux(value) : ''
      return h('span', { className: 'dsh-usage-token' },
        formatTokenCompact(value),
        h('span', { className: 'dsh-usage-token-unit' }, ' ' + t('unit.token')),
        auxiliary
          ? h('span', { className: 'dsh-usage-token-aux' }, '（' + auxiliary + '）')
          : null)
    }

    /** Format an exact count with grouping. */
    function formatFull(value) {
      if (!Number.isFinite(value)) return '0'
      return new Intl.NumberFormat(NUMBER_LOCALE).format(Math.round(value))
    }

    /** Format an RMB estimate, showing enough digits for small sessions. */
    function formatCost(value) {
      const amount = Number.isFinite(value) ? value : 0
      const absolute = Math.abs(amount)
      const digits = absolute >= 1 ? 2 : absolute >= 0.01 ? 3 : absolute > 0 ? 5 : 2
      return '¥' + new Intl.NumberFormat(NUMBER_LOCALE, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }).format(amount)
    }

    /** Sum wallet balances by currency and format them for display. */
    function summarizeWallets(wallets) {
      const totals = new Map()
      for (const wallet of wallets || []) {
        const amount = Number(wallet?.balance)
        if (!Number.isFinite(amount)) continue
        totals.set(wallet.currency, (totals.get(wallet.currency) || 0) + amount)
      }
      const currencies = [...totals.keys()].sort((left, right) => {
        if (left === 'CNY') return -1
        if (right === 'CNY') return 1
        return String(left).localeCompare(String(right))
      })
      return currencies.map((currency) => {
        const symbol = currency === 'CNY' ? '¥' : '$'
        return symbol + new Intl.NumberFormat(NUMBER_LOCALE, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(totals.get(currency))
      }).join(' + ')
    }

    /** Format a timestamp as a short local date and time. */
    function formatDateTime(timestamp) {
      if (!Number.isFinite(timestamp)) return '—'
      return new Intl.DateTimeFormat(NUMBER_LOCALE, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(timestamp))
    }

    /** Format a timestamp as a short local clock. */
    function formatClock(timestamp) {
      if (!Number.isFinite(timestamp)) return '—'
      return new Intl.DateTimeFormat(NUMBER_LOCALE, {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(timestamp))
    }

    /** Format a YYYY-MM-DD key without shifting it through UTC. */
    function formatDay(day) {
      const parts = String(day).split('-').map(Number)
      const date = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1)
      return new Intl.DateTimeFormat(NUMBER_LOCALE, {
        month: 'short',
        day: 'numeric',
      }).format(date)
    }

    /** Format a duration in compact localized units. */
    function formatUptime(seconds, t) {
      const total = Math.max(0, Math.floor(seconds || 0))
      const days = Math.floor(total / 86400)
      const hours = Math.floor((total % 86400) / 3600)
      const minutes = Math.floor((total % 3600) / 60)
      if (days > 0) return days + t('unit.day') + ' ' + hours + t('unit.hour')
      if (hours > 0) return hours + t('unit.hour') + ' ' + minutes + t('unit.minute')
      if (minutes > 0) return minutes + t('unit.minute')
      return total + t('unit.second')
    }

    /** Format bytes with binary units. */
    function formatBytes(value) {
      let amount = Number.isFinite(value) ? value : 0
      const units = ['B', 'KB', 'MB', 'GB', 'TB']
      let index = 0
      while (amount >= 1024 && index < units.length - 1) {
        amount /= 1024
        index += 1
      }
      return new Intl.NumberFormat(NUMBER_LOCALE, {
        maximumFractionDigits: 1,
      }).format(amount) + ' ' + units[index]
    }

    /** Return a local calendar key for a Date. */
    function dayKeyOf(date) {
      const year = date.getFullYear()
      const month = String(date.getMonth() + 1).padStart(2, '0')
      const day = String(date.getDate()).padStart(2, '0')
      return year + '-' + month + '-' + day
    }

    /** Parse a local calendar key. */
    function dayDateOf(key) {
      const parts = String(key).split('-').map(Number)
      return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1)
    }

    /** An empty timeline day. */
    function zeroDay(day) {
      return {
        day,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        totalTokens: 0,
        cost: 0,
      }
    }

    /** Build the visible days for a timeline range, filling zero days. */
    function timelineRange(timeline, range) {
      const byDay = new Map()
      for (const point of timeline || []) byDay.set(point.day, point)
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      let start
      if (range === 'all') {
        start = timeline && timeline.length > 0
          ? dayDateOf(timeline[0].day)
          : new Date(today)
        const earliest = new Date(today)
        earliest.setDate(earliest.getDate() - 365)
        if (start < earliest) start = earliest
      } else {
        start = new Date(today)
        start.setDate(start.getDate() - (Number(range) - 1))
      }
      const days = []
      const cursor = new Date(start)
      while (cursor <= today) {
        const key = dayKeyOf(cursor)
        days.push(byDay.get(key) || zeroDay(key))
        cursor.setDate(cursor.getDate() + 1)
      }
      return days
    }

    /** Pick a status word for the current CPU utilization. */
    function cpuStatus(utilization, t) {
      if (!Number.isFinite(utilization)) return t('cpu.sampling')
      if (utilization < 15) return t('cpu.statusIdle')
      if (utilization < 55) return t('cpu.statusNormal')
      if (utilization < 85) return t('cpu.statusBusy')
      return t('cpu.statusHigh')
    }

    /** Pick the gauge accent color for a utilization value. */
    function cpuAccent(utilization) {
      if (!Number.isFinite(utilization)) return 'var(--dsw-alias-brand-primary)'
      if (utilization >= 85) return 'var(--dsw-alias-state-error-primary)'
      if (utilization >= 60) return 'var(--dsw-alias-state-warn-primary)'
      return 'var(--dsw-alias-state-success-primary)'
    }

    /** Read the per-browser budget in CNY, defaulting to 150. */
    function readBudget() {
      try {
        const stored = Number(window.localStorage.getItem(BUDGET_KEY))
        if (Number.isFinite(stored) && stored > 0) return Math.min(stored, 1_000_000)
      } catch {
        // Storage can be unavailable in restricted webviews; keep the default.
      }
      return DEFAULT_BUDGET
    }

    /** Persist the per-browser budget. */
    function storeBudget(value) {
      try {
        window.localStorage.setItem(BUDGET_KEY, String(value))
      } catch {
        // Budget editing remains usable in-memory when storage is unavailable.
      }
    }

    function StyleTag() {
      return h('style', null, CSS)
    }

    function RefreshIcon({ spinning }) {
      return h('svg', {
        width: 13,
        height: 13,
        viewBox: '0 0 16 16',
        fill: 'none',
        'aria-hidden': true,
        className: spinning ? 'dsh-usage-spin' : undefined,
      },
      h('path', {
        d: 'M13.2 6.2A5.4 5.4 0 1 0 13.1 10',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
      }),
      h('path', {
        d: 'M13.2 2.6v3.6H9.6',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }))
    }

    function SidebarIcon({ size = 18, active = false }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': true,
        style: {
          display: 'block',
          color: active ? 'var(--dsw-alias-brand-primary)' : 'currentColor',
        },
      },
      h('path', {
        d: 'M4 19.2V4.8M4 19.2h16',
        stroke: 'currentColor',
        strokeWidth: active ? 2 : 1.8,
        strokeLinecap: 'round',
      }),
      h('path', {
        d: 'M7.2 15.2 11 10.3l3.2 2.8 5.3-7',
        stroke: 'currentColor',
        strokeWidth: active ? 2 : 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M16.4 6.1h3.1v3.1',
        stroke: 'currentColor',
        strokeWidth: active ? 2 : 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }))
    }

    function KpiCard({ label, value, accent, sub, foot, children, title }) {
      return h('section', {
        className: 'dsh-usage-card dsh-usage-kpi dsh-usage-kpi--' + (accent || 'tokens'),
        title,
      },
      h('div', { className: 'dsh-usage-kpi-label' }, label),
      h('div', { className: 'dsh-usage-kpi-value' }, value),
      sub ? h('div', { className: 'dsh-usage-kpi-sub' }, sub) : null,
      children,
      foot ? h('div', { className: 'dsh-usage-kpi-foot' }, foot) : null)
    }

    function Metric({ label, value, title }) {
      return h('div', { className: 'dsh-usage-metric', title },
        h('span', { className: 'dsh-usage-metric-label' }, label),
        h('span', { className: 'dsh-usage-metric-value' }, value))
    }

    function TimelineChart({ days, t }) {
      if (days.length === 0) {
        return h('div', { className: 'dsh-usage-chart-empty' }, t('timeline.empty'))
      }
      const width = 780
      const height = 232
      const padding = { left: 46, right: 14, top: 12, bottom: 28 }
      const plotWidth = width - padding.left - padding.right
      const plotHeight = height - padding.top - padding.bottom
      const max = Math.max(1, ...days.map((day) => day.totalTokens))
      const slot = plotWidth / Math.max(1, days.length)
      const barWidth = Math.max(2, Math.min(34, slot * 0.62))
      const yFor = (value) => padding.top + plotHeight - (value / max) * plotHeight
      const gridValues = [0, 0.25, 0.5, 0.75, 1]
      const labelIndexes = new Set()
      const labelTargets = Math.min(5, days.length)
      for (let index = 0; index < labelTargets; index += 1) {
        labelIndexes.add(labelTargets === 1
          ? 0
          : Math.round(index * (days.length - 1) / (labelTargets - 1)))
      }
      const bars = days.map((day, index) => {
        const x = padding.left + index * slot + (slot - barWidth) / 2
        const inputValue = day.inputTokens + day.cacheWriteTokens
        const inputHeight = inputValue / max * plotHeight
        const cacheHeight = day.cacheReadTokens / max * plotHeight
        const outputHeight = day.outputTokens / max * plotHeight
        let bottom = padding.top + plotHeight
        const rectangles = []
        const pushRect = (key, value, heightValue) => {
          if (heightValue <= 0) return
          bottom -= heightValue
          rectangles.push(h('rect', {
            key,
            x,
            y: bottom,
            width: barWidth,
            height: Math.max(0.6, heightValue),
            rx: 1.5,
            fill: value,
            className: 'dsh-usage-chart-bar',
          }))
        }
        pushRect('input', 'var(--dsw-alias-brand-primary)', inputHeight)
        pushRect('cache', 'var(--dsw-alias-state-idle-primary)', cacheHeight)
        pushRect('output', 'var(--dsw-alias-state-success-primary)', outputHeight)
        const tooltip = formatDay(day.day) + ' · ' + formatFull(day.totalTokens) + ' tokens · '
          + formatCost(day.cost) + '\n'
          + t('legend.input') + ': ' + formatFull(inputValue) + '\n'
          + t('legend.cache') + ': ' + formatFull(day.cacheReadTokens) + '\n'
          + t('legend.output') + ': ' + formatFull(day.outputTokens)
        return h('g', { key: day.day, className: 'dsh-usage-chart-group' },
          h('title', null, tooltip),
          rectangles)
      })
      const xLabels = [...labelIndexes].map((index) => {
        const day = days[index]
        const x = padding.left + index * slot + slot / 2
        return h('text', {
          key: 'x-' + day.day,
          x,
          y: height - 8,
          textAnchor: index === 0 ? 'start' : index === days.length - 1 ? 'end' : 'middle',
          className: 'dsh-usage-chart-label',
        }, formatDay(day.day))
      })
      const yLabels = gridValues.map((ratio) => {
        const value = max * ratio
        const y = yFor(value)
        return h('g', { key: 'y-' + ratio },
          h('line', {
            x1: padding.left,
            x2: width - padding.right,
            y1: y,
            y2: y,
            className: 'dsh-usage-chart-grid',
          }),
          h('text', {
            x: padding.left - 7,
            y: y + 3,
            textAnchor: 'end',
            className: 'dsh-usage-chart-label',
          }, formatTokenCompact(value)))
      })
      return h('div', { className: 'dsh-usage-chart-wrap' },
        h('svg', {
          className: 'dsh-usage-chart',
          viewBox: '0 0 ' + width + ' ' + height,
          role: 'img',
          'aria-label': t('timeline.title') + ' — ' + t('timeline.subtitle'),
        },
        yLabels,
        xLabels,
        bars),
        h('div', { className: 'dsh-usage-legend' },
          h('span', { className: 'dsh-usage-legend-item' },
            h('span', { className: 'dsh-usage-dot' }),
            t('legend.input')),
          h('span', { className: 'dsh-usage-legend-item' },
            h('span', { className: 'dsh-usage-dot dsh-usage-dot--cache' }),
            t('legend.cache')),
          h('span', { className: 'dsh-usage-legend-item' },
            h('span', { className: 'dsh-usage-dot dsh-usage-dot--output' }),
            t('legend.output'))))
    }

    function CpuGauge({ utilization, t }) {
      const value = Number.isFinite(utilization) ? Math.max(0, Math.min(100, utilization)) : null
      const radius = 48
      const circumference = 2 * Math.PI * radius
      const offset = value === null ? circumference : circumference * (1 - value / 100)
      return h('svg', {
        className: 'dsh-usage-gauge',
        viewBox: '0 0 118 118',
        role: 'img',
        'aria-label': t('cpu.utilization') + ': ' + (value === null ? t('cpu.sampling') : value.toFixed(1) + '%'),
      },
      h('circle', {
        cx: 59,
        cy: 59,
        r: radius,
        fill: 'none',
        strokeWidth: 9,
        className: 'dsh-usage-gauge-track',
      }),
      value === null ? null : h('circle', {
        cx: 59,
        cy: 59,
        r: radius,
        fill: 'none',
        stroke: cpuAccent(value),
        strokeWidth: 9,
        strokeLinecap: 'round',
        strokeDasharray: circumference + ' ' + circumference,
        strokeDashoffset: offset,
        transform: 'rotate(-90 59 59)',
      }),
      h('text', {
        x: 59,
        y: 61,
        textAnchor: 'middle',
        className: 'dsh-usage-gauge-value',
      }, value === null ? '—' : Math.round(value) + '%'),
      h('text', {
        x: 59,
        y: 78,
        textAnchor: 'middle',
        className: 'dsh-usage-gauge-caption',
      }, value === null ? t('cpu.sampling') : t('cpu.utilization')))
    }

    function CpuSparkline({ history, t }) {
      const points = (history || []).slice(-120)
      if (points.length < 2) {
        return h('div', { className: 'dsh-usage-sparkline-empty' }, t('cpu.sampling'))
      }
      const width = 280
      const height = 48
      const step = width / Math.max(1, points.length - 1)
      const coordinates = points.map((point, index) => {
        const x = index * step
        const y = height - Math.max(0, Math.min(100, point.u)) / 100 * (height - 4) - 2
        return [x, y]
      })
      const line = coordinates.map(([x, y], index) => (index === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1)).join(' ')
      const area = 'M0 ' + height + ' L' + coordinates.map(([x, y]) => x.toFixed(1) + ' ' + y.toFixed(1)).join(' L')
        + ' L' + width + ' ' + height + ' Z'
      return h('svg', {
        className: 'dsh-usage-sparkline',
        viewBox: '0 0 ' + width + ' ' + height,
        preserveAspectRatio: 'none',
        role: 'img',
        'aria-label': t('cpu.utilization') + ' — ' + t('cpu.subtitle'),
      },
      h('path', {
        d: area,
        fill: 'var(--dsw-alias-brand-primary)',
        fillOpacity: 0.1,
        stroke: 'none',
      }),
      h('path', {
        d: line,
        fill: 'none',
        stroke: 'var(--dsw-alias-brand-primary)',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        vectorEffect: 'non-scaling-stroke',
      }))
    }

    function CpuCard({ cpu, t }) {
      const utilization = cpu && Number.isFinite(cpu.utilization) ? cpu.utilization : null
      const memory = cpu?.memory
      const usedPct = memory && Number.isFinite(memory.usedPct) ? memory.usedPct : null
      const usedBytes = memory ? Math.max(0, memory.total - memory.free) : 0
      const load = cpu && Array.isArray(cpu.load) ? cpu.load : []
      return h('section', { className: 'dsh-usage-card dsh-usage-panel' },
        h('div', { className: 'dsh-usage-panel-head' },
          h('div', null,
            h('h2', { className: 'dsh-usage-panel-title' }, t('cpu.title')),
            h('p', { className: 'dsh-usage-panel-sub' }, t('cpu.subtitle'))),
          h('span', { className: 'dsh-usage-status' }, cpuStatus(utilization, t))),
        h('div', { className: 'dsh-usage-cpu-top' },
          h(CpuGauge, { utilization, t }),
          h('div', { className: 'dsh-usage-cpu-metrics' },
            h(Metric, {
              label: t('cpu.load'),
              value: load.length > 0 ? load.map((value) => Number(value).toFixed(2)).join(' / ') : '—',
            }),
            h(Metric, {
              label: t('cpu.process'),
              value: cpu && Number.isFinite(cpu.processCpu) ? cpu.processCpu.toFixed(1) + '%' : '—',
            }),
            h(Metric, {
              label: t('cpu.memory'),
              value: usedPct === null ? '—' : usedPct.toFixed(0) + '%',
            }),
            h(Metric, {
              label: t('cpu.cores'),
              value: cpu && cpu.cores ? String(cpu.cores) : '—',
            }))),
        h(CpuSparkline, { history: cpu?.history || [], t }),
        h('div', { className: 'dsh-usage-divider' }),
        h('div', { className: 'dsh-usage-memory-row' },
          h('div', { className: 'dsh-usage-memory-line' },
            h('span', null, t('cpu.memory')),
            h('strong', null, formatBytes(usedBytes) + ' / ' + formatBytes(memory?.total || 0))),
          h('div', { className: 'dsh-usage-memory-bar' },
            h('span', { style: { width: Math.max(0, Math.min(100, usedPct || 0)) + '%' } }))),
        h('div', { className: 'dsh-usage-detail-grid' },
          h(Metric, { label: t('cpu.rss'), value: memory ? formatBytes(memory.rss) : '—' }),
          h(Metric, { label: t('cpu.uptime'), value: cpu ? formatUptime(cpu.systemUptime, t) : '—' }),
          h(Metric, { label: t('cpu.host'), value: cpu?.hostname || '—' })),
        h('div', { className: 'dsh-usage-cpu-foot' },
          h('span', { className: 'dsh-usage-cpu-model', title: cpu?.model || '' }, cpu?.model || '—'),
          cpu && cpu.sampledAt ? h('span', { className: 'dsh-usage-cpu-time' }, t('cpu.updated') + ' ' + formatClock(cpu.sampledAt)) : null))
    }

    function sessionModelTitle(session) {
      return (session.models || [])
        .map((model) => (model.provider || '') + '/' + (model.model || '') + ' · ' + formatFull(model.tokens))
        .join('\n')
    }

    function PageInner({ t, localeId }) {
      const showAux = String(localeId).toLowerCase().startsWith('zh')
      const [stats, setStats] = useState(null)
      const [cpu, setCpu] = useState(null)
      const [loading, setLoading] = useState(true)
      const [refreshing, setRefreshing] = useState(false)
      const [error, setError] = useState(null)
      const [range, setRange] = useState('30')
      const [sort, setSort] = useState('updated')
      const [budget, setBudget] = useState(readBudget)
      const [budgetDraft, setBudgetDraft] = useState(() => String(readBudget()))
      const fullAbort = useRef(null)
      const fullRequest = useRef(0)
      const lastLoadedAt = useRef(Date.now())
      const cpuAbort = useRef(null)
      const cancelBudget = useRef(false)

      const loadFull = useCallback(async (refresh) => {
        // Background loads never interrupt an in-flight request; a manual
        // refresh is allowed to supersede one so the button always acts.
        if (!refresh && fullAbort.current !== null) return
        const requestId = fullRequest.current + 1
        fullRequest.current = requestId
        fullAbort.current?.abort()
        const controller = new AbortController()
        fullAbort.current = controller
        if (refresh) setRefreshing(true)
        let timedOut = false
        const timer = window.setTimeout(() => {
          timedOut = true
          controller.abort()
        }, 45_000)
        try {
          const response = await window.fetch(ENDPOINT + (refresh ? '?refresh=1' : ''), {
            cache: 'no-store',
            signal: controller.signal,
          })
          const payload = await response.json()
          if (!response.ok) throw new Error(payload?.error || ('HTTP ' + response.status))
          if (fullRequest.current !== requestId) return
          setStats(payload.stats)
          setCpu(payload.cpu || null)
          setError(null)
          lastLoadedAt.current = Date.now()
        } catch (reason) {
          if (fullRequest.current !== requestId) return
          if (timedOut) {
            setError(t('error.timeout'))
          } else if (reason?.name !== 'AbortError') {
            setError(reason instanceof Error ? reason.message : String(reason))
          }
        } finally {
          window.clearTimeout(timer)
          if (fullRequest.current === requestId) {
            fullAbort.current = null
            setLoading(false)
            setRefreshing(false)
          }
        }
      }, [t])

      const loadCpu = useCallback(async () => {
        cpuAbort.current?.abort()
        const controller = new AbortController()
        cpuAbort.current = controller
        try {
          const response = await window.fetch(ENDPOINT + '?scope=cpu', {
            cache: 'no-store',
            signal: controller.signal,
          })
          if (!response.ok) return
          const payload = await response.json()
          if (payload?.cpu) setCpu(payload.cpu)
        } catch {
          // A transient sampling failure must not blank the dashboard.
        } finally {
          if (cpuAbort.current === controller) cpuAbort.current = null
        }
      }, [])

      useEffect(() => {
        let stopped = false
        loadFull(false)
        const statsTimer = window.setInterval(() => {
          if (!stopped) loadFull(false)
        }, 30_000)
        const cpuTimer = window.setInterval(() => {
          if (!stopped) loadCpu()
        }, 5_000)
        return () => {
          stopped = true
          window.clearInterval(statsTimer)
          window.clearInterval(cpuTimer)
          fullRequest.current += 1
          fullAbort.current?.abort()
          fullAbort.current = null
          cpuAbort.current?.abort()
          cpuAbort.current = null
        }
      }, [loadFull, loadCpu])

      useEffect(() => {
        const refreshWhenActive = () => {
          if (document.visibilityState === 'hidden') return
          if (Date.now() - lastLoadedAt.current < 15_000) return
          loadFull(false)
        }
        window.addEventListener('focus', refreshWhenActive)
        document.addEventListener('visibilitychange', refreshWhenActive)
        return () => {
          window.removeEventListener('focus', refreshWhenActive)
          document.removeEventListener('visibilitychange', refreshWhenActive)
        }
      }, [loadFull])

      const timeline = useMemo(
        () => timelineRange(stats?.timeline || [], range),
        [stats, range],
      )

      const sessions = useMemo(() => {
        const list = [...(stats?.sessions || [])]
        if (sort === 'tokens') list.sort((left, right) => right.totalTokens - left.totalTokens)
        else if (sort === 'cost') list.sort((left, right) => right.cost - left.cost)
        else list.sort((left, right) => right.updatedAt - left.updatedAt)
        return list
      }, [stats, sort])

      const monthCost = stats?.summary?.monthCost || 0
      const budgetPct = budget > 0 ? monthCost / budget * 100 : 0
      const clampedPct = Math.max(0, Math.min(100, budgetPct))
      const overBudget = monthCost > budget
      const budgetDisplay = budgetPct > 999
        ? '>999%'
        : budgetPct > 0 && budgetPct < 10
          ? budgetPct.toFixed(1) + '%'
          : Math.round(budgetPct) + '%'
      const liveCount = stats?.summary?.liveSessionCount || 0
      const unknownPricing = stats?.pricing?.unknownPricingModels || []

      const commitBudget = () => {
        if (cancelBudget.current) {
          cancelBudget.current = false
          setBudgetDraft(String(budget))
          return
        }
        const next = Number(budgetDraft)
        if (Number.isFinite(next) && next > 0) {
          const normalized = Math.min(next, 1_000_000)
          setBudget(normalized)
          setBudgetDraft(String(normalized))
          storeBudget(normalized)
        } else {
          setBudgetDraft(String(budget))
        }
      }

      const changeBudgetDraft = (event) => setBudgetDraft(event.target.value)
      const onBudgetKeyDown = (event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') {
          cancelBudget.current = true
          setBudgetDraft(String(budget))
          event.currentTarget.blur()
        }
      }

      const account = stats?.account
      let accountNode = null
      if (account?.status === 'ready') {
        const balanceText = summarizeWallets(account.wallets) || '—'
        const bonusTotal = (account.bonusWallets || [])
          .reduce((total, wallet) => total + (Number(wallet?.balance) || 0), 0)
        const bonusText = bonusTotal > 0 ? summarizeWallets(account.bonusWallets) : ''
        accountNode = h('div', {
          className: 'dsh-usage-balance',
          title: account.fetchedAt ? t('account.balance') + ' · ' + formatClock(account.fetchedAt) : t('account.balance'),
        },
        h('span', { className: 'dsh-usage-balance-label' }, t('account.balance')),
        h('span', { className: 'dsh-usage-balance-value' }, balanceText),
        bonusText ? h('span', { className: 'dsh-usage-balance-note' },
          t('account.bonus') + ' ' + bonusText) : null)
      } else if (account?.status === 'failed') {
        accountNode = h('div', { className: 'dsh-usage-balance is-muted', title: account.message || '' },
          h('span', { className: 'dsh-usage-balance-label' }, t('account.balance')),
          h('span', { className: 'dsh-usage-balance-value' }, t('account.unavailable')))
      }

      const header = h('header', { className: 'dsh-usage-header' },
        h('div', { className: 'dsh-usage-header-main' },
          h('div', { className: 'dsh-usage-eyebrow' },
            liveCount > 0 ? h('span', { className: 'dsh-usage-live-dot' }) : null,
            h('span', null, t('header.source')),
            liveCount > 0 ? h('span', { className: 'dsh-usage-live-pill' }, liveCount + ' ' + t('header.live')) : null),
          h('h1', { className: 'dsh-usage-title' }, t('page.title')),
          h('p', { className: 'dsh-usage-subtitle' }, t('page.subtitle'))),
        h('div', { className: 'dsh-usage-header-actions' },
          accountNode,
          stats?.generatedAt
            ? h('span', { className: 'dsh-usage-updated' }, t('header.updated') + ' ' + formatClock(stats.generatedAt))
            : null,
          h('button', {
            type: 'button',
            className: 'dsh-usage-button',
            onClick: () => loadFull(true),
            disabled: refreshing || loading,
            title: t('action.refresh'),
          }, h(RefreshIcon, { spinning: refreshing }), t('action.refresh'))))

      if (loading && !stats) {
        return h('div', { className: 'dsh-usage-page' },
          h(StyleTag),
          h('div', { className: 'dsh-usage-shell' },
            header,
            h('div', { className: 'dsh-usage-loading' },
              h('div', { className: 'dsh-usage-spinner' }),
              h('div', { className: 'dsh-usage-loading-title' }, t('loading.title')),
              h('div', { className: 'dsh-usage-loading-hint' }, t('loading.hint')))))
      }

      if (!stats) {
        return h('div', { className: 'dsh-usage-page' },
          h(StyleTag),
          h('div', { className: 'dsh-usage-shell' },
            header,
            h('div', { className: 'dsh-usage-error' },
              h('h2', null, t('error.title')),
              h('p', null, error || t('error.hint')),
              h('button', {
                type: 'button',
                className: 'dsh-usage-button',
                onClick: () => loadFull(true),
              }, t('action.retry')))))
      }

      const summary = stats.summary
      const kpis = h('section', { className: 'dsh-usage-kpis' },
        h(KpiCard, {
          label: t('kpi.totalTokens'),
          value: h(TokenAmount, { value: summary.totalTokens, t, aux: showAux }),
          accent: 'tokens',
          title: formatFull(summary.totalTokens) + ' tokens',
          sub: t('kpi.input') + ' ' + formatTokenCompact(summary.inputTokens)
            + ' · ' + t('kpi.cache') + ' ' + formatTokenCompact(summary.cacheReadTokens)
            + ' · ' + t('kpi.output') + ' ' + formatTokenCompact(summary.outputTokens),
        }),
        h(KpiCard, {
          label: t('kpi.sessions'),
          value: formatFull(summary.sessionCount),
          accent: 'sessions',
          sub: summary.rootSessionCount + ' ' + t('kpi.root')
            + ' · ' + summary.subagentSessionCount + ' ' + t('kpi.subagent'),
          foot: summary.liveSessionCount > 0 ? summary.liveSessionCount + ' ' + t('kpi.live') : null,
        }),
        h(KpiCard, {
          label: t('kpi.estCost'),
          value: formatCost(summary.cost),
          accent: 'cost',
          title: t('pricing.note'),
          sub: t('kpi.month') + ' ' + formatCost(summary.monthCost)
            + ' · ' + t('kpi.today') + ' ' + formatCost(summary.todayCost),
          foot: 'CNY · ' + t('pricing.title'),
        }),
        h(KpiCard, {
          label: t('kpi.budgetUsage'),
          value: budgetDisplay,
          accent: 'budget',
          title: t('pricing.note'),
          sub: t('kpi.used') + ' ' + formatCost(monthCost) + ' / ' + formatCost(budget),
          foot: t('kpi.budgetLocal'),
        },
        h('div', { className: 'dsh-usage-progress' + (overBudget ? ' is-over' : '') },
          h('span', { style: { width: clampedPct + '%' } })),
        h('div', { className: 'dsh-usage-budget-row' },
          h('span', { className: 'dsh-usage-kpi-sub' },
            overBudget
              ? t('kpi.over') + ' ' + formatCost(monthCost - budget)
              : t('kpi.remaining') + ' ' + formatCost(budget - monthCost)),
          h('label', { className: 'dsh-usage-budget-edit', title: t('kpi.budgetLocal') },
            h('span', null, t('kpi.budget')),
            h('span', { className: 'dsh-usage-budget-currency' }, '¥'),
            h('input', {
              type: 'number',
              min: '1',
              step: '1',
              inputMode: 'decimal',
              value: budgetDraft,
              'aria-label': t('kpi.budgetAria'),
              onChange: changeBudgetDraft,
              onBlur: commitBudget,
              onKeyDown: onBudgetKeyDown,
            }),
            h('span', { className: 'dsh-usage-budget-currency' }, 'CNY')))))

      const timelinePanel = h('section', { className: 'dsh-usage-card dsh-usage-panel' },
        h('div', { className: 'dsh-usage-panel-head' },
          h('div', null,
            h('h2', { className: 'dsh-usage-panel-title' }, t('timeline.title')),
            h('p', { className: 'dsh-usage-panel-sub' }, t('timeline.subtitle'))),
          h('div', { className: 'dsh-usage-ranges', role: 'group', 'aria-label': t('timeline.title') },
            ['7', '30', '90', 'all'].map((value) => h('button', {
              key: value,
              type: 'button',
              className: 'dsh-usage-button dsh-usage-range',
              'aria-pressed': range === value,
              onClick: () => setRange(value),
            }, t('range.' + value))))),
        h(TimelineChart, { days: timeline, t }))

      const sortButtons = h('div', { className: 'dsh-usage-sessions-tools' },
        h('span', { className: 'dsh-usage-count' },
          t('sessions.count') + ' ' + summary.sessionCount + ' ' + t('sessions.unit')),
        ['updated', 'tokens', 'cost'].map((value) => h('button', {
          key: value,
          type: 'button',
          className: 'dsh-usage-button dsh-usage-range',
          'aria-pressed': sort === value,
          onClick: () => setSort(value),
        }, t(value === 'updated' ? 'sessions.sortUpdated' : value === 'tokens' ? 'sessions.sortTokens' : 'sessions.sortCost'))))

      const tableRows = sessions.map((session) => {
        const unavailable = session.unreadable === true
        const title = session.title
          || (t('session.untitled') + ' · ' + session.id.slice(-6))
        const breakdown = unavailable
          ? t('session.unreadable')
          : t('session.breakdown') + ' ' + formatTokenCompact(session.inputTokens)
            + ' · ' + t('session.cache') + ' ' + formatTokenCompact(session.cacheReadTokens)
            + ' · ' + t('session.output') + ' ' + formatTokenCompact(session.outputTokens)
        return h('tr', {
          key: session.id,
          className: unavailable ? 'is-unreadable' : undefined,
          title: unavailable ? session.warning : undefined,
        },
        h('td', { className: 'dsh-usage-session-cell' },
          h('div', { className: 'dsh-usage-session-title' },
            h('span', { className: 'dsh-usage-session-name', title }, title),
            unavailable ? h('span', { className: 'dsh-usage-badge dsh-usage-badge--warn' },
              t('session.unreadableBadge')) : null,
            session.isSubagent ? h('span', { className: 'dsh-usage-badge' }, t('session.subagent')) : null),
          h('div', { className: 'dsh-usage-session-sub' }, breakdown)),
        h('td', null,
          h('div', {
            className: 'dsh-usage-model',
            title: unavailable ? t('session.unreadable') : sessionModelTitle(session),
          }, unavailable
            ? '—'
            : (session.topModel || '—') + ((session.models?.length || 0) > 1 ? ' +' + (session.models.length - 1) : ''))),
        h('td', {
          className: 'num',
          title: unavailable ? session.warning : formatFull(session.totalTokens) + ' tokens',
        }, unavailable ? '—' : h(TokenAmount, { value: session.totalTokens, t, aux: showAux })),
        h('td', { className: 'num', title: unavailable ? session.warning : t('pricing.note') },
          unavailable ? '—' : formatCost(session.cost)),
        h('td', { className: 'time' }, formatDateTime(session.updatedAt)))
      })

      const sessionsPanel = h('section', { className: 'dsh-usage-card dsh-usage-panel dsh-usage-sessions' },
        h('div', { className: 'dsh-usage-panel-head' },
          h('div', null,
            h('h2', { className: 'dsh-usage-panel-title' }, t('sessions.title')),
            h('p', { className: 'dsh-usage-panel-sub' }, t('sessions.subtitle'))),
          sortButtons),
        h('div', { className: 'dsh-usage-table-scroll' },
          h('table', { className: 'dsh-usage-table' },
            h('thead', null,
              h('tr', null,
                h('th', { scope: 'col' }, t('table.session')),
                h('th', { scope: 'col' }, t('table.model')),
                h('th', { scope: 'col', className: 'num' }, t('table.tokens')),
                h('th', { scope: 'col', className: 'num' }, t('table.cost')),
                h('th', { scope: 'col' }, t('table.time')))),
            h('tbody', null,
              tableRows.length > 0
                ? tableRows
                : h('tr', null, h('td', { colSpan: 5, className: 'dsh-usage-empty-row' }, t('session.empty')))))))

      const banners = []
      if (error) {
        banners.push(h('div', { key: 'refresh-error', className: 'dsh-usage-banner dsh-usage-banner--error' },
          t('error.banner') + ' ' + error))
      }
      if (stats.error) {
        banners.push(h('div', { key: 'host-error', className: 'dsh-usage-banner dsh-usage-banner--error' },
          t('error.title') + ': ' + stats.error))
      }
      if (unknownPricing.length > 0) {
        banners.push(h('div', { key: 'pricing-warning', className: 'dsh-usage-banner' },
          t('pricing.unknown') + ' ' + unknownPricing.join(', ')))
      }

      return h('div', { className: 'dsh-usage-page' },
        h(StyleTag),
        h('div', { className: 'dsh-usage-shell' },
          header,
          banners,
          kpis,
          h('div', { className: 'dsh-usage-grid' }, timelinePanel, h(CpuCard, { cpu, t })),
          sessionsPanel,
          h('footer', { className: 'dsh-usage-footer' },
            h('span', null, t('pricing.note')),
            h('span', null, t('footer.local')))))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const locale = ctx.locale
        ctx.effect(() => locale.register('usage-stats', 'zh', DICT.zh), 'usage-stats: zh dictionary')
        ctx.effect(() => locale.register('usage-stats', 'en', DICT.en), 'usage-stats: en dictionary')
        const t = locale.bind('usage-stats')

        function useTranslation() {
          const [localeId, setLocaleId] = useState(() => locale.getLocale().active)
          useEffect(() => locale.subscribe(() => setLocaleId(locale.getLocale().active)), [])
          return { t, localeId }
        }

        function Dashboard() {
          const { t, localeId } = useTranslation()
          return h(PageInner, { t, localeId })
        }

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'usage-stats',
          order: 20,
          label: () => t('nav.label'),
        }, SidebarIcon))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'usage-stats',
        }, Dashboard))
      },
    }
  },
})
