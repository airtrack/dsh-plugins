import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { ApiError, buildStreamUrl, buildSubtitleUrl, fetchProbe } from '../api/client';
import { normalizeAbLoops, resolveAbLoopTarget, type AbLoopSelection } from '../player/abloop';
import { browserCanPlayType } from '../player/capabilities';
import {
  computeNormalizedAxisProgress,
  isLandscapeVideoDimensions,
  isMobileViewport,
  resolveTapSeekZone,
  resolveVideoDimensions,
  shouldUseCssLandscapeRotation,
  type OrientationLockState,
} from '../player/fullscreen';
import { selectPlaybackPlan, type PlaybackPlan } from '../player/strategy';
import type { ProbeResponse } from '../types/api';
import { formatBytes, formatDuration } from '../utils/format';
import {
  ChevronLeftIcon,
  ExitFullscreenIcon,
  FilmIcon,
  FolderIcon,
  FullscreenIcon,
  InfoIcon,
  PauseIcon,
  PipIcon,
  PlayIcon,
  RepeatIcon,
  SeekBack10Icon,
  SeekForward10Icon,
  SidebarIcon,
  SkipNextIcon,
  SkipPrevIcon,
  SubtitlesIcon,
  VolumeHighIcon,
  VolumeMuteIcon,
} from './Icons';

interface VideoPlayerProps {
  rootId: string;
  filePath: string;
  onSelectVideo: (rootId: string, filePath: string) => void;
  onBackToBrowser: (rootId: string, dirPath: string) => void;
  onOpenInfo: () => void;
  onProbeChange: (probe: ProbeResponse | null, plan: PlaybackPlan | null) => void;
}

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const AUTOPLAY_STORAGE_KEY = 'mplayer_autoplay_next_v1';
type LoopMode = 'off' | 'file' | 'ab';
type LoopChoice = 'off' | 'file' | 'all' | number;

