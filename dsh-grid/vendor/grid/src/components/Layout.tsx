import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  useGatewaysocksMetas,
  useInventory,
  useStatuses,
  useStunnelMetas,
  useStunnelStatuses,
} from '../lib/queries';
import { Icon } from './Icon';
import { IconButton } from './primitives';
import { useToast } from './Toast';
import { gatewaysocksFullLabel, gatewaysocksLabel } from '../lib/gatewaysocks';
import { stunnelFullLabel, stunnelHealth, stunnelLabel } from '../lib/stunnel';

function toneFor(query: { isError: boolean; isSuccess: boolean }): string {
  if (query.isError) return 'danger';
  if (query.isSuccess) return 'healthy';
  return '';
}

export function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const inventory = useInventory();
  const autoproxyInstances = inventory.data?.autoproxyInstances ?? [];
  const gatewaysocksInstances = inventory.data?.gatewaysocksInstances ?? [];
  const stunnelInstances = inventory.data?.stunnelInstances ?? [];
  const statuses = useStatuses(autoproxyInstances);
  const gatewaysocksMetas = useGatewaysocksMetas(gatewaysocksInstances);
  const stunnelMetas = useStunnelMetas(stunnelInstances);
  const stunnelStatuses = useStunnelStatuses(stunnelInstances);
  const [mobileOpen, setMobileOpen] = useState(false);

  const selectedInstanceParam = searchParams.get('instance');
  const activeAutoproxyId = selectedInstanceParam ?? autoproxyInstances[0]?.id;
  const selectedAutoproxy =
    autoproxyInstances.find((instance) => instance.id === activeAutoproxyId) ??
    autoproxyInstances[0];
  const selectedGatewaysocks = gatewaysocksInstances.find(
    (instance) => instance.id === selectedInstanceParam
  );
  const selectedStunnel = stunnelInstances.find(
    (instance) => instance.id === selectedInstanceParam
  );

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  const crumbs = useMemo(() => {
    if (location.pathname.startsWith('/devices')) {
      return (
        <>
          <span className="root">设备</span>
          <span className="sep">/</span>
          <span className="current">设备管理</span>
        </>
      );
    }
    if (location.pathname.startsWith('/autoproxy')) {
      return (
        <>
          <span className="root">服务</span>
          <span className="sep">/</span>
          <span className={selectedAutoproxy ? '' : 'current'}>AutoProxy</span>
          {selectedAutoproxy ? (
            <>
              <span className="sep">/</span>
              <span className="current">{selectedAutoproxy.device.name}</span>
            </>
          ) : null}
        </>
      );
    }
    if (location.pathname.startsWith('/gatewaysocks')) {
      const index = selectedGatewaysocks
        ? gatewaysocksInstances.findIndex((instance) => instance.id === selectedGatewaysocks.id)
        : -1;
      const meta = index >= 0 ? gatewaysocksMetas[index]?.data : undefined;
      return (
        <>
          <span className="root">服务</span>
          <span className="sep">/</span>
          <span className={selectedGatewaysocks ? '' : 'current'}>Gatewaysocks</span>
          {selectedGatewaysocks ? (
            <>
              <span className="sep">/</span>
              <span className="current">
                {selectedGatewaysocks.device.name} · {gatewaysocksLabel(selectedGatewaysocks, meta)}
              </span>
            </>
          ) : null}
        </>
      );
    }
    if (location.pathname.startsWith('/stunnel')) {
      const index = selectedStunnel
        ? stunnelInstances.findIndex((instance) => instance.id === selectedStunnel.id)
        : -1;
      const meta = index >= 0 ? stunnelMetas[index]?.data : undefined;
      return (
        <>
          <span className="root">服务</span>
          <span className="sep">/</span>
          <span className={selectedStunnel ? '' : 'current'}>STunnel</span>
          {selectedStunnel ? (
            <>
              <span className="sep">/</span>
              <span className="current">
                {selectedStunnel.device.name} · {stunnelLabel(selectedStunnel, meta)}
              </span>
            </>
          ) : null}
        </>
      );
    }
    return (
      <>
        <span className="root">工作台</span>
        <span className="sep">/</span>
        <span className="current">总览</span>
      </>
    );
  }, [
    location.pathname,
    selectedAutoproxy,
    selectedGatewaysocks,
    selectedStunnel,
    gatewaysocksInstances,
    gatewaysocksMetas,
    stunnelInstances,
    stunnelMetas,
  ]);

  function refreshAll() {
    queryClient.invalidateQueries();
    notify('正在刷新所有数据');
  }

  function closeMobile() {
    setMobileOpen(false);
  }

  return (
    <div className={`app ${mobileOpen ? 'nav-open' : ''}`.trim()}>
      <aside className="rail" id="rail">
        <Link className="brand" to="/" onClick={closeMobile}>
          <span className="logo" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="brand-text">
            <strong>GRID</strong>
            <span>HOME CONSOLE</span>
          </span>
        </Link>

        <nav className="nav" aria-label="主导航">
          <div className="nav-group">
            <div className="nav-label">工作台</div>
            <NavLink
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              to="/"
              end
              onClick={closeMobile}
            >
              <Icon name="home" />
              <span>总览</span>
            </NavLink>
          </div>

          <div className="nav-group">
            <div className="nav-label">服务</div>
            <NavLink
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              to="/autoproxy"
              onClick={closeMobile}
            >
              <span className="svc-mark tone-mint">AP</span>
              <span>AutoProxy</span>
              <span className="nav-badge">{autoproxyInstances.length}</span>
            </NavLink>
            {autoproxyInstances.length > 0 ? (
              <div className="nav-sub">
                {autoproxyInstances.map((instance, index) => {
                  const status = statuses[index];
                  const isActive =
                    location.pathname === '/autoproxy' && instance.id === selectedAutoproxy?.id;
                  return (
                    <Link
                      key={instance.id}
                      className={`nav-sub-item ${isActive ? 'active' : ''}`}
                      to={`/autoproxy?instance=${encodeURIComponent(instance.id)}`}
                      onClick={closeMobile}
                      title={`${instance.device.name} · ${instance.endpoint}`}
                    >
                      <span className={`dot ${toneFor(status)}`} />
                      <span className="endpoint-text">{instance.device.name}</span>
                    </Link>
                  );
                })}
              </div>
            ) : inventory.isSuccess ? (
              <div className="nav-sub-empty">尚未添加实例</div>
            ) : null}

            <NavLink
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              to="/gatewaysocks"
              onClick={closeMobile}
            >
              <span className="svc-mark tone-blue">GS</span>
              <span>Gatewaysocks</span>
              <span className="nav-badge">{gatewaysocksInstances.length}</span>
            </NavLink>
            {gatewaysocksInstances.length > 0 ? (
              <div className="nav-sub">
                {gatewaysocksInstances.map((instance, index) => {
                  const query = gatewaysocksMetas[index];
                  const isActive =
                    location.pathname === '/gatewaysocks' &&
                    instance.id === selectedGatewaysocks?.id;
                  const label = gatewaysocksFullLabel(instance, query?.data);
                  return (
                    <Link
                      key={instance.id}
                      className={`nav-sub-item ${isActive ? 'active' : ''}`}
                      to={`/gatewaysocks?instance=${encodeURIComponent(instance.id)}`}
                      onClick={closeMobile}
                      title={`${label} · ${instance.endpoint}`}
                    >
                      <span className={`dot ${toneFor(query)}`} />
                      <span className="endpoint-text">{label}</span>
                    </Link>
                  );
                })}
              </div>
            ) : inventory.isSuccess ? (
              <div className="nav-sub-empty">尚未添加实例</div>
            ) : null}

            <NavLink
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              to="/stunnel"
              onClick={closeMobile}
            >
              <span className="svc-mark tone-violet">ST</span>
              <span>STunnel</span>
              <span className="nav-badge">{stunnelInstances.length}</span>
            </NavLink>
            {stunnelInstances.length > 0 ? (
              <div className="nav-sub">
                {stunnelInstances.map((instance, index) => {
                  const metaQuery = stunnelMetas[index];
                  const statusQuery = stunnelStatuses[index];
                  const health = stunnelHealth(metaQuery, statusQuery);
                  const isActive =
                    location.pathname === '/stunnel' && instance.id === selectedStunnel?.id;
                  const label = stunnelFullLabel(instance, metaQuery?.data);
                  return (
                    <Link
                      key={instance.id}
                      className={`nav-sub-item ${isActive ? 'active' : ''}`}
                      to={`/stunnel?instance=${encodeURIComponent(instance.id)}`}
                      onClick={closeMobile}
                      title={`${label} · ${instance.endpoint}`}
                    >
                      <span className={`dot ${health.tone}`.trim()} />
                      <span className="endpoint-text">{label}</span>
                    </Link>
                  );
                })}
              </div>
            ) : inventory.isSuccess ? (
              <div className="nav-sub-empty">尚未添加实例</div>
            ) : null}
          </div>

          <div className="nav-group">
            <div className="nav-label">设备</div>
            <NavLink
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              to="/devices"
              onClick={closeMobile}
            >
              <Icon name="server" />
              <span>设备管理</span>
              <span className="nav-badge">{inventory.data?.devices.length ?? 0}</span>
            </NavLink>
          </div>
        </nav>

        <div className="rail-foot">
          <div className={`conn-card ${inventory.isError ? 'conn-error' : ''}`.trim()}>
            <span className={`dot ${inventory.isError ? 'danger' : inventory.isSuccess ? 'healthy' : ''}`} />
            <div>
              <strong>
                {inventory.isError
                  ? '无法连接 BFF'
                  : inventory.isSuccess
                    ? '控制台已连接'
                    : '正在连接…'}
              </strong>
              <span>
                {inventory.isError
                  ? '请确认 server 已启动'
                  : inventory.isSuccess
                    ? `BFF · ${inventory.data.autoproxyInstances.length + inventory.data.gatewaysocksInstances.length + inventory.data.stunnelInstances.length} 个服务实例`
                    : 'BFF · 本地'}
              </span>
            </div>
          </div>
          <div className="foot-row">
            <span className="mono">v0.1.0</span>
            <span className="preview-tag">AP · GS · ST</span>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button
            className="icon-btn mobile-menu"
            type="button"
            aria-label="打开导航"
            aria-expanded={mobileOpen}
            aria-controls="rail"
            onClick={() => setMobileOpen(true)}
          >
            <Icon name="menu" />
          </button>
          <div className="crumbs">{crumbs}</div>
          <div className="topbar-actions">
            <button className="btn" type="button" onClick={refreshAll}>
              <Icon name="refresh" />
              <span className="btn-label">刷新</span>
            </button>
          </div>
        </header>

        <main className="page">
          <Outlet />
        </main>
      </div>

      <div
        className={`overlay ${mobileOpen ? 'open' : ''}`}
        role="presentation"
        onClick={() => setMobileOpen(false)}
      />
    </div>
  );
}
