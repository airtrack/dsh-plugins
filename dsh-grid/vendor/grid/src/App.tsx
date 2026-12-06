import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { OverviewPage } from './pages/OverviewPage';
import { DevicesPage } from './pages/DevicesPage';
import { AutoproxyPage } from './pages/AutoproxyPage';
import { GatewaysocksPage } from './pages/GatewaysocksPage';
import { StunnelPage } from './pages/StunnelPage';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<OverviewPage />} />
        <Route path="devices" element={<DevicesPage />} />
        <Route path="autoproxy" element={<AutoproxyPage />} />
        <Route path="gatewaysocks" element={<GatewaysocksPage />} />
        <Route path="stunnel" element={<StunnelPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