function readStoredAutoPlayNext(): boolean {
  try {
    const raw = localStorage.getItem(AUTOPLAY_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    if (raw === '1' || raw === 'true') return true;
  } catch {
    // Ignore storage errors in private mode
  }
  return true;
}

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitStageElement extends HTMLDivElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface LockableScreenOrientation extends ScreenOrientation {
  lock?: (orientation: 'landscape' | 'portrait' | 'any' | 'natural') => Promise<void>;
}

function getFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as WebkitDocument;
  return document.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function readViewportSize(): { width: number; height: number } {
  if (typeof window === 'undefined') return { width: 0, height: 0 };
  return { width: window.innerWidth, height: window.innerHeight };
}

function detectCoarsePointer(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(pointer: coarse)').matches;
}

export function VideoPlayer({
  rootId,
  filePath,
  onSelectVideo,
  onBackToBrowser,
  onOpenInfo,
  onProbeChange,
}: VideoPlayerProps) {
  const stageRef = useRef<WebkitStageElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scrubRef = useRef<HTMLDivElement>(null);
  const hideControlsTimer = useRef<number | null>(null);
  const osdTimer = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; zone: 'left' | 'center' | 'right' } | null>(null);
  const singleTapTimer = useRef<number | null>(null);
  const orientationLockedByUsRef = useRef<boolean>(false);
  const orientationVerifyTimerRef = useRef<number | null>(null);
  const menusWereOpenRef = useRef(false);

  const [probe, setProbe] = useState<ProbeResponse | null>(null);
  const [probeLoading, setProbeLoading] = useState(true);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [forceNative, setForceNative] = useState(false);
  const [compatOverride, setCompatOverride] = useState<'none' | 'hvc1' | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState(false);
  const [orientationLockState, setOrientationLockState] = useState<OrientationLockState>('idle');
  const [viewportSize, setViewportSize] = useState(() => readViewportSize());
  const [hasCoarsePointer, setHasCoarsePointer] = useState(() => detectCoarsePointer());
  const [stageBoxSize, setStageBoxSize] = useState<{ width: number; height: number } | null>(null);
  const [videoSize, setVideoSize] = useState<{ width: number; height: number } | null>(null);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [osdMessage, setOsdMessage] = useState<string | null>(null);
  const [tapSeekFlash, setTapSeekFlash] = useState<'left' | 'right' | null>(null);

  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [showSubMenu, setShowSubMenu] = useState(false);
  const [activeSubtitlePath, setActiveSubtitlePath] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [autoPlayNext, setAutoPlayNext] = useState<boolean>(() => readStoredAutoPlayNext());
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubPreviewTime, setScrubPreviewTime] = useState<number | null>(null);
  const [loopMode, setLoopMode] = useState<LoopMode>('off');
  const [abSelection, setAbSelection] = useState<AbLoopSelection>('all');
  const [showLoopMenu, setShowLoopMenu] = useState(false);

  const handleAutoPlayNextChange = useCallback((checked: boolean) => {
    setAutoPlayNext(checked);
    try {
      localStorage.setItem(AUTOPLAY_STORAGE_KEY, checked ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const fileKey = `${rootId}::${filePath}`;
  const parentDir = useMemo(() => {
    const idx = filePath.lastIndexOf('/');
    return idx === -1 ? '' : filePath.slice(0, idx);
  }, [filePath]);

  const showOsd = useCallback((msg: string) => {
    setOsdMessage(msg);
    if (osdTimer.current) window.clearTimeout(osdTimer.current);
    osdTimer.current = window.setTimeout(() => setOsdMessage(null), 1300);
  }, []);

  // Fetch file probe & sibling media whenever active video changes
  useEffect(() => {
    const controller = new AbortController();
    setProbeLoading(true);
    setProbeError(null);
    setMediaError(null);
    setForceNative(false);
    setCompatOverride(null);
    setCurrentTime(0);
    setDuration(0);
    setBufferedEnd(0);
    setIsPlaying(false);
    setIsBuffering(false);
    setVideoSize(null);
    setShowSpeedMenu(false);
    setShowSubMenu(false);
    setShowLoopMenu(false);
    setLoopMode('off');
    setAbSelection('all');

    fetchProbe(rootId, filePath, controller.signal)
      .then((res) => {
        setProbe(res);
        setProbeLoading(false);
        const autoSub = res.subtitles.find((s) => s.autoMatch);
        setActiveSubtitlePath(autoSub ? autoSub.path : null);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setProbeError(
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : '无法探测媒体文件',
        );
        setProbeLoading(false);
      });

    return () => controller.abort();
  }, [rootId, filePath]);

  const isProbeCurrent = Boolean(
    probe && probe.file.rootId === rootId && probe.file.path === filePath,
  );

  const abSegments = useMemo(
    () => normalizeAbLoops(isProbeCurrent ? probe?.abLoop?.loops : null, duration),
    [isProbeCurrent, probe, duration],
  );

  const abLoopSidecarName = useMemo(() => {
    if (!isProbeCurrent || !probe) return null;
    const name = probe.file.name;
    const dot = name.lastIndexOf('.');
    return `${dot > 0 ? name.slice(0, dot) : name}.abloop.json`;
  }, [isProbeCurrent, probe]);

  // Keep the A-B selection valid as ranges load or get clamped to the real duration.
  useEffect(() => {
    if (loopMode === 'ab' && abSegments.length === 0) {
      setLoopMode('off');
    }
    if (abSelection !== 'all' && abSelection >= abSegments.length) {
      setAbSelection('all');
    }
  }, [abSegments, abSelection, loopMode]);

  const plan = useMemo(() => {
    if (!probe || !isProbeCurrent) return null;
    return selectPlaybackPlan(probe, browserCanPlayType);
  }, [probe, isProbeCurrent]);

  useEffect(() => {
    onProbeChange(isProbeCurrent ? probe : null, plan);
  }, [probe, isProbeCurrent, plan, onProbeChange]);

  const effectiveCompat: 'none' | 'hvc1' =
    compatOverride ?? (plan ? plan.compat : 'none');

  const shouldMountVideo = Boolean(
    isProbeCurrent && !probeLoading && plan && (plan.mode !== 'unsupported-deferred' || forceNative),
  );

  const streamUrl = useMemo(() => {
    if (!shouldMountVideo) return '';
    const cacheVersion =
      isProbeCurrent && probe ? `${Math.floor(probe.file.mtimeMs)}-${probe.file.size}` : undefined;
    return buildStreamUrl(rootId, filePath, effectiveCompat, cacheVersion);
  }, [shouldMountVideo, rootId, filePath, effectiveCompat, isProbeCurrent, probe]);

  const activeSubUrl = useMemo(() => {
    if (!activeSubtitlePath) return null;
    return buildSubtitleUrl(rootId, activeSubtitlePath);
  }, [rootId, activeSubtitlePath]);

  const siblingIndex = useMemo(() => {
    if (!probe) return -1;
    return probe.siblings.findIndex((s) => s.path === probe.file.path);
  }, [probe]);

  const prevSibling =
    probe && siblingIndex > 0 ? probe.siblings[siblingIndex - 1] ?? null : null;
  const nextSibling =
    probe && siblingIndex >= 0 && siblingIndex < probe.siblings.length - 1
      ? probe.siblings[siblingIndex + 1] ?? null
      : null;

  const scheduleHideControls = useCallback(() => {
    if (hideControlsTimer.current) window.clearTimeout(hideControlsTimer.current);
    setControlsVisible(true);
    hideControlsTimer.current = window.setTimeout(() => {
      const video = videoRef.current;
      if (video && !video.paused && !showSpeedMenu && !showSubMenu && !showLoopMenu) {
        setControlsVisible(false);
      }
    }, 3000);
  }, [showLoopMenu, showSpeedMenu, showSubMenu]);

  // An open menu must keep the HUD mounted and visible regardless of its idle timer.
  useEffect(() => {
    if (showLoopMenu || showSpeedMenu || showSubMenu) {
      menusWereOpenRef.current = true;
      if (hideControlsTimer.current) {
        window.clearTimeout(hideControlsTimer.current);
        hideControlsTimer.current = null;
      }
      setControlsVisible(true);
      return;
    }
    if (!menusWereOpenRef.current) return;
    menusWereOpenRef.current = false;
    scheduleHideControls();
  }, [scheduleHideControls, showLoopMenu, showSpeedMenu, showSubMenu]);

  // A-B boundaries are checked every animation frame while playing so the loop
  // reacts within ~16ms instead of the coarser `timeupdate` cadence.
  useEffect(() => {
    if (!isPlaying || loopMode !== 'ab' || abSegments.length === 0) return;
    let frame = 0;
    const tick = () => {
      const video = videoRef.current;
      if (video && !video.paused && !video.seeking) {
        const target = resolveAbLoopTarget(video.currentTime, abSegments, abSelection);
        if (target !== null) {
          video.currentTime = target;
          setCurrentTime(target);
        }
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [abSelection, abSegments, isPlaying, loopMode]);

  const handleLoopChoice = useCallback(
    (choice: LoopChoice) => {
      setShowLoopMenu(false);
      setShowSpeedMenu(false);
      setShowSubMenu(false);

      if (choice === 'off') {
        setLoopMode('off');
        showOsd('循环播放已关闭');
        scheduleHideControls();
        return;
      }
      if (choice === 'file') {
        setLoopMode('file');
        showOsd('单文件循环播放');
        scheduleHideControls();
        return;
      }
      if (abSegments.length === 0) return;

      const selectedIndex = choice === 'all' ? 0 : choice;
      const target = abSegments[selectedIndex];
      if (!target) return;

      setLoopMode('ab');
      setAbSelection(choice === 'all' ? 'all' : selectedIndex);
      const video = videoRef.current;
      if (video) {
        const limit =
          Number.isFinite(video.duration) && video.duration > 0 ? video.duration : target.start;
        const seekTarget = Math.min(target.start, limit);
        video.currentTime = seekTarget;
        setCurrentTime(seekTarget);
      }
      showOsd(
        choice === 'all'
          ? `A-B 全部区间循环（${abSegments.length} 段）`
          : `A-B 区间 ${selectedIndex + 1} 循环`,
      );
      scheduleHideControls();
    },
    [abSegments, scheduleHideControls, showOsd],
  );

  const isFullscreen = isNativeFullscreen || isPseudoFullscreen;
  const isShowingOverlay = Boolean(
    probeError || (plan && plan.mode === 'unsupported-deferred' && !forceNative) || mediaError,
  );
  const effectiveVideoSize = resolveVideoDimensions(
    videoSize?.width ?? videoRef.current?.videoWidth,
    videoSize?.height ?? videoRef.current?.videoHeight,
    probe?.media.width,
    probe?.media.height,
  );
  const isLandscapeVideo = isLandscapeVideoDimensions(
    effectiveVideoSize.width,
    effectiveVideoSize.height,
  );
  const isViewportPortrait = viewportSize.height > viewportSize.width;
  const isMobile = isMobileViewport(viewportSize.width, viewportSize.height, hasCoarsePointer);
  const isCssRotated = shouldUseCssLandscapeRotation({
    isFullscreen,
    isPseudoFullscreen,
    isNativeFullscreen,
    isMobile,
    isLandscapeVideo,
    isViewportPortrait,
    orientationLockState,
    isShowingOverlay,
  });

  const unlockOrientation = useCallback(() => {
    if (orientationVerifyTimerRef.current) {
      window.clearTimeout(orientationVerifyTimerRef.current);
      orientationVerifyTimerRef.current = null;
    }
    if (!orientationLockedByUsRef.current) return;
    orientationLockedByUsRef.current = false;
    try {
      const orientation = window.screen?.orientation as LockableScreenOrientation | undefined;
      orientation?.unlock?.();
    } catch {
      // Ignore unlock errors on unsupported browsers
    }
  }, []);

  const lockLandscapeOrientation = useCallback(async () => {
    if (orientationVerifyTimerRef.current) {
      window.clearTimeout(orientationVerifyTimerRef.current);
      orientationVerifyTimerRef.current = null;
    }

    const orientation = window.screen?.orientation as LockableScreenOrientation | undefined;
    if (!orientation?.lock) {
      setOrientationLockState('failed');
      return;
    }

    setOrientationLockState('locking');
    try {
      await orientation.lock('landscape');
      orientationLockedByUsRef.current = true;
      setOrientationLockState('locked');

      // Fallback if lock() resolves as a no-op while the viewport stays portrait
      orientationVerifyTimerRef.current = window.setTimeout(() => {
        if (getFullscreenElement() && window.innerHeight > window.innerWidth) {
          setOrientationLockState('failed');
        }
      }, 400);
    } catch {
      setOrientationLockState('failed');
    }
  }, []);

  // Track viewport size, orientation, and pointer coarseness
  useEffect(() => {
    const syncViewport = () => {
      setViewportSize(readViewportSize());
      setHasCoarsePointer(detectCoarsePointer());
    };
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewport);
    const pointerMq = window.matchMedia?.('(pointer: coarse)');
    pointerMq?.addEventListener('change', syncViewport);

    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      vv?.removeEventListener('resize', syncViewport);
      pointerMq?.removeEventListener('change', syncViewport);
    };
  }, []);

  // Track native fullscreen changes and release orientation lock on exit
  useEffect(() => {
    const handleFsChange = () => {
      const active = Boolean(getFullscreenElement());
      setIsNativeFullscreen(active);
      if (!active) {
        unlockOrientation();
        setOrientationLockState('idle');
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
    };
  }, [unlockOrientation]);

  // Keep orientation lock in sync when switching between landscape and portrait tracks in fullscreen
  useEffect(() => {
    if (!isNativeFullscreen) return;
    if (isMobile && isLandscapeVideo) {
      if (orientationLockState === 'idle') {
        void lockLandscapeOrientation();
      }
    } else {
      unlockOrientation();
      if (orientationLockState !== 'idle') {
        setOrientationLockState('idle');
      }
    }
  }, [
    isNativeFullscreen,
    isMobile,
    isLandscapeVideo,
    orientationLockState,
    lockLandscapeOrientation,
    unlockOrientation,
  ]);

  // Hide app chrome, lock page scroll, and turn status-bar theme-color black during pseudo-fullscreen
  useLayoutEffect(() => {
    if (!isPseudoFullscreen) return;
    const root = document.documentElement;
    const prevHtmlOverflow = root.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');

    root.classList.add('pseudo-fullscreen-active');
    root.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    if (meta) meta.content = '#000000';
    window.scrollTo(0, 0);

    return () => {
      root.classList.remove('pseudo-fullscreen-active');
      root.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      if (meta) {
        meta.content = root.dataset.theme === 'light' ? '#ffffff' : '#151517';
      }
    };
  }, [isPseudoFullscreen]);

  // Measure the fullscreen stage box so rotated inner stage matches the exact rendered viewport
  useEffect(() => {
    if (!isFullscreen) {
      setStageBoxSize(null);
      return;
    }
    const stage = stageRef.current;
    if (!stage) return;

    const measure = () => {
      const rect = stage.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageBoxSize({ width: rect.width, height: rect.height });
      }
    };
    measure();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }

    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [isFullscreen]);

  useEffect(() => {
    const stage = stageRef.current;
    return () => {
      if (hideControlsTimer.current) window.clearTimeout(hideControlsTimer.current);
      if (osdTimer.current) window.clearTimeout(osdTimer.current);
      if (singleTapTimer.current) window.clearTimeout(singleTapTimer.current);
      unlockOrientation();
      if (stage && getFullscreenElement() === stage) {
        const doc = document as WebkitDocument;
        if (document.exitFullscreen) {
          void document.exitFullscreen().catch(() => undefined);
        } else if (doc.webkitExitFullscreen) {
          try {
            void doc.webkitExitFullscreen();
          } catch {
            // Ignore exit errors during unmount
          }
        }
      }
    };
  }, [unlockOrientation]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      if (video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) {
        video.load();
      }
      video.play().catch(() => {
        // Browser autoplay policy blocked; controls remain visible for direct tap
      });
    } else {
      video.pause();
    }
    scheduleHideControls();
  }, [scheduleHideControls]);

  const restartPlayback = useCallback(
    (targetTime: number) => {
      const video = videoRef.current;
      if (!video) return;
      video.currentTime = targetTime;
      setCurrentTime(targetTime);
      void video.play().catch(() => {
        setIsPlaying(false);
        setControlsVisible(true);
      });
      scheduleHideControls();
    },
    [scheduleHideControls],
  );

  const seekBy = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video || !Number.isFinite(video.duration)) return;
      const target = Math.min(video.duration, Math.max(0, video.currentTime + delta));
      video.currentTime = target;
      setCurrentTime(target);
      showOsd(`${delta > 0 ? '+' : ''}${delta}s`);
      scheduleHideControls();
    },
    [scheduleHideControls, showOsd],
  );

  const changeVolume = useCallback(
    (nextVol: number) => {
      const video = videoRef.current;
      if (!video) return;
      const clamped = Math.min(1, Math.max(0, nextVol));
      video.volume = clamped;
      video.muted = clamped === 0;
      setVolume(clamped);
      setMuted(clamped === 0);
      showOsd(`音量 ${Math.round(clamped * 100)}%`);
    },
    [showOsd],
  );

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
    showOsd(video.muted ? '已静音' : `音量 ${Math.round(video.volume * 100)}%`);
  }, [showOsd]);

  const changeRate = useCallback(
    (rate: number) => {
      const video = videoRef.current;
      if (!video) return;
      video.playbackRate = rate;
      setPlaybackRate(rate);
      setShowSpeedMenu(false);
      showOsd(`${rate}x 播放速度`);
    },
    [showOsd],
  );

  const toggleFullscreen = useCallback(async () => {
    const stage = stageRef.current;
    const video = videoRef.current;
    if (!stage) return;

    const doc = document as WebkitDocument;
    const activeFs = getFullscreenElement();

    if (isPseudoFullscreen) {
      setIsPseudoFullscreen(false);
      return;
    }

    if (activeFs) {
      unlockOrientation();
      setOrientationLockState('idle');
      try {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } catch {
        // Ignore fullscreen exit errors
      }
      return;
    }

    const dims = resolveVideoDimensions(
      video?.videoWidth,
      video?.videoHeight,
      probe?.media.width,
      probe?.media.height,
    );
    const landscapeVideo = isLandscapeVideoDimensions(dims.width, dims.height);
    const mobile = isMobileViewport(window.innerWidth, window.innerHeight, detectCoarsePointer());
    const wantsLandscapeMatch = mobile && landscapeVideo;

    const requestFs = stage.requestFullscreen
      ? () => stage.requestFullscreen()
      : stage.webkitRequestFullscreen
        ? () => Promise.resolve(stage.webkitRequestFullscreen?.())
        : null;

    if (requestFs) {
      if (wantsLandscapeMatch) {
        setOrientationLockState('locking');
      }
      try {
        await requestFs();
        if (wantsLandscapeMatch) {
          await lockLandscapeOrientation();
        }
        return;
      } catch {
        setOrientationLockState('idle');
        // Fall through to unified custom pseudo-fullscreen
      }
    }

    // Unified custom fullscreen for browsers without element Fullscreen API (e.g. iPhone Safari):
    // landscape videos auto-rotate to match portrait phone height, while portrait videos stay upright.
    setIsPseudoFullscreen(true);
  }, [
    isPseudoFullscreen,
    lockLandscapeOrientation,
    probe?.media.height,
    probe?.media.width,
    unlockOrientation,
  ]);

  const togglePip = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      showOsd('画中画不可用');
    }
  }, [showOsd]);

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (target?.isContentEditable) return;
      // The media-info dialog is open; let it own Escape and avoid driving the
      // player behind it from the global shortcut handler.
      if (document.querySelector('.mplayer-root .modal-backdrop')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      switch (e.key) {
        case ' ':
        case 'k':
        case 'K':
          e.preventDefault();
          togglePlay();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          seekBy(e.shiftKey ? -30 : -5);
          break;
        case 'ArrowRight':
          e.preventDefault();
          seekBy(e.shiftKey ? 30 : 5);
          break;
        case 'j':
        case 'J':
          e.preventDefault();
          seekBy(-10);
          break;
        case 'l':
        case 'L':
          e.preventDefault();
          seekBy(10);
          break;
        case 'ArrowUp':
          e.preventDefault();
          changeVolume((videoRef.current?.volume ?? volume) + 0.05);
          break;
        case 'ArrowDown':
          e.preventDefault();
          changeVolume((videoRef.current?.volume ?? volume) - 0.05);
          break;
        case 'm':
        case 'M':
          e.preventDefault();
          toggleMute();
          break;
        case 'Escape':
          if (isPseudoFullscreen) {
            e.preventDefault();
            setIsPseudoFullscreen(false);
          }
          break;
        case 'f':
        case 'F':
          e.preventDefault();
          void toggleFullscreen();
          break;
        case 'p':
          e.preventDefault();
          void togglePip();
          break;
        case '[': {
          e.preventDefault();
          const idx = PLAYBACK_RATES.indexOf(playbackRate);
          if (idx > 0) changeRate(PLAYBACK_RATES[idx - 1]!);
          break;
        }
        case ']': {
          e.preventDefault();
          const idx = PLAYBACK_RATES.indexOf(playbackRate);
          if (idx >= 0 && idx < PLAYBACK_RATES.length - 1) changeRate(PLAYBACK_RATES[idx + 1]!);
          break;
        }
        case '\\':
          e.preventDefault();
          changeRate(1);
          break;
        case 'i':
        case 'I':
          e.preventDefault();
          onOpenInfo();
          break;
        case 'b':
        case 'B':
          e.preventDefault();
          // The playlist is outside the fullscreen stage, so leave native or
          // CSS fullscreen before toggling it; otherwise the key would act on
          // an invisible panel.
          if (isPseudoFullscreen || getFullscreenElement()) {
            void toggleFullscreen();
          }
          setSidebarOpen((v) => !v);
          break;
        case 'n':
        case 'N':
          if (nextSibling) {
            e.preventDefault();
            onSelectVideo(rootId, nextSibling.path);
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    changeRate,
    changeVolume,
    isPseudoFullscreen,
    nextSibling,
    onOpenInfo,
    onSelectVideo,
    playbackRate,
    rootId,
    seekBy,
    toggleFullscreen,
    toggleMute,
    togglePip,
    togglePlay,
    volume,
  ]);

  // Explicitly release the WebKit/AVPlayer pipeline on exit or track switch (StrictMode-safe)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return;
    if (!video.getAttribute('src')) {
      video.src = streamUrl;
      video.load();
    }
    return () => {
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignore teardown errors on partially initialized media elements
      }
    };
  }, [streamUrl]);

  // Touch & click gesture handler on video surface (double-tap left/right to seek ±10s)
  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.player-hud, .player-overlay-card')) return;
    setShowSpeedMenu(false);
    setShowSubMenu(false);
    setShowLoopMenu(false);

    const rect = e.currentTarget.getBoundingClientRect();
    const zone = resolveTapSeekZone(e.clientX, e.clientY, rect, isCssRotated);

    const now = Date.now();
    const prev = lastTapRef.current;

    if (prev && now - prev.time < 280 && prev.zone === zone) {
      if (singleTapTimer.current) window.clearTimeout(singleTapTimer.current);
      lastTapRef.current = null;
      if (zone === 'left') {
        seekBy(-10);
        setTapSeekFlash('left');
        window.setTimeout(() => setTapSeekFlash(null), 500);
      } else if (zone === 'right') {
        seekBy(10);
        setTapSeekFlash('right');
        window.setTimeout(() => setTapSeekFlash(null), 500);
      } else {
        void toggleFullscreen();
      }
      return;
    }

    lastTapRef.current = { time: now, zone };
    if (singleTapTimer.current) window.clearTimeout(singleTapTimer.current);
    singleTapTimer.current = window.setTimeout(() => {
      const isTouchLike = window.matchMedia('(pointer: coarse)').matches;
      if (isTouchLike) {
        setControlsVisible((v) => {
          const next = !v;
          if (next) scheduleHideControls();
          return next;
        });
      } else {
        togglePlay();
      }
    }, 220);
  };

  // Pointer-based seek bar scrubbing (smooth on both desktop mouse and mobile touch)
  const computeTimeFromPointer = (clientX: number, clientY: number): number => {
    const bar = scrubRef.current;
    if (!bar || duration <= 0) return 0;
    const rect = bar.getBoundingClientRect();
    const ratio = computeNormalizedAxisProgress(clientX, clientY, rect, isCssRotated);
    return ratio * duration;
  };

  const handleScrubPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsScrubbing(true);
    const t = computeTimeFromPointer(e.clientX, e.clientY);
    setScrubPreviewTime(t);
    setCurrentTime(t);
  };

  const handleScrubPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    const t = computeTimeFromPointer(e.clientX, e.clientY);
    setScrubPreviewTime(t);
    setCurrentTime(t);
  };

  const handleScrubPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    const t = computeTimeFromPointer(e.clientX, e.clientY);
    setIsScrubbing(false);
    setScrubPreviewTime(null);
    if (videoRef.current) {
      videoRef.current.currentTime = t;
    }
    setCurrentTime(t);
    scheduleHideControls();
  };

  const displayTime = isScrubbing && scrubPreviewTime !== null ? scrubPreviewTime : currentTime;
  const playedPct = duration > 0 ? Math.min(100, (displayTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  const videoTrack = probe?.media.videoTracks[0];
  const audioTrack = probe?.media.audioTracks[0];
  const activeLoopLabel =
    loopMode === 'file'
      ? '单文件循环'
      : loopMode === 'ab' && abSegments.length > 0
        ? abSelection === 'all'
          ? 'A-B 全部区间'
          : `A-B 区间 ${abSelection + 1}`
        : null;
  const stageStyle =
    isCssRotated && stageBoxSize
      ? ({
          '--fs-stage-width': `${stageBoxSize.width}px`,
          '--fs-stage-height': `${stageBoxSize.height}px`,
        } as CSSProperties)
      : undefined;

  return (
    <div className={`player-workspace ${sidebarOpen ? 'with-sidebar' : 'cinema-mode'}`}>
      <div className="player-column">
        {/* Video Theater Stage */}
        <div
          ref={stageRef}
          className={`video-stage ${controlsVisible || !isPlaying ? 'hud-visible' : 'hud-hidden'} ${
            isShowingOverlay ? 'has-overlay' : ''
          } ${isPseudoFullscreen ? 'pseudo-fullscreen' : ''} ${
            isCssRotated ? 'rotated-landscape' : ''
          }`}
          style={stageStyle}
          onMouseMove={() => scheduleHideControls()}
          onMouseLeave={() => {
            if (isPlaying && !showSpeedMenu && !showSubMenu && !showLoopMenu) {
              setControlsVisible(false);
            }
          }}
          onClick={handleSurfaceClick}
        >
          {probeLoading || !isProbeCurrent ? (
            <div className="stage-placeholder">
              <div className="spinner" />
              <p>正在探测视频轨道与编解码...</p>
            </div>
          ) : probeError ? (
            <div className="player-overlay-card">
              <h3>无法加载视频</h3>
              <p className="muted-text">{probeError}</p>
              <div className="overlay-actions">
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => onBackToBrowser(rootId, parentDir)}
                >
                  返回文件选择
                </button>
              </div>
            </div>
          ) : plan && plan.mode === 'unsupported-deferred' && !forceNative ? (
            <div className="player-overlay-card">
              <span className="pill pill-unsupported-deferred">{plan.label}</span>
              <h3>当前浏览器无法直接硬解该视频</h3>
              <p className="muted-text">{plan.summary}</p>
              <div className="overlay-meta mono">
                <span>容器：{probe?.file.container}</span>
                {plan.detectedVideoCodec && <span>视频：{plan.detectedVideoCodec}</span>}
                {plan.detectedAudioCodec && <span>音频：{plan.detectedAudioCodec}</span>}
              </div>
              <div className="overlay-actions">
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => setForceNative(true)}
                >
                  仍然尝试原生播放
                </button>
                <button type="button" className="secondary-btn" onClick={onOpenInfo}>
                  查看浏览器支持矩阵
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => onBackToBrowser(rootId, parentDir)}
                >
                  选择其他文件
                </button>
              </div>
            </div>
          ) : (
            <div className="video-stage-inner">
              <video
                key={`${fileKey}:${effectiveCompat}`}
                ref={videoRef}
                className={`video-element ${mediaError ? 'hidden-on-error' : ''}`}
                src={streamUrl}
                playsInline
                preload="metadata"
                autoPlay
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  if (v !== videoRef.current) return;
                  setDuration(Number.isFinite(v.duration) ? v.duration : 0);
                  if (v.videoWidth > 0 && v.videoHeight > 0) {
                    setVideoSize({ width: v.videoWidth, height: v.videoHeight });
                  }
                  if (v.playbackRate !== playbackRate) v.playbackRate = playbackRate;
                  if (v.volume !== volume) v.volume = volume;
                  if (v.muted !== muted) v.muted = muted;
                }}
                onResize={(e) => {
                  const v = e.currentTarget;
                  if (v !== videoRef.current) return;
                  if (v.videoWidth > 0 && v.videoHeight > 0) {
                    setVideoSize({ width: v.videoWidth, height: v.videoHeight });
                  }
                }}
                onPlay={(e) => {
                  if (e.currentTarget !== videoRef.current) return;
                  setIsPlaying(true);
                  setMediaError(null);
                  scheduleHideControls();
                }}
                onPause={(e) => {
                  if (e.currentTarget !== videoRef.current) return;
                  setIsPlaying(false);
                  setControlsVisible(true);
                }}
                onWaiting={(e) => {
                  if (e.currentTarget !== videoRef.current) return;
                  setIsBuffering(true);
                }}
                onPlaying={(e) => {
                  if (e.currentTarget !== videoRef.current) return;
                  setIsBuffering(false);
                }}
                onCanPlay={(e) => {
                  if (e.currentTarget !== videoRef.current) return;
                  setIsBuffering(false);
                }}
                onTimeUpdate={(e) => {
                  if (isScrubbing || e.currentTarget !== videoRef.current) return;
                  setCurrentTime(e.currentTarget.currentTime);
                }}
                onProgress={(e) => {
                  const v = e.currentTarget;
                  if (v !== videoRef.current) return;
                  if (v.buffered.length > 0) {
                    setBufferedEnd(v.buffered.end(v.buffered.length - 1));
                  }
                }}
                onEnded={(e) => {
                  if (e.currentTarget !== videoRef.current) return;
                  if (loopMode === 'file') {
                    restartPlayback(0);
                    return;
                  }
                  if (loopMode === 'ab' && abSegments.length > 0) {
                    const target = resolveAbLoopTarget(
                      Number.isFinite(e.currentTarget.duration)
                        ? e.currentTarget.duration
                        : e.currentTarget.currentTime,
                      abSegments,
                      abSelection,
                    );
                    if (target !== null) {
                      restartPlayback(target);
                      return;
                    }
                  }
                  setIsPlaying(false);
                  setControlsVisible(true);
                  if (autoPlayNext && nextSibling) {
                    onSelectVideo(rootId, nextSibling.path);
                  }
                }}
                onError={(e) => {
                  const v = e.currentTarget;
                  if (v !== videoRef.current || !v.getAttribute('src')) return;
                  const err = v.error;
                  setIsBuffering(false);
                  setIsPlaying(false);
                  setControlsVisible(true);
                  const codeMap: Record<number, string> = {
                    1: '播放被中止',
                    2: '网络传输错误：请检查连接、反向代理，或重新登录 DSH 后刷新页面',
                    3: '视频解码错误：该视频的编码规格可能超出当前浏览器硬解能力',
                    4: '当前浏览器不支持该媒体格式或编解码器（若刚重新登录 DSH，请刷新页面）',
                  };
                  setMediaError(codeMap[err?.code ?? 4] ?? '媒体播放失败');
                }}
              >
                {activeSubUrl && (
                  <track
                    key={activeSubUrl}
                    kind="subtitles"
                    src={activeSubUrl}
                    label="Subtitles"
                    default
                  />
                )}
              </video>

              {/* Buffering spinner */}
              {isBuffering && !mediaError && (
                <div className="stage-buffering" aria-hidden="true">
                  <div className="spinner" />
                </div>
              )}

              {/* Center Play Button when paused (great for mobile when autoplay is blocked) */}
              {!isPlaying && !isBuffering && !mediaError && (
                <button
                  type="button"
                  className="center-play-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePlay();
                  }}
                  aria-label="Play video"
                >
                  <PlayIcon size={34} />
                </button>
              )}

              {/* Double-tap seek visual indicator */}
              {tapSeekFlash && (
                <div className={`tap-flash ${tapSeekFlash}`} aria-hidden="true">
                  {tapSeekFlash === 'left' ? '« -10s' : '+10s »'}
                </div>
              )}

              {/* OSD Feedback Toast */}
              {osdMessage && <div className="player-osd mono">{osdMessage}</div>}

              {/* Runtime playback error recovery card */}
              {mediaError && (
                <div className="player-overlay-card">
                  <span className="pill pill-unsupported-deferred">播放失败</span>
                  <h3>{mediaError}</h3>
                  <div className="overlay-meta mono">
                    <span>容器：{probe?.file.container}</span>
                    {videoTrack && (
                      <span>
                        视频：{videoTrack.codecName} ({videoTrack.codecString})
                      </span>
                    )}
                    {audioTrack && (
                      <span>
                        音频：{audioTrack.codecName} ({audioTrack.codecString})
                      </span>
                    )}
                  </div>
                  <div className="overlay-actions">
                    {probe?.media.hev1Patchable && effectiveCompat !== 'hvc1' && (
                      <button
                        type="button"
                        className="primary-btn"
                        onClick={() => {
                          setMediaError(null);
                          setCompatOverride('hvc1');
                        }}
                      >
                        启用 HEV1→HVC1 兼容模式重试
                      </button>
                    )}
                    <button type="button" className="secondary-btn" onClick={onOpenInfo}>
                      查看解码信息
                    </button>
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => onBackToBrowser(rootId, parentDir)}
                    >
                      选择其他文件
                    </button>
                  </div>
                </div>
              )}

              {/* Custom HUD Overlay (hidden while error card is shown so controls never overlap it) */}
              {!mediaError && (
              <div className="player-hud">
                {/* Top HUD Bar */}
                <div className="hud-top">
                  <button
                    type="button"
                    className="hud-btn"
                    onClick={() => onBackToBrowser(rootId, parentDir)}
                    title="返回文件选择页"
                    aria-label="Back to file browser"
                  >
                    <ChevronLeftIcon size={20} />
                    <span className="hud-btn-label">文件</span>
                  </button>

                  <div className="hud-title-wrap">
                    <div className="hud-title truncate">{probe?.file.name}</div>
                    <div className="hud-subtitle mono">
                      {videoTrack && <span>{videoTrack.codecName}</span>}
                      {probe?.media.width && probe?.media.height && (
                        <span>
                          {probe.media.width}×{probe.media.height}
                        </span>
                      )}
                      {effectiveCompat === 'hvc1' && <span>HEV1→HVC1</span>}
                    </div>
                  </div>

                  <div className="hud-top-actions">
                    {/* Loop Menu */}
                    <div className="popover-anchor">
                      <button
                        type="button"
                        className={`hud-btn ${loopMode !== 'off' ? 'accent' : ''}`}
                        onClick={() => {
                          setShowLoopMenu((v) => !v);
                          setShowSpeedMenu(false);
                          setShowSubMenu(false);
                        }}
                        title={activeLoopLabel ? `循环播放：${activeLoopLabel}` : '循环播放'}
                        aria-label="循环播放"
                        aria-haspopup="menu"
                        aria-expanded={showLoopMenu}
                      >
                        <RepeatIcon size={18} />
                      </button>
                      {showLoopMenu && (
                        <div className="hud-popover wide drop-down loop-popover">
                          <div className="popover-heading">循环播放</div>
                          <button
                            type="button"
                            className={`popover-item ${loopMode === 'off' ? 'active' : ''}`}
                            onClick={() => handleLoopChoice('off')}
                          >
                            <span>不循环</span>
                          </button>
                          <button
                            type="button"
                            className={`popover-item ${loopMode === 'file' ? 'active' : ''}`}
                            onClick={() => handleLoopChoice('file')}
                          >
                            <span>单文件循环</span>
                          </button>

                          {abSegments.length > 0 ? (
                            <>
                              <div className="popover-heading">A-B 区间</div>
                              <button
                                type="button"
                                className={`popover-item ${
                                  loopMode === 'ab' && abSelection === 'all' ? 'active' : ''
                                }`}
                                onClick={() => handleLoopChoice('all')}
                              >
                                <span>A-B 所有区间循环</span>
                                <span className="mono muted-text">{abSegments.length} 段</span>
                              </button>
                              {abSegments.map((segment, index) => (
                                <button
                                  key={`${index}-${segment.start}-${segment.end}`}
                                  type="button"
                                  className={`popover-item ${
                                    loopMode === 'ab' && abSelection === index ? 'active' : ''
                                  }`}
                                  onClick={() => handleLoopChoice(index)}
                                >
                                  <span>区间 {index + 1}</span>
                                  <span className="mono muted-text">
                                    {formatDuration(segment.start)}–
                                    {formatDuration(segment.end)}
                                  </span>
                                </button>
                              ))}
                            </>
                          ) : (
                            <div className="popover-hint">
                              同目录未找到 {abLoopSidecarName ?? '*.abloop.json'}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      className="hud-btn"
                      onClick={onOpenInfo}
                      title="媒体与编解码信息 (I)"
                      aria-label="Media info"
                    >
                      <InfoIcon size={18} />
                    </button>
                    <button
                      type="button"
                      className="hud-btn desktop-only"
                      onClick={() => {
                        if (isPseudoFullscreen || getFullscreenElement()) {
                          void toggleFullscreen();
                        }
                        setSidebarOpen((v) => !v);
                      }}
                      title="展开/收起播放列表 (B)"
                      aria-label="Toggle playlist sidebar"
                    >
                      <SidebarIcon size={18} />
                    </button>
                  </div>
                </div>

                {/* Bottom HUD Bar */}
                <div className="hud-bottom">
                  {/* Scrub Bar */}
                  <div
                    ref={scrubRef}
                    className={`scrub-track ${isScrubbing ? 'scrubbing' : ''}`}
                    role="slider"
                    aria-label="Seek timeline"
                    aria-valuemin={0}
                    aria-valuemax={Math.round(duration)}
                    aria-valuenow={Math.round(displayTime)}
                    onPointerDown={handleScrubPointerDown}
                    onPointerMove={handleScrubPointerMove}
                    onPointerUp={handleScrubPointerUp}
                    onPointerCancel={handleScrubPointerUp}
                  >
                    <div className="scrub-rail">
                      <div className="scrub-buffered" style={{ width: `${bufferedPct}%` }} />
                      <div className="scrub-played" style={{ width: `${playedPct}%` }} />
                      {duration > 0 &&
                        abSegments.map((segment, index) => {
                          const left = (segment.start / duration) * 100;
                          const rawWidth = ((segment.end - segment.start) / duration) * 100;
                          const width = Math.min(
                            Math.max(0, 100 - left),
                            Math.max(0.35, rawWidth),
                          );
                          const selected =
                            loopMode === 'ab' &&
                            (abSelection === 'all' || abSelection === index);
                          return (
                            <div
                              key={`${index}-${segment.start}-${segment.end}`}
                              className={`scrub-ab-range ${selected ? 'selected' : ''}`}
                              style={{ left: `${left}%`, width: `${width}%` }}
                              title={`A-B 区间 ${index + 1}：${formatDuration(
                                segment.start,
                              )} – ${formatDuration(segment.end)}`}
                            />
                          );
                        })}
                      <div className="scrub-thumb" style={{ left: `${playedPct}%` }} />
                    </div>
                  </div>

                  {/* Control Buttons Row */}
                  <div className="hud-controls">
                    <div className="hud-group">
                      <button
                        type="button"
                        className="hud-btn primary-play"
                        onClick={togglePlay}
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                      >
                        {isPlaying ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
                      </button>

                      {prevSibling && (
                        <button
                          type="button"
                          className="hud-btn desktop-only"
                          onClick={() => onSelectVideo(rootId, prevSibling.path)}
                          title={`上一个：${prevSibling.name}`}
                          aria-label="Previous video"
                        >
                          <SkipPrevIcon size={18} />
                        </button>
                      )}

                      <button
                        type="button"
                        className="hud-btn"
                        onClick={() => seekBy(-10)}
                        title="后退 10 秒 (J)"
                        aria-label="Seek back 10 seconds"
                      >
                        <SeekBack10Icon size={19} />
                      </button>

                      <button
                        type="button"
                        className="hud-btn"
                        onClick={() => seekBy(10)}
                        title="快进 10 秒 (L)"
                        aria-label="Seek forward 10 seconds"
                      >
                        <SeekForward10Icon size={19} />
                      </button>

                      {nextSibling && (
                        <button
                          type="button"
                          className="hud-btn desktop-only"
                          onClick={() => onSelectVideo(rootId, nextSibling.path)}
                          title={`下一个：${nextSibling.name}`}
                          aria-label="Next video"
                        >
                          <SkipNextIcon size={18} />
                        </button>
                      )}

                      <div className="volume-cluster desktop-only">
                        <button
                          type="button"
                          className="hud-btn"
                          onClick={toggleMute}
                          title="静音 (M)"
                          aria-label="Toggle mute"
                        >
                          {muted || volume === 0 ? (
                            <VolumeMuteIcon size={19} />
                          ) : (
                            <VolumeHighIcon size={19} />
                          )}
                        </button>
                        <input
                          type="range"
                          className="volume-slider"
                          min={0}
                          max={1}
                          step={0.02}
                          value={muted ? 0 : volume}
                          onChange={(e) => changeVolume(Number(e.target.value))}
                          aria-label="Volume"
                        />
                      </div>

                      <span className="time-readout mono">
                        {formatDuration(displayTime)} / {formatDuration(duration)}
                      </span>
                    </div>

                    <div className="hud-group">
                      {/* Speed Menu */}
                      <div className="popover-anchor">
                        <button
                          type="button"
                          className="hud-btn speed-btn mono"
                          onClick={() => {
                            setShowSpeedMenu((v) => !v);
                            setShowSubMenu(false);
                            setShowLoopMenu(false);
                          }}
                          title="播放倍速 ([ / ])"
                        >
                          {playbackRate}x
                        </button>
                        {showSpeedMenu && (
                          <div className="hud-popover speed-popover">
                            {PLAYBACK_RATES.map((rate) => (
                              <button
                                key={rate}
                                type="button"
                                className={`popover-item mono ${rate === playbackRate ? 'active' : ''}`}
                                onClick={() => changeRate(rate)}
                              >
                                {rate}x
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Subtitles Menu */}
                      {probe && probe.subtitles.length > 0 && (
                        <div className="popover-anchor">
                          <button
                            type="button"
                            className={`hud-btn ${activeSubtitlePath ? 'accent' : ''}`}
                            onClick={() => {
                              setShowSubMenu((v) => !v);
                              setShowSpeedMenu(false);
                              setShowLoopMenu(false);
                            }}
                            title="字幕轨道"
                            aria-label="Subtitles"
                          >
                            <SubtitlesIcon size={19} />
                          </button>
                          {showSubMenu && (
                            <div className="hud-popover wide">
                              <button
                                type="button"
                                className={`popover-item ${activeSubtitlePath === null ? 'active' : ''}`}
                                onClick={() => {
                                  setActiveSubtitlePath(null);
                                  setShowSubMenu(false);
                                }}
                              >
                                关闭字幕
                              </button>
                              {probe.subtitles.map((sub) => (
                                <button
                                  key={sub.path}
                                  type="button"
                                  className={`popover-item ${
                                    activeSubtitlePath === sub.path ? 'active' : ''
                                  }`}
                                  onClick={() => {
                                    setActiveSubtitlePath(sub.path);
                                    setShowSubMenu(false);
                                  }}
                                >
                                  <span className="truncate">{sub.label}</span>
                                  <span className="mono muted-text">{sub.ext}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {typeof document !== 'undefined' && document.pictureInPictureEnabled && (
                        <button
                          type="button"
                          className="hud-btn desktop-only"
                          onClick={() => void togglePip()}
                          title="画中画 (P)"
                          aria-label="Picture in Picture"
                        >
                          <PipIcon size={18} />
                        </button>
                      )}

                      <button
                        type="button"
                        className="hud-btn"
                        onClick={() => void toggleFullscreen()}
                        title="全屏 (F)"
                        aria-label="Toggle fullscreen"
                      >
                        {isFullscreen ? <ExitFullscreenIcon size={19} /> : <FullscreenIcon size={19} />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
              )}
            </div>
          )}
        </div>

        {/* Now Playing Meta Strip (visible on both desktop & mobile below stage) */}
        {probe && (
          <div className="now-playing-bar">
            <div className="now-playing-info">
              <h1 className="now-playing-title">{probe.file.name}</h1>
              <div className="now-playing-pills mono">
                <span className="meta-pill">{probe.file.container}</span>
                {videoTrack && (
                  <span className={`meta-pill codec-${videoTrack.codecName.toLowerCase().replace('.', '')}`}>
                    {videoTrack.codecName}
                    {videoTrack.bitDepth && videoTrack.bitDepth > 8 ? ` ${videoTrack.bitDepth}b` : ''}
                  </span>
                )}
                {audioTrack && <span className="meta-pill">{audioTrack.codecName}</span>}
                {probe.media.width && probe.media.height && (
                  <span className="meta-pill">
                    {probe.media.width}×{probe.media.height}
                  </span>
                )}
                <span className="meta-pill">{formatBytes(probe.file.size)}</span>
                {abSegments.length > 0 && loopMode !== 'ab' && (
                  <span
                    className="meta-pill"
                    title={`同目录发现 ${abLoopSidecarName ?? 'A-B 区间文件'}，可在循环菜单中开启`}
                  >
                    A-B ×{abSegments.length}
                  </span>
                )}
                {activeLoopLabel && <span className="meta-pill loop-active">{activeLoopLabel}</span>}
                {plan && (
                  <span className={`pill pill-${effectiveCompat === 'hvc1' ? 'native-hev1-compat' : plan.mode}`}>
                    {effectiveCompat === 'hvc1' ? 'HEV1→HVC1 兼容直出' : plan.label}
                  </span>
                )}
              </div>
              {plan?.audioWarning && <p className="audio-warning">{plan.audioWarning}</p>}
            </div>

            <div className="now-playing-actions">
              <button type="button" className="secondary-btn" onClick={onOpenInfo}>
                <InfoIcon size={16} />
                <span>编码详情</span>
              </button>
              <button
                type="button"
                className="primary-btn"
                onClick={() => onBackToBrowser(rootId, parentDir)}
              >
                <FolderIcon size={16} />
                <span>选择文件</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Sibling Playlist Panel (Right drawer on desktop, stacked section on mobile) */}
      {probe && (
        <aside className={`playlist-panel ${sidebarOpen ? 'open' : 'collapsed'}`}>
          <div className="playlist-header">
            <div>
              <h2>同目录视频</h2>
              <span className="mono muted-text">
                {siblingIndex + 1} / {probe.siblings.length}
              </span>
            </div>
            <label className="auto-next-toggle">
              <input
                type="checkbox"
                checked={autoPlayNext}
                onChange={(e) => handleAutoPlayNextChange(e.target.checked)}
              />
              <span>自动连播</span>
            </label>
          </div>

          <div className="playlist-items">
            {probe.siblings.map((item) => {
              const isCurrent = item.path === probe.file.path;
              return (
                <button
                  key={item.path}
                  type="button"
                  className={`playlist-item ${isCurrent ? 'current' : ''}`}
                  onClick={() => onSelectVideo(rootId, item.path)}
                >
                  <div className="playlist-item-icon">
                    {isCurrent ? <PlayIcon size={14} /> : <FilmIcon size={16} />}
                  </div>
                  <div className="playlist-item-body">
                    <span className="playlist-item-name">{item.name}</span>
                    <span className="playlist-item-meta mono">
                      {item.container} · {formatBytes(item.size)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      )}
    </div>
  );
}
