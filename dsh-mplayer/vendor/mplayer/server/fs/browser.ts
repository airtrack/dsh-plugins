import fs from 'node:fs/promises';
import path from 'node:path';
import { parseAbLoopJson, type AbLoopData } from '../media/abloop.js';
import { classifyFile } from './mediaTypes.js';
import { PathAccessError, type RootRegistry, type RootKind } from './roots.js';

export interface DirectoryEntryItem {
  name: string;
  path: string;
  kind: 'directory' | 'video' | 'subtitle' | 'other';
  size: number;
  mtimeMs: number;
  ext: string;
  mime?: string;
  container?: string;
  browserNativeContainer?: boolean;
}

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export interface BrowseResult {
  root: {
    id: string;
    name: string;
    kind: RootKind;
  };
  path: string;
  parentPath: string | null;
  breadcrumbs: BreadcrumbItem[];
  entries: DirectoryEntryItem[];
}

export interface SiblingMediaInfo {
  siblings: DirectoryEntryItem[];
  subtitles: Array<{
    name: string;
    path: string;
    ext: string;
    autoMatch: boolean;
    label: string;
  }>;
  abLoop: AbLoopData | null;
}

const MAX_AB_LOOP_FILE_BYTES = 1024 * 1024;

const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

function buildBreadcrumbs(rootName: string, relativePath: string): BreadcrumbItem[] {
  const crumbs: BreadcrumbItem[] = [{ name: rootName, path: '' }];
  if (!relativePath) return crumbs;
  const parts = relativePath.split('/');
  let acc = '';
  for (const part of parts) {
    acc = acc ? `${acc}/${part}` : part;
    crumbs.push({ name: part, path: acc });
  }
  return crumbs;
}

function getParentPath(relativePath: string): string | null {
  if (!relativePath) return null;
  const idx = relativePath.lastIndexOf('/');
  return idx === -1 ? '' : relativePath.slice(0, idx);
}

export async function browseDirectory(
  registry: RootRegistry,
  rootId: string,
  relativePath: string,
  options: { showHidden?: boolean; videosOnly?: boolean } = {},
): Promise<BrowseResult> {
  const resolved = await registry.resolveSafePath(rootId, relativePath);
  if (!resolved.stat.isDirectory()) {
    throw new PathAccessError(400, 'NOT_A_DIRECTORY', 'Requested path is not a directory');
  }

  let dirEntries;
  try {
    dirEntries = await fs.readdir(resolved.realPath, { withFileTypes: true });
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EACCES' || code === 'EPERM') {
      throw new PathAccessError(403, 'PERMISSION_DENIED', 'Permission denied reading directory');
    }
    throw err;
  }

  const showHidden = Boolean(options.showHidden);
  const videosOnly = Boolean(options.videosOnly);
  const items: DirectoryEntryItem[] = [];

  await Promise.all(
    dirEntries.map(async (dirent) => {
      if (!showHidden && dirent.name.startsWith('.')) return;

      const entryRelPath = resolved.relativePath
        ? `${resolved.relativePath}/${dirent.name}`
        : dirent.name;
      const entryFullPath = path.join(resolved.realPath, dirent.name);

      let stat;
      try {
        stat = await fs.stat(entryFullPath);
      } catch {
        // Broken symlink or unreadable file; skip cleanly.
        return;
      }

      if (stat.isDirectory()) {
        items.push({
          name: dirent.name,
          path: entryRelPath,
          kind: 'directory',
          size: 0,
          mtimeMs: stat.mtimeMs,
          ext: '',
        });
        return;
      }

      if (!stat.isFile()) return;

      const media = classifyFile(dirent.name);
      if (videosOnly && media.kind !== 'video') return;

      items.push({
        name: dirent.name,
        path: entryRelPath,
        kind: media.kind,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        ext: media.ext,
        mime: media.mime,
        container: media.container,
        browserNativeContainer: media.browserNativeContainer,
      });
    }),
  );

  items.sort((a, b) => {
    if (a.kind === 'directory' && b.kind !== 'directory') return -1;
    if (a.kind !== 'directory' && b.kind === 'directory') return 1;
    return naturalCollator.compare(a.name, b.name);
  });

  return {
    root: {
      id: resolved.root.id,
      name: resolved.root.name,
      kind: resolved.root.kind,
    },
    path: resolved.relativePath,
    parentPath: getParentPath(resolved.relativePath),
    breadcrumbs: buildBreadcrumbs(resolved.root.name, resolved.relativePath),
    entries: items,
  };
}

function extractSubtitleLabel(subFilename: string, videoStem: string): string {
  const ext = path.extname(subFilename);
  const stem = subFilename.slice(0, -ext.length);
  if (stem.toLowerCase() === videoStem.toLowerCase()) {
    return 'Default';
  }
  if (stem.toLowerCase().startsWith(videoStem.toLowerCase())) {
    const suffix = stem.slice(videoStem.length).replace(/^[._\-\s]+/, '');
    if (suffix) return suffix;
  }
  return stem;
}

export async function findSiblingMedia(
  registry: RootRegistry,
  rootId: string,
  videoRelativePath: string,
): Promise<SiblingMediaInfo> {
  const parentRel = getParentPath(videoRelativePath) ?? '';
  const videoName = path.posix.basename(videoRelativePath);
  const videoExt = path.extname(videoName);
  const videoStem = videoName.slice(0, videoName.length - videoExt.length).toLowerCase();

  const listing = await browseDirectory(registry, rootId, parentRel, {
    showHidden: false,
    videosOnly: false,
  });

  const siblings = listing.entries.filter((e) => e.kind === 'video');
  const subtitles = listing.entries
    .filter((e) => e.kind === 'subtitle')
    .map((e) => {
      const subStem = e.name.slice(0, e.name.length - e.ext.length).toLowerCase();
      const autoMatch =
        subStem === videoStem ||
        subStem.startsWith(`${videoStem}.`) ||
        subStem.startsWith(`${videoStem}_`) ||
        subStem.startsWith(`${videoStem}-`);
      return {
        name: e.name,
        path: e.path,
        ext: e.ext,
        autoMatch,
        label: extractSubtitleLabel(e.name, videoName.slice(0, videoName.length - videoExt.length)),
      };
    })
    .sort((a, b) => {
      if (a.autoMatch !== b.autoMatch) return a.autoMatch ? -1 : 1;
      return naturalCollator.compare(a.name, b.name);
    });

  // Sibling A-B loop ranges live next to the video as `<video stem>.abloop.json`.
  const abLoopName = `${videoName.slice(0, videoName.length - videoExt.length)}.abloop.json`;
  const abLoopEntry =
    listing.entries.find((entry) => entry.name === abLoopName) ??
    listing.entries.find((entry) => entry.name.toLowerCase() === abLoopName.toLowerCase());
  let abLoop: AbLoopData | null = null;
  if (abLoopEntry) {
    try {
      const resolved = await registry.resolveSafePath(rootId, abLoopEntry.path);
      if (resolved.stat.isFile() && resolved.stat.size <= MAX_AB_LOOP_FILE_BYTES) {
        const text = await fs.readFile(resolved.realPath, 'utf8');
        abLoop = parseAbLoopJson(text);
      }
    } catch {
      // Missing/unreadable/unsafe sibling loop file: treat as "no A-B data".
      abLoop = null;
    }
  }

  return { siblings, subtitles, abLoop };
}
