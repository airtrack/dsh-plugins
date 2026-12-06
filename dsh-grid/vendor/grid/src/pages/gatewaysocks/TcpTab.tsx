import { useDeferredValue, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/Icon';
import { EmptyState, ErrorState, Spinner } from '../../components/primitives';
import { qk, useGatewaysocksTcp } from '../../lib/queries';
import {
  congestionStateLabel,
  formatRtt,
  gatewaysocksErrorText,
  tcpStateLabel,
} from '../../lib/gatewaysocks';
import { errorMessage, formatBytes } from '../../lib/format';

interface Props {
  instanceId: string;
}

function byteTotal(entries: Array<{ tx_bytes: number; rx_bytes: number }>, key: 'tx_bytes' | 'rx_bytes') {
  return entries.reduce((total, entry) => total + entry[key], 0);
}

export function TcpTab({ instanceId }: Props) {
  const queryClient = useQueryClient();
  const tcpQuery = useGatewaysocksTcp(instanceId);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);

  const entries = tcpQuery.data ?? [];

  const filtered = useMemo(() => {
    const keyword = deferredSearch.trim().toLowerCase();
    return entries
      .filter((entry) => {
        if (!keyword) return true;
        return [
          entry.source,
          entry.destination,
          entry.state,
          tcpStateLabel(entry.state),
          entry.congestion_state,
          congestionStateLabel(entry.congestion_state),
        ]
          .join(' ')
          .toLowerCase()
          .includes(keyword);
      })
      .slice()
      .sort((a, b) => b.tx_bytes + b.rx_bytes - (a.tx_bytes + a.rx_bytes));
  }, [entries, deferredSearch]);

  if (tcpQuery.isLoading) {
    return (
      <div className="card">
        <Spinner label="读取 TCP 连接" />
      </div>
    );
  }

  if (tcpQuery.isError) {
    return (
      <ErrorState
        title="无法读取 TCP 连接"
        message={gatewaysocksErrorText(errorMessage(tcpQuery.error))}
        onRetry={() => queryClient.invalidateQueries({ queryKey: qk.gatewaysocksTcp(instanceId) })}
      />
    );
  }

  if (entries.length === 0) {
    return (
      <EmptyState
        icon="network"
        title="当前没有 TCP 连接"
        description="gatewaysocks 会为经过网关的每条 TCP 连接保留状态；有设备通过网关访问外部地址后会出现在这里。"
      />
    );
  }

  const totalTx = byteTotal(entries, 'tx_bytes');
  const totalRx = byteTotal(entries, 'rx_bytes');

  return (
    <>
      <div className="toolbar">
        <label className="input search-wide">
          <Icon name="search" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索来源、目标或状态…"
            aria-label="搜索 TCP 连接"
          />
        </label>
        <div className="spacer" />
        <span className="result-count">
          {filtered.length}/{entries.length} 条 · 按流量降序
        </span>
      </div>

      <div className="card rule-card">
        <div className="table-scroll">
          <table className="rule-table responsive-table gateway-table">
            <thead>
              <tr>
                <th>来源</th>
                <th>目标</th>
                <th>状态</th>
                <th>拥塞</th>
                <th>队列</th>
                <th>窗口</th>
                <th>RTT</th>
                <th>流量</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    <div className="empty-inline">没有匹配的连接</div>
                  </td>
                </tr>
              ) : (
                filtered.map((entry) => (
                <tr key={`${entry.source}-${entry.destination}`}>
                  <td data-label="来源">
                    <div className="gateway-addr">{entry.source}</div>
                    <div className="gateway-sub">{entry.proto}</div>
                  </td>
                  <td data-label="目标">
                    <div className="gateway-addr">{entry.destination}</div>
                  </td>
                  <td data-label="状态">
                    <div className="gateway-state">{tcpStateLabel(entry.state)}</div>
                    <div className="gateway-sub" title={entry.state}>
                      {entry.state}
                    </div>
                  </td>
                  <td data-label="拥塞">
                    <div className="gateway-state" title={entry.congestion_state}>
                      {congestionStateLabel(entry.congestion_state)}
                      {entry.congestion_limited ? (
                        <span className="badge block">受限</span>
                      ) : null}
                    </div>
                    <div className="gateway-sub">
                      cwnd {entry.congestion_window.toLocaleString('en-US')} ·{' '}
                      {entry.congestion_times} 次
                    </div>
                  </td>
                  <td data-label="队列">
                    <div className="gateway-state">
                      收 {entry.recv_queue.toLocaleString('en-US')} / 发{' '}
                      {entry.send_queue.toLocaleString('en-US')}
                    </div>
                    <div className="gateway-sub">字节</div>
                  </td>
                  <td data-label="窗口">
                    <div className="gateway-state">
                      远端 {entry.remote_window.toLocaleString('en-US')}
                    </div>
                    <div className="gateway-sub">字节</div>
                  </td>
                  <td data-label="RTT">
                    <div className="gateway-state">srtt {formatRtt(entry.srtt_us)}</div>
                    <div className="gateway-sub">min {formatRtt(entry.min_rtt_us)}</div>
                  </td>
                  <td data-label="流量">
                    <div className="gateway-state">发送 {formatBytes(entry.tx_bytes)}</div>
                    <div className="gateway-sub">接收 {formatBytes(entry.rx_bytes)}</div>
                  </td>
                </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="table-foot">
          <span>
            共 {entries.length} 条 · 显示 {filtered.length} 条
          </span>
          <span>
            发送 {formatBytes(totalTx)} · 接收 {formatBytes(totalRx)} · 每 10 秒刷新
          </span>
        </div>
      </div>
    </>
  );
}
