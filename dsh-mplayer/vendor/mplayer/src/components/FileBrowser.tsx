import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, fetchBrowse } from '../api/client';
import type { BrowseResponse, DirectoryEntry, PublicRoot, ShortcutItem } from '../types/api';
import { formatBytes, formatDate } from '../utils/format';
import {
  ArrowUpIcon,
  ChevronRightIcon,
  DesktopIconFallback,
  DownloadIcon,
  DriveIcon,
  FileIcon,
  FilmIcon,
  FolderIcon,
  GridIcon,
  HomeIcon,
  ListIcon,
  PlayIcon,
  RefreshIcon,
  SearchIcon,
} from './BrowserIcons';

interface FileBrowserProps {
  roots: PublicRoot[];
  shortcuts: ShortcutItem[];
  activeRoot: string;
  activeDir: string;
  activePlayingKey?: string;
  onNavigate: (rootId: string, dirPath: string) => void;
  onSelectVideo: (rootId: string, filePath: string, dirPath: string) => void;
  onRefreshRoots: () => void;
  refreshingRoots?: boolean;
  rootsFeedback?: string | null;
}

type SortField = 'name' | 'mtime' | 'size';

function ShortcutIcon({ icon }: { icon: ShortcutItem['icon'] }) {
  switch (icon) {
    case 'home':
      return <HomeIcon size={17} />;
    case 'movies':
    case 'videos':
      return <FilmIcon size={17} />;
    case 'downloads':
      return <DownloadIcon size={17} />;
    case 'desktop':
      return <DesktopIconFallback size={17} />;
    case 'drive':
      return <DriveIcon size={17} />;
    default:
      return <FolderIcon size={17} />;
  }
}

