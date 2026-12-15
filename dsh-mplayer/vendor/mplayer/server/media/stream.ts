import fs from 'node:fs';
import { Transform } from 'node:stream';
import type { Request, Response } from 'express';

export interface ByteRange {
  start: number;
  end: number;
}

const HVC1_BYTES = Buffer.from('hvc1', 'ascii');
const HEV1_BYTES = Buffer.from('hev1', 'ascii');

/**
 * Parses a single HTTP Range header (`bytes=start-end`, `bytes=start-`, `bytes=-suffix`).
 * Returns `'invalid'` when malformed or unsatisfiable, or `null` if no Range header was present.
 */
export function parseSingleRange(
  rangeHeader: string | undefined,
  fileSize: number,
): ByteRange | null | 'invalid' {
  if (!rangeHeader) return null;
  const trimmed = rangeHeader.trim();
  if (!trimmed.toLowerCase().startsWith('bytes=')) return 'invalid';

  const firstSpec = trimmed.slice(6).split(',')[0]?.trim();
  if (!firstSpec) return 'invalid';

  const dashIdx = firstSpec.indexOf('-');
  if (dashIdx === -1) return 'invalid';

  const startPart = firstSpec.slice(0, dashIdx).trim();
  const endPart = firstSpec.slice(dashIdx + 1).trim();

  if (fileSize <= 0) return 'invalid';

  if (startPart === '' && endPart !== '') {
    // Suffix range: bytes=-N
    const suffixLen = Number(endPart);
    if (!Number.isInteger(suffixLen) || suffixLen <= 0) return 'invalid';
    const start = Math.max(0, fileSize - suffixLen);
    return { start, end: fileSize - 1 };
  }

  const start = Number(startPart);
  if (!Number.isInteger(start) || start < 0 || start >= fileSize) {
    return 'invalid';
  }

  if (endPart === '') {
    return { start, end: fileSize - 1 };
  }

  const end = Number(endPart);
  if (!Number.isInteger(end) || end < start) {
    return 'invalid';
  }

  return { start, end: Math.min(end, fileSize - 1) };
}

/**
 * Losslessly replaces exact 4-byte `hev1` sample-entry FourCC sequences with `hvc1`
 * at known file byte offsets during streaming without altering total byte length or offsets.
 */
export function applyHev1PatchToChunk(
  chunk: Buffer,
  chunkFileStart: number,
  patchOffsets: readonly number[],
): Buffer {
  if (patchOffsets.length === 0 || chunk.length === 0) return chunk;

  const chunkFileEnd = chunkFileStart + chunk.length;
  let out: Buffer | null = null;

  for (const patchOffset of patchOffsets) {
    const patchEnd = patchOffset + 4;
    if (patchEnd <= chunkFileStart || patchOffset >= chunkFileEnd) continue;

    if (!out) {
      out = Buffer.from(chunk);
    }

    const overlapStart = Math.max(chunkFileStart, patchOffset);
    const overlapEnd = Math.min(chunkFileEnd, patchEnd);
    for (let filePos = overlapStart; filePos < overlapEnd; filePos += 1) {
      const chunkIdx = filePos - chunkFileStart;
      const fourccIdx = filePos - patchOffset;
      // Only patch when the source byte matches expected "hev1" character.
      if (out[chunkIdx] === HEV1_BYTES[fourccIdx]) {
        out[chunkIdx] = HVC1_BYTES[fourccIdx]!;
      }
    }
  }

  return out ?? chunk;
}

export function createHev1PatchTransform(
  streamStartOffset: number,
  patchOffsets: readonly number[],
): Transform {
  let cursor = streamStartOffset;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      const patched = applyHev1PatchToChunk(chunk, cursor, patchOffsets);
      cursor += chunk.length;
      callback(null, patched);
    },
  });
}

/**
 * Validates an HTTP `If-Range` header against the resource's strong ETag or Last-Modified time.
 * Per RFC 9110 §13.1.5, weak ETags never satisfy `If-Range`.
 */
