import path from 'node:path';

export interface MediaTypeInfo {
  kind: 'video' | 'subtitle' | 'other';
  ext: string;
  mime: string;
  container: string;
  /** Whether browsers typically support this container natively without remuxing. */
  browserNativeContainer: boolean;
}

const VIDEO_TYPES: Record<
  string,
  { mime: string; container: string; browserNativeContainer: boolean }
> = {
  '.mp4': { mime: 'video/mp4', container: 'MP4', browserNativeContainer: true },
  '.m4v': { mime: 'video/mp4', container: 'M4V', browserNativeContainer: true },
  '.mov': { mime: 'video/quicktime', container: 'MOV', browserNativeContainer: true },
  '.webm': { mime: 'video/webm', container: 'WebM', browserNativeContainer: true },
  '.ogv': { mime: 'video/ogg', container: 'Ogg', browserNativeContainer: true },
  '.mkv': { mime: 'video/x-matroska', container: 'MKV', browserNativeContainer: false },
  '.avi': { mime: 'video/x-msvideo', container: 'AVI', browserNativeContainer: false },
  '.ts': { mime: 'video/mp2t', container: 'MPEG-TS', browserNativeContainer: false },
  '.m2ts': { mime: 'video/mp2t', container: 'M2TS', browserNativeContainer: false },
  '.flv': { mime: 'video/x-flv', container: 'FLV', browserNativeContainer: false },
  '.wmv': { mime: 'video/x-ms-wmv', container: 'WMV', browserNativeContainer: false },
  '.3gp': { mime: 'video/3gpp', container: '3GP', browserNativeContainer: true },
};

const SUBTITLE_TYPES: Record<string, { mime: string; container: string }> = {
  '.vtt': { mime: 'text/vtt; charset=utf-8', container: 'WebVTT' },
  '.srt': { mime: 'application/x-subrip', container: 'SRT' },
};

export function classifyFile(filename: string): MediaTypeInfo {
  const ext = path.extname(filename).toLowerCase();
  const video = VIDEO_TYPES[ext];
  if (video) {
    return {
      kind: 'video',
      ext,
      mime: video.mime,
      container: video.container,
      browserNativeContainer: video.browserNativeContainer,
    };
  }
  const sub = SUBTITLE_TYPES[ext];
  if (sub) {
    return {
      kind: 'subtitle',
      ext,
      mime: sub.mime,
      container: sub.container,
      browserNativeContainer: true,
    };
  }
  return {
    kind: 'other',
    ext,
    mime: 'application/octet-stream',
    container: ext ? ext.slice(1).toUpperCase() : 'FILE',
    browserNativeContainer: false,
  };
}

export function isIsoBmffExt(ext: string): boolean {
  const lower = ext.toLowerCase();
  return lower === '.mp4' || lower === '.m4v' || lower === '.mov' || lower === '.3gp';
}

export function isMatroskaExt(ext: string): boolean {
  const lower = ext.toLowerCase();
  return lower === '.webm' || lower === '.mkv';
}
