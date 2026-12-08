export interface Device {
  id: string;
  name: string;
  ip: string;
  createdAt: string;
  updatedAt: string;
}

export interface AutoproxyInstance {
  id: string;
  deviceId: string;
  port: number;
  createdAt: string;
  updatedAt: string;
}

export interface AutoproxyInstanceView extends AutoproxyInstance {
  device: Device;
  endpoint: string;
}

export interface GatewaysocksInstance {
  id: string;
  deviceId: string;
  /** Optional label for telling apart several instances on one device. */
  name?: string;
  /** Port of the read-only netstat HTTP API. */
  port: number;
  createdAt: string;
  updatedAt: string;
}

export interface GatewaysocksInstanceView extends GatewaysocksInstance {
  device: Device;
  endpoint: string;
}

export interface StunnelInstance {
  id: string;
  deviceId: string;
  /** Optional label for telling apart client/server or several instances on one device. */
  name?: string;
  /** Port of the read-only admin HTTP API (`[admin] listen`). */
  port: number;
  createdAt: string;
  updatedAt: string;
}

export interface StunnelInstanceView extends StunnelInstance {
  device: Device;
  endpoint: string;
}

export interface Inventory {
  devices: Device[];
  autoproxyInstances: AutoproxyInstanceView[];
  gatewaysocksInstances: GatewaysocksInstanceView[];
  stunnelInstances: StunnelInstanceView[];
}

export interface ApiErrorBody {
  code: string;
  message: string;
  errors?: Record<string, string>;
  usedBy?: string[];
  revision?: number;
}

export type RuleType = 'Direct' | 'IpNet' | 'DomainKeyword' | 'DomainSuffixSet' | 'GeoIp';
export type RuleAction = 'Proxy' | 'Direct' | 'Block' | 'NotFound';

export interface Rule {
  id: string;
  position: number;
  type: RuleType;
  rule: RuleAction;
  group?: string | null;
  description?: string | null;
  ipnet?: string;
  keyword?: string;
  set?: string;
  mmdb?: string;
  country?: string;
}

export interface RuleInput {
  id?: string;
  position?: number;
  type: RuleType;
  rule: RuleAction;
  group?: string | null;
  description?: string | null;
  ipnet?: string;
  keyword?: string;
  set?: string;
  mmdb?: string;
  country?: string;
}

export interface RuleList {
  revision: number;
  rules: Rule[];
}

export interface RuleItem {
  revision: number;
  rule: Rule;
}

export interface ProxyGroup {
  name: string;
  http: string;
  socks5: string;
  is_default: boolean;
}

export interface Meta {
  api_version: string;
  service_version: string;
  revision: number;
  auth: string;
  proxy_groups: ProxyGroup[];
  rule_types: Array<{ type: string; fields: string[] }>;
  limits: {
    max_rules: number;
    max_domain_entries_per_set: number;
    max_import_bytes: number;
    max_mmdb_bytes: number;
  };
}

export interface Status {
  service: string;
  version: string;
  started_at: string;
  uptime_secs: number;
  revision: number;
  static_config_path: string;
  data_dir: string;
  db_path: string;
  db_size: number;
  listeners: {
    http: string;
    socks5: string;
    dns: string;
    admin: { enabled: boolean; listen: string };
  };
  runtime: {
    rules: number;
    domain_sets: number;
    domain_entries: number;
    hosts: number;
    mmdb_sets: number;
    dns_cache_entries: number;
  };
  traffic: Record<string, unknown>;
  last_apply: unknown;
}

export interface DomainSet {
  name: string;
  description?: string | null;
  count: number;
  version: number;
  created_at: string;
  updated_at: string;
  used_by: string[];
}

export interface DomainSetList {
  revision: number;
  domain_sets: DomainSet[];
}

export interface DomainEntry {
  domain: string;
  note?: string | null;
}

export interface EntryPage {
  name: string;
  total: number;
  entries: DomainEntry[];
  next_after: string | null;
}

export interface BulkEntriesResult {
  revision: number;
  added: number;
  removed: number;
  total: number;
}

export interface InvalidLine {
  line: number;
  value: string;
  reason: string;
}

export interface ImportResult {
  revision: number;
  mode: 'replace' | 'append';
  added?: number;
  removed?: number;
  duplicates?: number;
  imported?: number;
  invalid: InvalidLine[];
  total: number;
}

export interface HostEntry {
  domain: string;
  ipv4?: string | null;
  ipv6?: string | null;
}

