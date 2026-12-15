import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { ServerConfig } from './config.js';
import { browseDirectory, findSiblingMedia } from './fs/browser.js';
import { classifyFile } from './fs/mediaTypes.js';
import { PathAccessError, RootRegistry } from './fs/roots.js';
import { getServerCapabilities } from './media/capabilities.js';
import { probeMediaFile, type MediaProbeResult } from './media/mp4Probe.js';
import { streamMediaFile } from './media/stream.js';
import { readSubtitleAsVtt } from './media/subtitle.js';

interface CachedProbe {
  key: string;
  result: MediaProbeResult;
}

const MAX_PROBE_CACHE = 128;

function getQueryString(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return '';
}

export function createApp(config: ServerConfig): {
  app: express.Express;
  registry: RootRegistry;
} {
  const app = express();
  const registry = new RootRegistry(config);
  const probeCache = new Map<string, CachedProbe>();

  app.set('trust proxy', true);
  app.disable('x-powered-by');

  const getCachedProbe = async (
    filePath: string,
    ext: string,
    size: number,
    mtimeMs: number,
  ): Promise<MediaProbeResult> => {
    const key = `${filePath}:${size}:${Math.floor(mtimeMs)}`;
    const cached = probeCache.get(filePath);
    if (cached && cached.key === key) {
      return cached.result;
    }
    const result = await probeMediaFile(filePath, ext);
    if (probeCache.size >= MAX_PROBE_CACHE) {
      const oldestKey = probeCache.keys().next().value;
      if (oldestKey) probeCache.delete(oldestKey);
    }
    probeCache.set(filePath, { key, result });
    return result;
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/capabilities', async (_req, res, next) => {
    try {
      const caps = await getServerCapabilities();
      res.json(caps);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/roots', async (req, res, next) => {
    try {
      const forceRefresh = getQueryString(req.query.refresh) === '1';
      const data = await registry.getPublicRootsAndShortcuts(forceRefresh);
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/browse', async (req, res, next) => {
    try {
      const rootId = getQueryString(req.query.root) || 'home';
      const relPath = getQueryString(req.query.path);
      const showHidden = getQueryString(req.query.showHidden) === '1';
      const videosOnly = getQueryString(req.query.videosOnly) === '1';

      const result = await browseDirectory(registry, rootId, relPath, {
        showHidden,
        videosOnly,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/probe', async (req, res, next) => {
    try {
      const rootId = getQueryString(req.query.root) || 'home';
      const relPath = getQueryString(req.query.path);
      if (!relPath) {
        throw new PathAccessError(400, 'MISSING_PATH', 'Query parameter "path" is required');
      }

      const resolved = await registry.resolveSafePath(rootId, relPath);
      if (!resolved.stat.isFile()) {
        throw new PathAccessError(400, 'NOT_A_FILE', 'Requested path is not a file');
      }

      const fileName = path.posix.basename(resolved.relativePath);
      const media = classifyFile(fileName);
      const [probe, siblingInfo] = await Promise.all([
        getCachedProbe(resolved.realPath, media.ext, resolved.stat.size, resolved.stat.mtimeMs),
        findSiblingMedia(registry, rootId, resolved.relativePath),
      ]);

      res.json({
        file: {
          rootId: resolved.root.id,
          rootName: resolved.root.name,
          name: fileName,
          path: resolved.relativePath,
          size: resolved.stat.size,
          mtimeMs: resolved.stat.mtimeMs,
          ext: media.ext,
          mime: media.mime,
          container: media.container,
          browserNativeContainer: media.browserNativeContainer,
        },
        media: {
          probed: probe.probed,
          format: probe.format,
          majorBrand: probe.majorBrand,
          durationSeconds: probe.durationSeconds,
          width: probe.width,
          height: probe.height,
          fastStart: probe.fastStart,
          videoTracks: probe.videoTracks,
          audioTracks: probe.audioTracks,
          hev1Patchable: probe.hev1PatchOffsets.length > 0,
          hev1PatchCount: probe.hev1PatchOffsets.length,
        },
        siblings: siblingInfo.siblings,
        subtitles: siblingInfo.subtitles,
        abLoop: siblingInfo.abLoop,
      });
    } catch (err) {
      next(err);
    }
  });

  const handleStream = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rootId = getQueryString(req.query.root) || 'home';
      const relPath = getQueryString(req.query.path);
      const compat = getQueryString(req.query.compat);
      if (!relPath) {
        throw new PathAccessError(400, 'MISSING_PATH', 'Query parameter "path" is required');
      }

      const resolved = await registry.resolveSafePath(rootId, relPath);
      if (!resolved.stat.isFile()) {
        throw new PathAccessError(400, 'NOT_A_FILE', 'Requested path is not a file');
      }

      const fileName = path.posix.basename(resolved.relativePath);
      const media = classifyFile(fileName);
      if (media.kind !== 'video') {
        throw new PathAccessError(403, 'NOT_MEDIA_FILE', 'Only video files can be streamed');
      }

      let patchOffsets: number[] = [];
      if (compat === 'hvc1') {
        const probe = await getCachedProbe(
          resolved.realPath,
          media.ext,
          resolved.stat.size,
          resolved.stat.mtimeMs,
        );
        patchOffsets = probe.hev1PatchOffsets;
      }

      streamMediaFile(req, res, {
        filePath: resolved.realPath,
        fileSize: resolved.stat.size,
        mtimeMs: resolved.stat.mtimeMs,
        mimeType: media.mime,
        patchOffsets,
        cacheMaxAgeSeconds: config.mediaCacheSeconds,
      });
    } catch (err) {
      next(err);
    }
  };

  app.get('/api/stream', handleStream);
  app.head('/api/stream', handleStream);

  app.get('/api/subtitle', async (req, res, next) => {
    try {
      const rootId = getQueryString(req.query.root) || 'home';
      const relPath = getQueryString(req.query.path);
      if (!relPath) {
        throw new PathAccessError(400, 'MISSING_PATH', 'Query parameter "path" is required');
      }

      const resolved = await registry.resolveSafePath(rootId, relPath);
      if (!resolved.stat.isFile()) {
        throw new PathAccessError(400, 'NOT_A_FILE', 'Requested path is not a file');
      }

      const fileName = path.posix.basename(resolved.relativePath);
      const media = classifyFile(fileName);
      if (media.kind !== 'subtitle') {
        throw new PathAccessError(403, 'NOT_SUBTITLE_FILE', 'Only .vtt and .srt files are supported');
      }

      const vtt = await readSubtitleAsVtt(resolved.realPath, media.ext);
      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.send(vtt);
    } catch (err) {
      next(err);
    }
  });

  // Serve built web frontend if dist/web exists
  if (fs.existsSync(config.staticDir)) {
    app.use(
      express.static(config.staticDir, {
        index: 'index.html',
        maxAge: '1h',
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );

    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(config.staticDir, 'index.html'));
    });
  }

  // Centralized API error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof PathAccessError) {
      res.status(err.statusCode).json({ error: err.code, message: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: 'INTERNAL_ERROR', message });
  });

  return { app, registry };
}
