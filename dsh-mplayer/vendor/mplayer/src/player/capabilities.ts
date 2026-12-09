export interface CodecProbeStatus {
  id: string;
  label: string;
  kind: 'video' | 'audio';
  mimeType: string;
  supported: boolean;
  canPlay: '' | 'maybe' | 'probably';
  smooth?: boolean;
  powerEfficient?: boolean;
}

export interface BrowserCodecMatrix {
  codecs: CodecProbeStatus[];
  webCodecsVideoDecoder: boolean;
  mediaSourceAvailable: boolean;
  pictureInPictureSupported: boolean;
}

const CODEC_CHECKS: Array<{
  id: string;
  label: string;
  kind: 'video' | 'audio';
  mimeType: string;
  width?: number;
  height?: number;
  bitrate?: number;
  framerate?: number;
}> = [
  {
    id: 'h264',
    label: 'H.264 / AVC',
    kind: 'video',
    mimeType: 'video/mp4; codecs="avc1.640028"',
    width: 1920,
    height: 1080,
    bitrate: 8_000_000,
    framerate: 30,
  },
  {
    id: 'hevc-hvc1',
    label: 'HEVC / H.265 (hvc1)',
    kind: 'video',
    mimeType: 'video/mp4; codecs="hvc1.1.6.L120.90"',
    width: 1920,
    height: 1080,
    bitrate: 8_000_000,
    framerate: 30,
  },
  {
    id: 'hevc-hev1',
    label: 'HEVC / H.265 (hev1)',
    kind: 'video',
    mimeType: 'video/mp4; codecs="hev1.1.6.L120.90"',
    width: 1920,
    height: 1080,
    bitrate: 8_000_000,
    framerate: 30,
  },
  {
    id: 'av1-8',
    label: 'AV1 (8-bit)',
    kind: 'video',
    mimeType: 'video/mp4; codecs="av01.0.08M.08"',
    width: 1920,
    height: 1080,
    bitrate: 6_000_000,
    framerate: 30,
  },
  {
    id: 'av1-10',
    label: 'AV1 (10-bit)',
    kind: 'video',
    mimeType: 'video/mp4; codecs="av01.0.08M.10"',
    width: 1920,
    height: 1080,
    bitrate: 6_000_000,
    framerate: 30,
  },
  {
    id: 'vp9',
    label: 'VP9 (WebM)',
    kind: 'video',
    mimeType: 'video/webm; codecs="vp09.00.10.08"',
    width: 1920,
    height: 1080,
    bitrate: 6_000_000,
    framerate: 30,
  },
  {
    id: 'aac',
    label: 'AAC',
    kind: 'audio',
    mimeType: 'audio/mp4; codecs="mp4a.40.2"',
  },
  {
    id: 'opus',
    label: 'Opus',
    kind: 'audio',
    mimeType: 'audio/webm; codecs="opus"',
  },
  {
    id: 'ac3',
    label: 'AC-3 (Dolby)',
    kind: 'audio',
    mimeType: 'audio/mp4; codecs="ac-3"',
  },
  {
    id: 'flac',
    label: 'FLAC',
    kind: 'audio',
    mimeType: 'audio/mp4; codecs="flac"',
  },
];

let cachedVideoEl: HTMLVideoElement | null = null;

function getTesterVideo(): HTMLVideoElement | null {
  if (typeof document === 'undefined') return null;
  if (!cachedVideoEl) {
    cachedVideoEl = document.createElement('video');
  }
  return cachedVideoEl;
}

export function browserCanPlayType(mimeType: string): '' | 'maybe' | 'probably' {
  const video = getTesterVideo();
  if (!video) return '';
  try {
    return video.canPlayType(mimeType) as '' | 'maybe' | 'probably';
  } catch {
    return '';
  }
}

export async function inspectBrowserCodecMatrix(): Promise<BrowserCodecMatrix> {
  const video = getTesterVideo();
  const hasMediaCaps =
    typeof navigator !== 'undefined' &&
    'mediaCapabilities' in navigator &&
    typeof navigator.mediaCapabilities?.decodingInfo === 'function';

  const codecs = await Promise.all(
    CODEC_CHECKS.map(async (item): Promise<CodecProbeStatus> => {
      const canPlay = video ? (video.canPlayType(item.mimeType) as '' | 'maybe' | 'probably') : '';
      let supported = canPlay !== '';
      let smooth: boolean | undefined;
      let powerEfficient: boolean | undefined;

      if (hasMediaCaps && item.kind === 'video') {
        try {
          const info = await navigator.mediaCapabilities.decodingInfo({
            type: 'file',
            video: {
              contentType: item.mimeType,
              width: item.width ?? 1920,
              height: item.height ?? 1080,
              bitrate: item.bitrate ?? 5_000_000,
              framerate: item.framerate ?? 30,
            },
          });
          if (info.supported) supported = true;
          smooth = info.smooth;
          powerEfficient = info.powerEfficient;
        } catch {
          // Ignore MediaCapabilities failures for unknown MIME strings
        }
      }

      return {
        id: item.id,
        label: item.label,
        kind: item.kind,
        mimeType: item.mimeType,
        supported,
        canPlay,
        smooth,
        powerEfficient,
      };
    }),
  );

  return {
    codecs,
    webCodecsVideoDecoder: typeof globalThis !== 'undefined' && 'VideoDecoder' in globalThis,
    mediaSourceAvailable: typeof globalThis !== 'undefined' && 'MediaSource' in globalThis,
    pictureInPictureSupported:
      typeof document !== 'undefined' && Boolean(document.pictureInPictureEnabled),
  };
}