export function isIfRangeSatisfied(
  ifRangeHeader: string | undefined,
  strongEtag: string,
  mtimeMs: number,
): boolean {
  if (!ifRangeHeader) return true;
  const trimmed = ifRangeHeader.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('W/')) return false;
  if (trimmed.startsWith('"')) {
    return trimmed === strongEtag;
  }
  const headerDateMs = Date.parse(trimmed);
  if (!Number.isFinite(headerDateMs)) return false;
  const resourceSecMs = Math.floor(mtimeMs / 1000) * 1000;
  return headerDateMs >= resourceSecMs;
}

export function streamMediaFile(
  req: Request,
  res: Response,
  options: {
    filePath: string;
    fileSize: number;
    mtimeMs: number;
    mimeType: string;
    patchOffsets?: readonly number[];
    /** Freshness lifetime advertised to browsers; defaults to one hour. */
    cacheMaxAgeSeconds?: number;
  },
): void {
  const {
    filePath,
    fileSize,
    mtimeMs,
    mimeType,
    patchOffsets = [],
    cacheMaxAgeSeconds = 3600,
  } = options;
  const patchTag = patchOffsets.length > 0 ? '-hvc1' : '';
  // Strong ETag is required for RFC-compliant 206 Partial Content / If-Range validation (iOS AVFoundation).
  const etag = `"${fileSize}-${Math.floor(mtimeMs)}${patchTag}"`;

  res.setHeader('Content-Type', mimeType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('ETag', etag);
  res.setHeader('Last-Modified', new Date(mtimeMs).toUTCString());
  // Allow AVFoundation range caching while preventing reverse proxies from transforming binary media streams.
  res.setHeader(
    'Cache-Control',
    `private, max-age=${Math.max(0, Math.floor(cacheMaxAgeSeconds))}, no-transform`,
  );
  res.setHeader('X-Accel-Buffering', 'no');

  const rangeHeader = req.headers.range;
  const ifRangeHeader =
    typeof req.headers['if-range'] === 'string' ? req.headers['if-range'] : undefined;
  const rangeAllowed = isIfRangeSatisfied(ifRangeHeader, etag, mtimeMs);
  const parsedRange = rangeAllowed ? parseSingleRange(rangeHeader, fileSize) : null;

  if (parsedRange === 'invalid') {
    res.status(416);
    res.setHeader('Content-Range', `bytes */${fileSize}`);
    res.end();
    return;
  }

  let start = 0;
  let end = Math.max(0, fileSize - 1);

  if (parsedRange) {
    start = parsedRange.start;
    end = parsedRange.end;
    const chunkSize = end - start + 1;
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    res.setHeader('Content-Length', String(chunkSize));
  } else {
    res.status(200);
    res.setHeader('Content-Length', String(fileSize));
  }

  if (req.method === 'HEAD' || fileSize === 0) {
    res.end();
    return;
  }

  const readStream = fs.createReadStream(filePath, {
    start,
    end,
    highWaterMark: 256 * 1024,
  });

  const relevantPatches = patchOffsets.filter((offset) => offset + 4 > start && offset <= end);
  const patchTransform =
    relevantPatches.length > 0 ? createHev1PatchTransform(start, relevantPatches) : null;

  const destroyStreams = () => {
    if (!readStream.destroyed) readStream.destroy();
    if (patchTransform && !patchTransform.destroyed) patchTransform.destroy();
  };

  // Use res 'close' (not req 'close', which fires as soon as GET request parsing completes on Node 16+)
  res.on('close', () => {
    if (!res.writableEnded) {
      destroyStreams();
    }
  });

  readStream.on('error', () => {
    if (!res.headersSent) {
      res.status(500).json({ error: 'STREAM_ERROR', message: 'Failed to stream media file' });
    } else {
      res.destroy();
    }
  });

  if (patchTransform) {
    patchTransform.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'STREAM_ERROR', message: 'Failed to stream media file' });
      } else {
        res.destroy();
      }
    });
    readStream.pipe(patchTransform).pipe(res);
  } else {
    readStream.pipe(res);
  }
}
