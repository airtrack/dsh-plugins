export type OrientationLockState = 'idle' | 'locking' | 'locked' | 'failed';

export interface Dimensions {
  width: number;
  height: number;
}

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface CssRotationContext {
  isFullscreen: boolean;
  isPseudoFullscreen: boolean;
  isNativeFullscreen: boolean;
  isMobile: boolean;
  isLandscapeVideo: boolean;
  isViewportPortrait: boolean;
  orientationLockState: OrientationLockState;
  isShowingOverlay: boolean;
}

/**
 * Prefers decoded HTMLVideoElement dimensions (which already apply MP4/MOV rotation metadata)
 * and falls back to server-probed dimensions before video metadata loads.
 */
export function resolveVideoDimensions(
  videoWidth: number | undefined,
  videoHeight: number | undefined,
  probedWidth: number | undefined,
  probedHeight: number | undefined,
): Dimensions {
  if (videoWidth && videoHeight && videoWidth > 0 && videoHeight > 0) {
    return { width: videoWidth, height: videoHeight };
  }
  if (probedWidth && probedHeight && probedWidth > 0 && probedHeight > 0) {
    return { width: probedWidth, height: probedHeight };
  }
  return { width: 0, height: 0 };
}

/**
 * Returns true only when the video is strictly landscape (width > height).
 * Portrait and square videos return false so their fullscreen behavior stays unchanged.
 */
export function isLandscapeVideoDimensions(width: number, height: number): boolean {
  return width > 0 && height > 0 && width > height;
}

/**
 * Detects touch-primary mobile/compact viewports where portrait-to-landscape fullscreen matching applies.
 */
export function isMobileViewport(
  viewportWidth: number,
  viewportHeight: number,
  hasCoarsePointer: boolean,
): boolean {
  if (!hasCoarsePointer) return false;
  const shortEdge = Math.min(viewportWidth, viewportHeight);
  return shortEdge > 0 && shortEdge <= 900;
}

/**
 * Decides whether CSS 90deg clockwise rotation should align a landscape video's long edge
 * with a portrait screen's height when OS-level landscape orientation lock is unavailable.
 */
export function shouldUseCssLandscapeRotation(ctx: CssRotationContext): boolean {
  if (!ctx.isFullscreen || ctx.isShowingOverlay) return false;
  if (!ctx.isLandscapeVideo || !ctx.isViewportPortrait) return false;
  if (ctx.isPseudoFullscreen) return true;
  if (ctx.isNativeFullscreen && ctx.isMobile && ctx.orientationLockState === 'failed') {
    return true;
  }
  return false;
}

/**
 * Computes a clamped [0, 1] horizontal progress ratio along a scrub bar,
 * accounting for 90deg clockwise rotation where visual left-to-right runs top-to-bottom.
 */
export function computeNormalizedAxisProgress(
  clientX: number,
  clientY: number,
  rect: RectLike,
  isRotatedClockwise90: boolean,
): number {
  const span = isRotatedClockwise90 ? rect.height : rect.width;
  if (span <= 0) return 0;
  const offset = isRotatedClockwise90 ? clientY - rect.top : clientX - rect.left;
  return Math.min(1, Math.max(0, offset / span));
}

/**
 * Resolves a double-tap zone ('left' | 'center' | 'right') in the visual coordinate space of the video.
 */
export function resolveTapSeekZone(
  clientX: number,
  clientY: number,
  rect: RectLike,
  isRotatedClockwise90: boolean,
): 'left' | 'center' | 'right' {
  const ratio = computeNormalizedAxisProgress(clientX, clientY, rect, isRotatedClockwise90);
  if (ratio < 0.3) return 'left';
  if (ratio > 0.7) return 'right';
  return 'center';
}
