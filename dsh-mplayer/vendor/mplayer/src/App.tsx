import { useCallback, useEffect, useState } from 'react';
import { fetchCapabilities, fetchRoots } from './api/client';
import { FileBrowser } from './components/FileBrowser';
import {
  AutoThemeIcon,
  FolderIcon,
  InfoIcon,
  MoonIcon,
  PlayIcon,
  SunIcon,
} from './components/Icons';
import { MediaInfoModal } from './components/MediaInfoModal';
import { VideoPlayer } from './components/VideoPlayer';
import { inspectBrowserCodecMatrix, type BrowserCodecMatrix } from './player/capabilities';
import type { PlaybackPlan } from './player/strategy';
import type { ProbeResponse, PublicRoot, ServerCapabilities, ShortcutItem } from './types/api';
import type { ThemeController } from './hooks/useTheme';
import type { HashRouteState } from './utils/format';

/**
 * DSH renders mplayer in a panel, not at the top of its own document, so the
 * route lives in component state instead of `window.location.hash`: the host
 * page owns the URL and its Back/Forward history.
 */
export function App({ theme }: { theme: ThemeController }) {
  const [route, setRoute] = useState<HashRouteState>({
    view: 'browser',
    root: 'home',
    dir: '',
  });
  const [roots, setRoots] = useState<PublicRoot[]>([]);
  const [shortcuts, setShortcuts] = useState<ShortcutItem[]>([]);
  const [rootsReload, setRootsReload] = useState(0);
  const [rootsRefreshing, setRootsRefreshing] = useState(false);
  const [rootsFeedback, setRootsFeedback] = useState<string | null>(null);

  const [codecMatrix, setCodecMatrix] = useState<BrowserCodecMatrix | null>(null);
  const [serverCaps, setServerCaps] = useState<ServerCapabilities | null>(null);
  const [activeProbe, setActiveProbe] = useState<ProbeResponse | null>(null);
  const [activePlan, setActivePlan] = useState<PlaybackPlan | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  const updateRoute = useCallback((next: HashRouteState) => {
    setRoute(next);
  }, []);

  // Load roots & mounted drives
  useEffect(() => {
    const controller = new AbortController();
    const isManualRefresh = rootsReload > 0;
    const startedAt = Date.now();
    let feedbackTimer: number | undefined;
    let spinTimer: number | undefined;

    if (isManualRefresh) {
      setRootsRefreshing(true);
      setRootsFeedback(null);
    }

    fetchRoots(controller.signal, isManualRefresh)
      .then((res) => {
        setRoots(res.roots);
        setShortcuts(res.shortcuts);
        // If current route root no longer exists (e.g. ejected drive), fall back to first available root
        setRoute((prev) => {
          if (res.roots.length > 0 && !res.roots.some((r) => r.id === prev.root)) {
            return { view: 'browser', root: res.roots[0]!.id, dir: '' };
          }
          return prev;
        });

        if (isManualRefresh) {
          const elapsed = Date.now() - startedAt;
          const remaining = Math.max(0, 450 - elapsed);
          spinTimer = window.setTimeout(() => {
            setRootsRefreshing(false);
            const driveCount = res.roots.filter((r) => r.kind !== 'home').length;
            setRootsFeedback(driveCount > 0 ? `已刷新 (${driveCount})` : '已刷新');
            feedbackTimer = window.setTimeout(() => setRootsFeedback(null), 2000);
          }, remaining);
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (isManualRefresh) {
          setRootsRefreshing(false);
          setRootsFeedback('扫描失败');
          feedbackTimer = window.setTimeout(() => setRootsFeedback(null), 2000);
        }
      });

    return () => {
      controller.abort();
      if (spinTimer) window.clearTimeout(spinTimer);
      if (feedbackTimer) window.clearTimeout(feedbackTimer);
    };
  }, [rootsReload]);

  // Probe browser codec matrix & server capabilities once
  useEffect(() => {
    void inspectBrowserCodecMatrix().then(setCodecMatrix);
    const controller = new AbortController();
    fetchCapabilities(controller.signal)
      .then(setServerCaps)
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const handleNavigate = useCallback(
    (rootId: string, dirPath: string) => {
      updateRoute({
        view: 'browser',
        root: rootId,
        dir: dirPath,
        file: route.file,
      });
    },
    [route.file, updateRoute],
  );

  const handleSelectVideo = useCallback(
    (rootId: string, filePath: string, dirPath?: string) => {
      const resolvedDir =
        dirPath !== undefined
          ? dirPath
          : filePath.includes('/')
            ? filePath.slice(0, filePath.lastIndexOf('/'))
            : '';
      updateRoute({
        view: 'player',
        root: rootId,
        dir: resolvedDir,
        file: filePath,
      });
    },
    [updateRoute],
  );

  const handleBackToBrowser = useCallback(
    (rootId: string, dirPath: string) => {
      updateRoute({
        view: 'browser',
        root: rootId,
        dir: dirPath,
        file: route.file,
      });
    },
    [route.file, updateRoute],
  );

  const handleProbeChange = useCallback(
    (probe: ProbeResponse | null, plan: PlaybackPlan | null) => {
      setActiveProbe(probe);
      setActivePlan(plan);
    },
    [],
  );

  // The dialog lives outside the fullscreen stage, so leave fullscreen first;
  // wait for the exit so the dialog cannot mount behind a still-fullscreen stage.
  const openInfo = useCallback(async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // The browser already left fullscreen; nothing to unwind.
      }
    }
    setInfoOpen(true);
  }, []);

  const activePlayingKey = route.file ? `${route.root}::${route.file}` : undefined;
  const isPlayerView = route.view === 'player' && Boolean(route.file);

  return (
    <div className={`app-shell ${isPlayerView ? 'in-player' : 'in-browser'}`}>
      <header className="app-header">
        <div className="header-left">
          <button
            type="button"
            className="brand-btn"
            onClick={() =>
              updateRoute({ view: 'browser', root: route.root, dir: route.dir, file: route.file })
            }
          >
            <span className="brand-mark" aria-hidden="true">
              <PlayIcon size={13} />
            </span>
            <span className="brand-name">mplayer</span>
          </button>

          <nav className="mode-tabs" aria-label="Primary view">
            <button
              type="button"
              className={`mode-tab ${route.view === 'browser' ? 'active' : ''}`}
              onClick={() =>
                updateRoute({ view: 'browser', root: route.root, dir: route.dir, file: route.file })
              }
            >
              <FolderIcon size={15} />
              <span>文件库</span>
            </button>
            {route.file && (
              <button
                type="button"
                className={`mode-tab ${route.view === 'player' ? 'active' : ''}`}
                onClick={() =>
                  updateRoute({
                    view: 'player',
                    root: route.root,
                    dir: route.dir,
                    file: route.file,
                  })
                }
              >
                <PlayIcon size={13} />
                <span>播放器</span>
              </button>
            )}
          </nav>
        </div>

        <div className="header-right">
          {codecMatrix && (
            <div className="header-codec-pills desktop-only" aria-label="Supported video codecs">
              {codecMatrix.codecs
                .filter((c) => c.id === 'h264' || c.id === 'hevc-hvc1' || c.id === 'av1-8')
                .map((c) => (
                  <span
                    key={c.id}
                    className={`mini-codec-pill mono ${c.supported ? 'ok' : 'no'}`}
                    title={`${c.label}: ${c.supported ? '原生支持' : '不支持'}`}
                  >
                    {c.id === 'h264' ? 'H.264' : c.id === 'hevc-hvc1' ? 'HEVC' : 'AV1'}
                  </span>
                ))}
            </div>
          )}
          <button
            type="button"
            className="header-action-btn"
            onClick={theme.cycleTheme}
            title={
              theme.preference === 'dark'
                ? '当前：深色模式（点击切换浅色）'
                : theme.preference === 'light'
                  ? '当前：浅色模式（点击切换跟随系统）'
                  : `当前：跟随系统（${theme.resolved === 'dark' ? '深色' : '浅色'}，点击切换深色）`
            }
            aria-label="Switch color theme"
          >
            {theme.preference === 'dark' ? (
              <MoonIcon size={15} />
            ) : theme.preference === 'light' ? (
              <SunIcon size={15} />
            ) : (
              <AutoThemeIcon size={15} />
            )}
            <span className="header-action-label">
              {theme.preference === 'dark'
                ? '深色'
                : theme.preference === 'light'
                  ? '浅色'
                  : '自动'}
            </span>
          </button>
          <button
            type="button"
            className="header-action-btn"
            onClick={openInfo}
            title="编解码与媒体信息"
          >
            <InfoIcon size={16} />
            <span className="header-action-label">解码能力</span>
          </button>
        </div>
      </header>

      <div className="app-body">
        {route.view === 'player' && route.file ? (
          <VideoPlayer
            rootId={route.root}
            filePath={route.file}
            onSelectVideo={(r, f) => handleSelectVideo(r, f)}
            onBackToBrowser={handleBackToBrowser}
            onOpenInfo={openInfo}
            onProbeChange={handleProbeChange}
          />
        ) : (
          <FileBrowser
            roots={roots}
            shortcuts={shortcuts}
            activeRoot={route.root}
            activeDir={route.dir}
            activePlayingKey={activePlayingKey}
            onNavigate={handleNavigate}
            onSelectVideo={(r, f, d) => handleSelectVideo(r, f, d)}
            onRefreshRoots={() => setRootsReload((n) => n + 1)}
            refreshingRoots={rootsRefreshing}
            rootsFeedback={rootsFeedback}
          />
        )}
      </div>

      <MediaInfoModal
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        probe={route.file ? activeProbe : null}
        plan={route.file ? activePlan : null}
        codecMatrix={codecMatrix}
        serverCaps={serverCaps}
      />
    </div>
  );
}
