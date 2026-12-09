import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { useTheme } from './hooks/useTheme';
import './index.css';

/**
 * Standalone bootstrap kept for local development of the vendored app. The DSH
 * panel supplies its own theme controller from the plugin wrapper instead.
 */
function Root() {
  const theme = useTheme();

  useEffect(() => {
    // Standalone only: the document, not a plugin wrapper, owns data-theme.
    document.documentElement.dataset.theme = theme.resolved;
    document.documentElement.style.colorScheme = theme.resolved;
  }, [theme.resolved]);

  return <App theme={theme} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