export interface HostsResponse {
  revision: number;
  total: number;
  hosts: HostEntry[];
}

export interface HostItem {
  revision: number;
  entry: HostEntry;
}

export interface MmdbSet {
  name: string;
  sha256: string;
  size: number;
  uploaded_at: string;
  used_by: string[];
}

export interface MmdbSetList {
  revision: number;
  mmdb_sets: MmdbSet[];
}

export interface DecisionTrace {
  rule_id: string;
  result: string;
}

export interface Decision {
  target: string;
  transport: string;
  decision: 'direct' | 'proxy' | 'block';
  group: string | null;
  group_ignored: boolean;
  matched_rule: { id: string } | null;
  hosts_override: string | null;
  dns_cache: string | null;
  trace: DecisionTrace[];
  elapsed_ms: number;
}

export interface Problem {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  code?: string;
  revision?: number;
  used_by?: string[];
  errors?: Array<{ path: string; code: string; message: string }>;
}

export interface StaticConfig {
  listen: unknown;
  proxy: unknown;
  proxy_groups: unknown;
  dns: unknown;
  admin: unknown;
  otel: unknown;
}

export interface GatewaysocksOtelMeta {
  enabled: boolean;
  endpoint: string | null;
  metrics_endpoint: string | null;
  traces_endpoint: string | null;
  protocol: string;
  metrics_interval_seconds: number;
}

/** Response of `GET /meta?format=json`. */
export interface GatewaysocksMeta {
  name: string;
  version: string;
  version_string: string;
  git_commit: string | null;
  git_dirty: boolean | null;
  build_time: string;
  build_target: string;
  rust_version: string;
  api_version: number;
  gateway_ip: string;
  subnet_mask: string;
  interface: string;
  socks5: string;
  netstat: string;
  upstream_dns: string | null;
  otel: GatewaysocksOtelMeta;
}

export interface GatewaysocksTcpEntry {
  proto: string;
  recv_queue: number;
  send_queue: number;
  source: string;
  destination: string;
  state: string;
  congestion_limited: boolean;
  congestion_state: string;
  congestion_window: number;
  congestion_times: number;
  min_rtt_us: number;
  srtt_us: number;
  remote_window: number;
  tx_bytes: number;
  rx_bytes: number;
}

export interface GatewaysocksUdpEntry {
  source: string;
  tx_packets: number;
  rx_packets: number;
  tx_bytes: number;
  rx_bytes: number;
}

/** Response of `GET /netstat?format=json`. */
export interface GatewaysocksNetstat {
  tcp: GatewaysocksTcpEntry[];
  udp: GatewaysocksUdpEntry[];
}

export type StunnelRole = 'client' | 'server';
export type StunnelTunnelType = 'tlstcp' | 'quic' | 's2n-quic' | 'hybrid';
export type StunnelQuicBackend = 'quic' | 's2n-quic';
export type StunnelCongestionControl = 'bbr' | 'fixed';
export type StunnelHybridReversePolicy = 'tlstcp' | 'follow';
export type StunnelHybridState = 'quic_primary' | 'fallback' | 'probation';

export interface StunnelBuildInfo {
  pkg_version: string;
  commit: string;
  git_clean: boolean;
  build_time: string;
}

export interface StunnelTlsTcpConfig {
  reverse_pool_size: number;
}

export interface StunnelQuicConfig {
  cc: StunnelCongestionControl;
  loss_threshold: number;
  fixed_bandwidth: number;
}

export interface StunnelHybridConfig {
  quic_backend: StunnelQuicBackend;
  disconnect_window_secs: number;
  disconnect_threshold: number;
  stable_duration_secs: number;
  probation_duration_secs: number;
  max_stable_duration_secs?: number;
  probe_interval_secs: number;
  reverse_policy: StunnelHybridReversePolicy;
}

export interface StunnelServerQuicConfig extends StunnelQuicConfig {
  server_type: StunnelQuicBackend;
}

export interface StunnelReverseProxyConfig {
  listen: string;
  target: string;
}

export interface StunnelClientConfigMeta {
  socks5_listen: string;
  http_listen: string;
  server_addr: string;
  server_name: string;
  tunnel_type: StunnelTunnelType;
  tlstcp?: StunnelTlsTcpConfig;
  quic: StunnelQuicConfig | null;
  hybrid?: StunnelHybridConfig;
  reverse_proxy: StunnelReverseProxyConfig[];
}

export interface StunnelServerListenerMeta {
  transport: string;
  protocol: string;
  addr: string;
}