export function FileBrowser({
  roots,
  shortcuts,
  activeRoot,
  activeDir,
  activePlayingKey,
  onNavigate,
  onSelectVideo,
  onRefreshRoots,
  refreshingRoots = false,
  rootsFeedback = null,
}: FileBrowserProps) {
  const [data, setData] = useState<BrowseResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [search, setSearch] = useState('');
  const [videosOnly, setVideosOnly] = useState(true);
  const [showHidden, setShowHidden] = useState(false);
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortAsc, setSortAsc] = useState(true);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const breadcrumbsRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetchBrowse(
      {
        root: activeRoot,
        path: activeDir,
        showHidden,
        videosOnly,
      },
      controller.signal,
    )
      .then((res) => {
        setData(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const message =
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : '无法读取目录';
        setError(message);
        setLoading(false);
      });

    return () => controller.abort();
  }, [activeRoot, activeDir, showHidden, videosOnly, reloadToken]);

  // Clear local search when navigating into a different directory
  useEffect(() => {
    setSearch('');
  }, [activeRoot, activeDir]);

  // Keep the deepest (current) breadcrumb visible on narrow mobile screens
  useEffect(() => {
    const nav = breadcrumbsRef.current;
    if (nav) {
      nav.scrollLeft = nav.scrollWidth;
    }
  }, [data?.breadcrumbs]);

  const locationShortcuts = useMemo(
    () => shortcuts.filter((s) => s.icon !== 'drive' && s.icon !== 'folder'),
    [shortcuts],
  );
  const driveShortcuts = useMemo(
    () => shortcuts.filter((s) => s.icon === 'drive' || s.icon === 'folder'),
    [shortcuts],
  );

  const filteredEntries = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const list = q
      ? data.entries.filter((entry) => entry.name.toLowerCase().includes(q))
      : [...data.entries];

    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    list.sort((a, b) => {
      if (a.kind === 'directory' && b.kind !== 'directory') return -1;
      if (a.kind !== 'directory' && b.kind === 'directory') return 1;

      let cmp = 0;
      if (sortField === 'name') {
        cmp = collator.compare(a.name, b.name);
      } else if (sortField === 'mtime') {
        cmp = a.mtimeMs - b.mtimeMs;
      } else if (sortField === 'size') {
        cmp = a.size - b.size;
      }
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [data, search, sortField, sortAsc]);

  const counts = useMemo(() => {
    let dirs = 0;
    let videos = 0;
    for (const entry of filteredEntries) {
      if (entry.kind === 'directory') dirs += 1;
      else if (entry.kind === 'video') videos += 1;
    }
    return { dirs, videos, total: filteredEntries.length };
  }, [filteredEntries]);

  const handleEntryClick = (entry: DirectoryEntry) => {
    if (entry.kind === 'directory') {
      onNavigate(activeRoot, entry.path);
    } else if (entry.kind === 'video') {
      onSelectVideo(activeRoot, entry.path, activeDir);
    }
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(field === 'name');
    }
  };

  return (
    <div className="browser-layout">
      {/* Desktop Left Sidebar */}
      <aside className="browser-sidebar" aria-label="Locations and mounted drives">
        <div className="sidebar-section">
          <div className="sidebar-heading">常用位置</div>
          <div className="shortcut-list">
            {locationShortcuts.map((sc) => {
              const isActive = sc.rootId === activeRoot && sc.path === activeDir;
              return (
                <button
                  key={sc.id}
                  type="button"
                  className={`shortcut-btn ${isActive ? 'active' : ''}`}
                  onClick={() => onNavigate(sc.rootId, sc.path)}
                >
                  <ShortcutIcon icon={sc.icon} />
                  <span className="truncate">{sc.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="sidebar-section">
          <div className="sidebar-heading-row">
            <span className="sidebar-heading">挂载盘 / 外部存储</span>
            <div className="sidebar-heading-actions">
              {rootsFeedback && <span className="sidebar-status-tag">{rootsFeedback}</span>}
              <button
                type="button"
                className={`mini-icon-btn ${refreshingRoots ? 'spinning' : ''}`}
                onClick={onRefreshRoots}
                disabled={refreshingRoots}
                title={refreshingRoots ? '正在重新扫描挂载盘...' : '重新扫描挂载盘'}
                aria-label="Rescan mounted drives"
              >
                <RefreshIcon size={15} className={refreshingRoots ? 'icon-spin' : undefined} />
              </button>
            </div>
          </div>
          {driveShortcuts.length === 0 ? (
            <div className="sidebar-empty">
              未检测到额外挂载盘
              <span className="sidebar-hint">插入外接硬盘或通过 --mount 挂载</span>
            </div>
          ) : (
            <div className="shortcut-list">
              {driveShortcuts.map((sc) => {
                const isActive = sc.rootId === activeRoot;
                const usedPct =
                  sc.totalBytes && sc.freeBytes !== undefined
                    ? Math.min(100, Math.max(0, ((sc.totalBytes - sc.freeBytes) / sc.totalBytes) * 100))
                    : null;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    className={`shortcut-btn drive-btn ${isActive ? 'active' : ''}`}
                    onClick={() => onNavigate(sc.rootId, sc.path)}
                  >
                    <div className="drive-btn-top">
                      <ShortcutIcon icon={sc.icon} />
                      <span className="truncate">{sc.name}</span>
                    </div>
                    {usedPct !== null && sc.freeBytes !== undefined && sc.totalBytes && (
                      <div className="drive-capacity">
                        <div className="drive-bar">
                          <div className="drive-bar-fill" style={{ width: `${usedPct}%` }} />
                        </div>
                        <span className="drive-space mono">
                          可用 {formatBytes(sc.freeBytes)} / {formatBytes(sc.totalBytes)}
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Main Browser Pane */}
      <main className="browser-main">
        {/* Mobile Shortcuts & Mounted Drives Strip */}
        <div className="mobile-shortcuts-strip" aria-label="Quick locations">
          {shortcuts.map((sc) => {
            const isActive = sc.rootId === activeRoot && (sc.path === activeDir || sc.icon === 'drive');
            return (
              <button
                key={sc.id}
                type="button"
                className={`mobile-shortcut-pill ${
                  sc.rootId === activeRoot && sc.path === activeDir ? 'active' : isActive && sc.icon === 'drive' ? 'active-root' : ''
                }`}
                onClick={() => onNavigate(sc.rootId, sc.path)}
              >
                <ShortcutIcon icon={sc.icon} />
                <span>{sc.name}</span>
              </button>
            );
          })}
          <button
            type="button"
            className={`mobile-shortcut-pill refresh-pill ${refreshingRoots ? 'active' : ''}`}
            onClick={onRefreshRoots}
            disabled={refreshingRoots}
            aria-label="刷新挂载盘"
          >
            <RefreshIcon size={15} className={refreshingRoots ? 'icon-spin' : undefined} />
            <span>{refreshingRoots ? '扫描中...' : '刷新盘符'}</span>
          </button>
        </div>

        {/* Sticky Breadcrumbs & Controls Header */}
        <div className="browser-header">
          <div className="breadcrumb-row">
            <button
              type="button"
              className="icon-btn"
              disabled={!data || data.parentPath === null}
              onClick={() => {
                if (data && data.parentPath !== null) {
                  onNavigate(activeRoot, data.parentPath);
                }
              }}
              title="返回上级目录"
              aria-label="Parent directory"
            >
              <ArrowUpIcon size={18} />
            </button>

            <nav ref={breadcrumbsRef} className="breadcrumbs" aria-label="Current path">
              {(data?.breadcrumbs ?? [{ name: roots.find((r) => r.id === activeRoot)?.name || 'Home', path: '' }]).map(
                (crumb, idx, arr) => {
                  const isLast = idx === arr.length - 1;
                  return (
                    <span key={`${crumb.path}-${idx}`} className="crumb-wrap">
                      {idx > 0 && <ChevronRightIcon size={14} className="crumb-sep" />}
                      <button
                        type="button"
                        className={`crumb-btn ${isLast ? 'current' : ''}`}
                        onClick={() => onNavigate(activeRoot, crumb.path)}
                      >
                        {crumb.name}
                      </button>
                    </span>
                  );
                },
              )}
            </nav>

            <button
              type="button"
              className={`icon-btn ${loading ? 'active' : ''}`}
              onClick={() => setReloadToken((n) => n + 1)}
              title="刷新目录"
              aria-label="Refresh folder"
            >
              <RefreshIcon size={17} className={loading ? 'icon-spin' : undefined} />
            </button>
          </div>

          <div className="toolbar-row">
            <div className="search-box">
              <SearchIcon size={16} className="search-icon" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="筛选当前目录中的文件或文件夹..."
                aria-label="Filter current directory"
              />
            </div>

            <div className="toolbar-actions">
              <button
                type="button"
                className={`chip-btn ${videosOnly ? 'active' : ''}`}
                onClick={() => setVideosOnly((v) => !v)}
              >
                仅视频
              </button>

              <button
                type="button"
                className={`chip-btn desktop-only ${showHidden ? 'active' : ''}`}
                onClick={() => setShowHidden((v) => !v)}
                title="显示以 . 开头的隐藏文件"
              >
                隐藏项
              </button>

              <div className="sort-group">
                <button
                  type="button"
                  className={`chip-btn ${sortField === 'name' ? 'active' : ''}`}
                  onClick={() => toggleSort('name')}
                >
                  名称{sortField === 'name' ? (sortAsc ? ' ↑' : ' ↓') : ''}
                </button>
                <button
                  type="button"
                  className={`chip-btn ${sortField === 'mtime' ? 'active' : ''}`}
                  onClick={() => toggleSort('mtime')}
                >
                  时间{sortField === 'mtime' ? (sortAsc ? ' ↑' : ' ↓') : ''}
                </button>
                <button
                  type="button"
                  className={`chip-btn ${sortField === 'size' ? 'active' : ''}`}
                  onClick={() => toggleSort('size')}
                >
                  大小{sortField === 'size' ? (sortAsc ? ' ↑' : ' ↓') : ''}
                </button>
              </div>

              <div className="view-toggle desktop-only">
                <button
                  type="button"
                  className={`icon-btn small ${viewMode === 'list' ? 'active' : ''}`}
                  onClick={() => setViewMode('list')}
                  aria-label="List view"
                  title="列表视图"
                >
                  <ListIcon size={16} />
                </button>
                <button
                  type="button"
                  className={`icon-btn small ${viewMode === 'grid' ? 'active' : ''}`}
                  onClick={() => setViewMode('grid')}
                  aria-label="Grid view"
                  title="网格视图"
                >
                  <GridIcon size={16} />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Directory Status Meta */}
        {!loading && !error && (
          <div className="dir-summary mono">
            <span>
              {counts.dirs} 个文件夹 · {counts.videos} 个视频
              {counts.total > counts.dirs + counts.videos
                ? ` · ${counts.total - counts.dirs - counts.videos} 个其他文件`
                : ''}
            </span>
          </div>
        )}

        {/* File Listing Content */}
        <div className="browser-content">
          {loading ? (
            <div className="state-box">
              <div className="spinner" />
              <p>正在读取目录...</p>
            </div>
          ) : error ? (
            <div className="state-box error">
              <p className="state-title">无法访问该目录</p>
              <p className="muted-text">{error}</p>
              <button
                type="button"
                className="primary-btn"
                onClick={() => onNavigate('home', '')}
              >
                返回 Home 目录
              </button>
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="state-box">
              <FolderIcon size={36} className="muted-icon" />
              <p className="state-title">
                {search ? '没有匹配的文件' : videosOnly ? '此目录中没有视频或子目录' : '此目录为空'}
              </p>
              {videosOnly && !search && (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => setVideosOnly(false)}
                >
                  显示所有文件
                </button>
              )}
            </div>
          ) : (
            <div className={viewMode === 'grid' ? 'entry-grid' : 'entry-list'}>
              {filteredEntries.map((entry) => {
                const isVideo = entry.kind === 'video';
                const isDir = entry.kind === 'directory';
                const entryKey = `${activeRoot}::${entry.path}`;
                const isPlaying = activePlayingKey === entryKey;

                return (
                  <button
                    key={entry.path}
                    type="button"
                    className={`entry-item ${entry.kind} ${isPlaying ? 'playing' : ''}`}
                    disabled={!isDir && !isVideo}
                    onClick={() => handleEntryClick(entry)}
                  >
                    <div className={`entry-icon-wrap ${entry.kind}`}>
                      {isDir ? (
                        <FolderIcon size={21} />
                      ) : isVideo ? (
                        isPlaying ? (
                          <PlayIcon size={19} />
                        ) : (
                          <FilmIcon size={20} />
                        )
                      ) : (
                        <FileIcon size={19} />
                      )}
                    </div>

                    <div className="entry-body">
                      <div className="entry-title-row">
                        <span className="entry-name">{entry.name}</span>
                        {isVideo && entry.container && (
                          <span
                            className={`format-badge ${
                              entry.browserNativeContainer ? 'native' : 'compat'
                            } mono`}
                          >
                            {entry.container}
                          </span>
                        )}
                      </div>

                      <div className="entry-meta mono">
                        {isDir ? (
                          <span>文件夹 · {formatDate(entry.mtimeMs)}</span>
                        ) : (
                          <>
                            <span>{formatBytes(entry.size)}</span>
                            <span>·</span>
                            <span>{formatDate(entry.mtimeMs)}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {isDir && <ChevronRightIcon size={18} className="entry-chevron" />}
                    {isVideo && (
                      <span className="entry-play-pill" aria-hidden="true">
                        <PlayIcon size={14} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
