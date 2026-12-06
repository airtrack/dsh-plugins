import { useDeferredValue, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/Icon';
import { EmptyState, ErrorState, Spinner } from '../../components/primitives';
import { qk, useGatewaysocksUdp } from '../../lib/queries';
import { errorMessage, formatBytes } from '../../lib/format';
import { gatewaysocksErrorText } from '../../lib/gatewaysocks';

interface Props {
  instanceId: string;
}

function byteTotal(entries: Array<{ tx_bytes: number; rx_bytes: number }>, key: 'tx_bytes' | 'rx_bytes') {
  return entries.reduce((total, entry) => total + entry[key], 0);
}

export function UdpTab({ instanceId }: Props) {
  const queryClient = useQueryClient();
  const udpQuery = useGatewaysocksUdp(instanceId);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);

  const entries = udpQuery.data ?? [];

  const filtered = useMemo(() => {
    const keyword = deferredSearch.trim().toLowerCase();
    return entries
      .filter((entry) => (keyword ? entry.source.toLowerCase().includes(keyword) : true))
      .slice()
      .sort((a, b) => b.tx_bytes + b.rx_bytes - (a.tx_bytes + a.rx_bytes));
  }, [entries, deferredSearch]);

  if (udpQuery.isLoading) {
    return (
      <div className="card">
        <Spinner label="读取 UDP 套接字" />
      </div>
    );
  }

  if (udpQuery.isError) {
    return (
      <ErrorState
        title="无法读取 UDP 套接字"
        message={gatewaysocksErrorText(errorMessage(udpQuery.error))}
        onRetry={() => queryClient.invalidateQueries({ queryKey: qk.gatewaysocksUdp(instanceId) })}
      />
    );
  }

  if (entries.length === 0) {
    return (
      <EmptyState
        icon="route"
        title="当前没有 UDP 套接字"
        description="gatewaysocks 会为经过网关的 UDP 流建立映射；有设备发送 UDP 或 DNS 查询后会出现在这里。"
      />
    );
  }

  return (
    <>
      <div className="toolbar">
        <label className="input search-wide">
          <Icon name="search" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索来源地址…"
            aria-label="搜索 UDP 套接字"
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
                <th>发送包</th>
                <th>接收包</th>
                <th>发送字节</th>
                <th>接收字节</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <div className="empty-inline">没有匹配的 UDP 套接字</div>
                  </td>
                </tr>
              ) : (
                filtered.map((entry) => (
                <tr key={entry.source}>
                  <td data-label="来源">
                    <div className="gateway-addr">{entry.source}</div>
                  </td>
                  <td data-label="发送包">
                    <span className="gateway-number">
                      {entry.tx_packets.toLocaleString('en-US')}
                    </span>
                  </td>
                  <td data-label="接收包">
                    <span className="gateway-number">
                      {entry.rx_packets.toLocaleString('en-US')}
                    </span>
                  </td>
                  <td data-label="发送字节">
                    <span className="gateway-number">{formatBytes(entry.tx_bytes)}</span>
                  </td>
                  <td data-label="接收字节">
                    <span className="gateway-number">{formatBytes(entry.rx_bytes)}</span>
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
            发送 {formatBytes(byteTotal(entries, 'tx_bytes'))} · 接收{' '}
            {formatBytes(byteTotal(entries, 'rx_bytes'))} · 每 10 秒刷新
          </span>
        </div>
      </div>
    </>
  );
}