export interface StunnelServerConfigMeta {
  listen: string;
  listeners: StunnelServerListenerMeta[];
  listen_note: string;
  quic: StunnelServerQuicConfig;
}

export interface StunnelOtelMeta {
  enabled: boolean;
  endpoint: string | null;
  protocol: 'http-proto' | 'http-json';
  service_name: string;
  instance_id: string | null;
  export_interval_secs: number;
}

/** Response of `GET /meta` from stunnel. */
export type StunnelMeta =
  | {
      service: 'stunnel';
      role: 'client';
      version: string;
      build: StunnelBuildInfo;
      config: StunnelClientConfigMeta;
      otel: StunnelOtelMeta;
    }
  | {
      service: 'stunnel';
      role: 'server';
      version: string;
      build: StunnelBuildInfo;
      config: StunnelServerConfigMeta;
      otel: StunnelOtelMeta;
    };

export type StunnelQuicConnectionState = 'connecting' | 'connected' | 'reconnecting';

export interface StunnelQuicConnectionSnapshot {
  transport: StunnelQuicBackend | string;
  state: StunnelQuicConnectionState;
  connected: boolean;
  connection_id: string | null;
  connected_since: string | null;
  connected_duration_secs: number | null;
  reconnect_count: number;
  last_error: string | null;
  last_error_at: string | null;
}

export interface StunnelHybridStatusSnapshot {
  state: StunnelHybridState;
  quic_backend: StunnelQuicBackend | string;
  active_transport: 'tlstcp' | StunnelQuicBackend | string;
  reverse_policy: StunnelHybridReversePolicy;
  reverse_transport: 'tlstcp' | StunnelQuicBackend | string;
  recent_disconnects: number;
  disconnect_threshold: number;
  fallback_since: string | null;
  fallback_duration_secs: number | null;
  probe_stable_secs: number | null;
  target_stable_secs: number;
  fallback_count: number;
  recovery_count: number;
}

export interface StunnelProxyCounts {
  http: number;
  socks5: number;
  total: number;
}

export interface StunnelTransportCounts {
  tlstcp: number;
  quic: number;
  's2n-quic': number;
  total: number;
}

export interface StunnelActiveConnectionsSnapshot {
  proxy: StunnelProxyCounts;
  transport: StunnelTransportCounts;
}

export interface StunnelUdpTotals {
  up_packets: number;
  up_bytes: number;
  down_packets: number;
  down_bytes: number;
}

export interface StunnelOutcomeCounts {
  ok: number;
  error: number;
}

export interface StunnelTransportHandshakes {
  tlstcp: StunnelOutcomeCounts;
  quic: StunnelOutcomeCounts;
  's2n-quic': StunnelOutcomeCounts;
}

export interface StunnelTotalsSnapshot {
  proxy_connections: StunnelProxyCounts;
  udp: StunnelUdpTotals;
  transport_handshakes: StunnelTransportHandshakes;
  reverse_registrations: StunnelOutcomeCounts;
}

/** Kept `'unsupported'` for backward compatibility with older stunnel versions. */
export type StunnelReverseEntryState = 'pending' | 'bound' | 'failed' | 'unsupported';

export interface StunnelClientReverseEntry {
  listen: string;
  target: string;
  state: StunnelReverseEntryState;
  bound_addr: string | null;
  error: string | null;
}

export interface StunnelClientReverseSnapshot {
  supported: boolean;
  note: string | null;
  entries: StunnelClientReverseEntry[];
}

export interface StunnelServerReverseEntry {
  listen: string;
  bound_addr: string;
  target: string;
  bound_at: string;
}

export interface StunnelServerReverseSnapshot {
  listeners: StunnelServerReverseEntry[];
}

/** Response of `GET /status` from stunnel. */
export type StunnelStatus =
  | {
      role: 'client';
      started_at: string;
      uptime_secs: number;
      quic_connection?: StunnelQuicConnectionSnapshot;
      hybrid?: StunnelHybridStatusSnapshot;
      active_connections: StunnelActiveConnectionsSnapshot;
      totals: StunnelTotalsSnapshot;
      reverse_proxy: StunnelClientReverseSnapshot;
    }
  | {
      role: 'server';
      started_at: string;
      uptime_secs: number;
      active_connections: StunnelActiveConnectionsSnapshot;
      totals: StunnelTotalsSnapshot;
      reverse_proxy: StunnelServerReverseSnapshot;
    };
