export interface AbLoopSegment {
  start: number;
  end: number;
}

export interface AbLoopData {
  version: number;
  loops: AbLoopSegment[];
}

const SUPPORTED_VERSION = 1;
const MAX_AB_LOOPS = 500;

/**
 * Parses a `<video stem>.abloop.json` payload.
 *
 * Invalid entries are skipped instead of rejecting the whole file so a single
 * bad range never hides the remaining usable A-B loops. Segments are sorted by
 * start time, which is also the playback order used for "all loops" mode.
 */
export function parseAbLoopJson(text: string): AbLoopData | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }

  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (record.version !== SUPPORTED_VERSION) return null;
  if (!Array.isArray(record.loops)) return null;

  const loops: AbLoopSegment[] = [];
  for (const item of record.loops) {
    if (loops.length >= MAX_AB_LOOPS) break;
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
    const { start, end } = item as { start?: unknown; end?: unknown };
    if (typeof start !== 'number' || typeof end !== 'number') continue;
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    if (start < 0 || end <= start) continue;
    loops.push({ start, end });
  }

  if (loops.length === 0) return null;
  loops.sort((a, b) => a.start - b.start || a.end - b.end);
  return { version: SUPPORTED_VERSION, loops };
}
