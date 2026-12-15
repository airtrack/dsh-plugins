export type RootKind = 'home' | 'volume' | 'custom';

export interface PublicRoot {
  id: string;
  name: string;
  kind: RootKind;
  pathDisplay: string;
  totalBytes?: number;
  freeBytes?: number;
}

export interface ShortcutItem {
  id: string;
  name: string;
  rootId: string;
  path: string;
  icon: 'home' | 'movies' | 'downloads' | 'desktop' | 'videos' | 'drive' | 'folder';
  totalBytes?: number;
  freeBytes?: number;
}

export interface RootsResponse {
  roots: PublicRoot[];
  shortcuts: ShortcutItem[];
}

export interface DirectoryEntry {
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

export interface BrowseResponse {
  root: {
    id: string;
    name: string;
    kind: RootKind;
  };
  path: string;
  parentPath: string | null;
  breadcrumbs: BreadcrumbItem[];
  entries: DirectoryEntry[];
}

export interface VideoTrackInfo {
  fourcc: string;
  codecName: string;
  codecString: string;
  hvc1CompatCodecString?: string;
  width?: number;
  height?: number;
  bitDepth?: number;
  profile?: string;
}

export interface AudioTrackInfo {
  fourcc: string;
  codecName: string;
  codecString: string;
  channels?: number;
  sampleRate?: number;
}

export interface SubtitleCandidate {
  name: string;
  path: string;
  ext: string;
  autoMatch: boolean;
  label: string;
}

export interface AbLoopSegment {
  start: number;
  end: number;
}

export interface AbLoopData {
  version: number;
  loops: AbLoopSegment[];
}

export interface ProbeResponse {
  file: {
    rootId: string;
    rootName: string;
    name: string;
    path: string;
    size: number;
    mtimeMs: number;
    ext: string;
    mime: string;
    container: string;
    browserNativeContainer: boolean;
  };
  media: {
    probed: boolean;
    format: 'isobmff' | 'matroska' | 'unknown';
    majorBrand?: string;
    durationSeconds?: number;
    width?: number;
    height?: number;
    fastStart?: boolean;
    videoTracks: VideoTrackInfo[];
    audioTracks: AudioTrackInfo[];
    hev1Patchable: boolean;
    hev1PatchCount: number;
  };
  siblings: DirectoryEntry[];
  subtitles: SubtitleCandidate[];
  abLoop: AbLoopData | null;
}

export interface ServerCapabilities {
  version: string;
  platform: string;
  hostname: string;
  ffmpegAvailable: boolean;
  features: {
    hev1Patch: boolean;
    subtitleConvert: boolean;
    serverTranscode: boolean;
  };
}
