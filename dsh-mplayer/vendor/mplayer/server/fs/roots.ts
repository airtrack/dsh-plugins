import fs from 'node:fs/promises';
import { constants as fsConstants, type Stats } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ServerConfig } from '../config.js';

export type RootKind = 'home' | 'volume' | 'custom';

export interface RootDescriptor {
  id: string;
  name: string;
  kind: RootKind;
  realPath: string;
  totalBytes?: number;
  freeBytes?: number;
}

export interface PublicRootDescriptor {
  id: string;
  name: string;
  kind: RootKind;
  pathDisplay: string;
  totalBytes?: number;
  freeBytes?: number;
}

export interface ShortcutDescriptor {
  id: string;
  name: string;
  rootId: string;
  path: string;
  icon: 'home' | 'movies' | 'downloads' | 'desktop' | 'videos' | 'drive' | 'folder';
  totalBytes?: number;
  freeBytes?: number;
}

export interface ResolvedSafePath {
  root: RootDescriptor;
  /** Normalized POSIX-style relative path without leading slash ("" for root). */
  relativePath: string;
  /** Canonical filesystem path verified inside allowed roots. */
  realPath: string;
  stat: Stats;
}

export class PathAccessError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'PathAccessError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

async function readDiskSpace(targetPath: string): Promise<{ totalBytes?: number; freeBytes?: number }> {
  try {
    const info = await fs.statfs(targetPath);
    const blockSize = Number(info.bsize);
    const totalBytes = Number(info.blocks) * blockSize;
    const freeBytes = Number(info.bavail) * blockSize;
    if (Number.isFinite(totalBytes) && totalBytes > 0) {
      return { totalBytes, freeBytes: Number.isFinite(freeBytes) ? freeBytes : undefined };
    }
  } catch {
    // statfs may fail on virtual or network mounts; capacity is optional.
  }
  return {};
}

