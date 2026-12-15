import type { AbLoopSegment } from '../types/api';

/** `'all'` cycles through every range in order; a number loops one range. */
export type AbLoopSelection = 'all' | number;

/**
 * Validates and normalizes loop ranges for the loaded media duration.
 * Ranges are sorted by start time, which defines the "all loops" playback order.
 */
export function normalizeAbLoops(
  loops: readonly AbLoopSegment[] | null | undefined,
  duration = 0,
): AbLoopSegment[] {
  if (!loops) return [];
  const normalized: AbLoopSegment[] = [];
  const clampToDuration = Number.isFinite(duration) && duration > 0;

  for (const loop of loops) {
    if (!Number.isFinite(loop.start) || !Number.isFinite(loop.end)) continue;
    const start = Math.max(0, loop.start);
    const end = clampToDuration ? Math.min(loop.end, duration) : loop.end;
    if (end <= start) continue;
    normalized.push({ start, end });
  }

  normalized.sort((a, b) => a.start - b.start || a.end - b.end);
  return normalized;
}

/**
 * Returns the seek target required to stay inside the active A-B loop(s), or
 * `null` when the current time is already inside the allowed playback path.
 *
 * - Single selection: always loops back to that range's start when leaving it.
 * - All selection: advancing past a range jumps to the next range's start, and
 *   the last range wraps back to the first. Time before the first range or in a
 *   gap between ranges is pulled forward to the next range's start.
 */
export function resolveAbLoopTarget(
  currentTime: number,
  segments: readonly AbLoopSegment[],
  selection: AbLoopSelection,
): number | null {
  if (segments.length === 0 || !Number.isFinite(currentTime)) return null;

  if (selection !== 'all') {
    const segment = segments[selection];
    if (!segment) return null;
    if (currentTime < segment.start || currentTime >= segment.end) return segment.start;
    return null;
  }

  let activeIndex = -1;
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]!;
    if (currentTime >= segment.start) activeIndex = index;
    else break;
  }

  if (activeIndex === -1) return segments[0]!.start;
  const active = segments[activeIndex]!;
  if (currentTime < active.end) return null;
  return segments[(activeIndex + 1) % segments.length]!.start;
}