async function isReadableDirectory(dirPath: string): Promise<string | null> {
  try {
    const real = await fs.realpath(dirPath);
    const stat = await fs.stat(real);
    if (!stat.isDirectory()) return null;
    await fs.access(real, fsConstants.R_OK | fsConstants.X_OK);
    return real;
  } catch {
    return null;
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function isSubPath(parentRealPath: string, candidateRealPath: string): boolean {
  const normalizedParent = path.resolve(parentRealPath);
  const normalizedCandidate = path.resolve(candidateRealPath);
  if (normalizedParent === normalizedCandidate) return true;
  const prefix = normalizedParent.endsWith(path.sep)
    ? normalizedParent
    : normalizedParent + path.sep;
  return normalizedCandidate.startsWith(prefix);
}

function slugifyId(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'vol'
  );
}

const MACOS_SYSTEM_VOLUMES = new Set(['Recovery', 'Preboot', 'VM', 'Update']);

async function discoverOsVolumes(
  platform: NodeJS.Platform,
  seenRealPaths: Set<string>,
): Promise<RootDescriptor[]> {
  const volumes: RootDescriptor[] = [];

  const scanMountParent = async (parentDir: string) => {
    let entries;
    try {
      entries = await fs.readdir(parentDir, { withFileTypes: true });
    } catch {
      return;
    }

    const candidates = await Promise.all(
      entries
        .filter(
          (entry) =>
            !entry.name.startsWith('.') &&
            !(platform === 'darwin' && MACOS_SYSTEM_VOLUMES.has(entry.name)),
        )
        .map(async (entry) => {
          const fullPath = path.join(parentDir, entry.name);
          const real = await withTimeout(isReadableDirectory(fullPath), 1500, null);
          if (!real) return null;
          // Never expose the OS root "/" (e.g. macOS /Volumes/Macintosh HD -> /)
          if (real === path.parse(real).root) return null;
          const space = await withTimeout(readDiskSpace(real), 1000, {});
          return { name: entry.name, real, space };
        }),
    );

    for (const item of candidates) {
      if (!item || seenRealPaths.has(item.real)) continue;
      seenRealPaths.add(item.real);
      const baseId = `vol:${slugifyId(item.name)}`;
      let id = baseId;
      let suffix = 2;
      while (volumes.some((v) => v.id === id)) {
        id = `${baseId}-${suffix++}`;
      }

      volumes.push({
        id,
        name: item.name,
        kind: 'volume',
        realPath: item.real,
        ...item.space,
      });
    }
  };

  if (platform === 'darwin') {
    await scanMountParent('/Volumes');
  } else if (platform === 'linux') {
    const username = os.userInfo().username;
    await scanMountParent('/mnt');
    await scanMountParent('/media');
    if (username) {
      await scanMountParent(path.join('/media', username));
      await scanMountParent(path.join('/run/media', username));
    }
  }

  return volumes.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

const ROOTS_CACHE_TTL_MS = 10_000;

export class RootRegistry {
  private readonly config: ServerConfig;
  private cachedRoots: { expiresAt: number; roots: RootDescriptor[] } | null = null;

  constructor(config: ServerConfig) {
    this.config = config;
  }

  async getRoots(forceRefresh = false): Promise<RootDescriptor[]> {
    const now = Date.now();
    if (!forceRefresh && this.cachedRoots && now < this.cachedRoots.expiresAt) {
      return this.cachedRoots.roots;
    }

    const roots: RootDescriptor[] = [];
    const seenRealPaths = new Set<string>();

    const homeReal = await isReadableDirectory(this.config.rootDir);
    if (homeReal) {
      seenRealPaths.add(homeReal);
      const space = await readDiskSpace(homeReal);
      const isActualHome = path.resolve(homeReal) === path.resolve(os.homedir());
      roots.push({
        id: 'home',
        name: isActualHome ? 'Home' : path.basename(homeReal) || 'Root',
        kind: 'home',
        realPath: homeReal,
        ...space,
      });
    }

    for (let i = 0; i < this.config.extraMounts.length; i += 1) {
      const mount = this.config.extraMounts[i]!;
      const real = await isReadableDirectory(mount.path);
      if (!real || seenRealPaths.has(real)) continue;
      seenRealPaths.add(real);
      const space = await readDiskSpace(real);
      const name = mount.name || path.basename(real) || `Mount ${i + 1}`;
      roots.push({
        id: `mount:${slugifyId(name)}-${i + 1}`,
        name,
        kind: 'custom',
        realPath: real,
        ...space,
      });
    }

    if (this.config.discoverVolumes) {
      const osVolumes = await discoverOsVolumes(process.platform, seenRealPaths);
      roots.push(...osVolumes);
    }

    this.cachedRoots = { expiresAt: now + ROOTS_CACHE_TTL_MS, roots };
    return roots;
  }

  async getPublicRootsAndShortcuts(forceRefresh = false): Promise<{
    roots: PublicRootDescriptor[];
    shortcuts: ShortcutDescriptor[];
  }> {
    const roots = await this.getRoots(forceRefresh);
    const publicRoots: PublicRootDescriptor[] = roots.map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      pathDisplay: r.kind === 'home' ? '~' : r.name,
      totalBytes: r.totalBytes,
      freeBytes: r.freeBytes,
    }));

    const shortcuts: ShortcutDescriptor[] = [];
    const homeRoot = roots.find((r) => r.id === 'home');

    if (homeRoot) {
      shortcuts.push({
        id: 'sc:home',
        name: homeRoot.name,
        rootId: homeRoot.id,
        path: '',
        icon: 'home',
      });

      const candidates: Array<{ dir: string; label: string; icon: ShortcutDescriptor['icon'] }> = [
        { dir: 'Movies', label: 'Movies', icon: 'movies' },
        { dir: 'Videos', label: 'Videos', icon: 'videos' },
        { dir: 'Downloads', label: 'Downloads', icon: 'downloads' },
        { dir: 'Desktop', label: 'Desktop', icon: 'desktop' },
      ];

      for (const candidate of candidates) {
        const target = path.join(homeRoot.realPath, candidate.dir);
        const real = await isReadableDirectory(target);
        if (real && isSubPath(homeRoot.realPath, real)) {
          shortcuts.push({
            id: `sc:${candidate.dir.toLowerCase()}`,
            name: candidate.label,
            rootId: homeRoot.id,
            path: candidate.dir,
            icon: candidate.icon,
          });
        }
      }
    }

    for (const root of roots) {
      if (root.kind === 'home') continue;
      shortcuts.push({
        id: `sc:${root.id}`,
        name: root.name,
        rootId: root.id,
        path: '',
        icon: root.kind === 'volume' ? 'drive' : 'folder',
        totalBytes: root.totalBytes,
        freeBytes: root.freeBytes,
      });
    }

    return { roots: publicRoots, shortcuts };
  }

  async resolveSafePath(rootId: string, rawRelativePath: string = ''): Promise<ResolvedSafePath> {
    if (rawRelativePath.includes('\0') || rootId.includes('\0')) {
      throw new PathAccessError(400, 'INVALID_PATH', 'Path contains invalid null byte');
    }

    const roots = await this.getRoots();
    const root = roots.find((r) => r.id === rootId);
    if (!root) {
      throw new PathAccessError(404, 'ROOT_NOT_FOUND', `Unknown root: ${rootId}`);
    }

    // Normalize relative path using POSIX semantics and reject upward escapes.
    const slashNormalized = rawRelativePath.replace(/\\/g, '/').replace(/^\/+/, '');
    const rawSegments = slashNormalized.split('/').filter((seg) => seg.length > 0 && seg !== '.');

    const cleanSegments: string[] = [];
    for (const seg of rawSegments) {
      if (seg === '..') {
        throw new PathAccessError(403, 'PATH_TRAVERSAL', 'Path traversal is not allowed');
      }
      cleanSegments.push(seg);
    }

    const candidate = path.resolve(root.realPath, ...cleanSegments);
    if (!isSubPath(root.realPath, candidate)) {
      throw new PathAccessError(403, 'PATH_TRAVERSAL', 'Path escapes root boundary');
    }

    let realPath: string;
    let stat: Stats;
    try {
      realPath = await fs.realpath(candidate);
      stat = await fs.stat(realPath);
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT' || code === 'ENOTDIR') {
        throw new PathAccessError(404, 'NOT_FOUND', 'File or directory not found');
      }
      if (code === 'EACCES' || code === 'EPERM') {
        throw new PathAccessError(403, 'PERMISSION_DENIED', 'Permission denied');
      }
      throw new PathAccessError(500, 'FS_ERROR', 'Failed to access path');
    }

    // Ensure symlinks cannot escape outside the set of allowed roots.
    const withinAllowedRoots = roots.some((allowed) => isSubPath(allowed.realPath, realPath));
    if (!withinAllowedRoots) {
      throw new PathAccessError(
        403,
        'SYMLINK_ESCAPE',
        'Target symlink resolves outside allowed directories',
      );
    }

    return {
      root,
      relativePath: cleanSegments.join('/'),
      realPath,
      stat,
    };
  }
}
