import type { ProbeResponse } from '../types/api';

export type PlaybackMode =
  | 'native-direct'
  | 'native-hev1-compat'
  | 'unsupported-deferred';

export type UnsupportedReason = 'container-unsupported' | 'codec-unsupported';

export interface PlaybackPlan {
  mode: PlaybackMode;
  compat: 'none' | 'hvc1';
  canAttemptNative: boolean;
  label: string;
  summary: string;
  unsupportedReason?: UnsupportedReason;
  audioWarning?: string;
  detectedVideoCodec?: string;
  detectedAudioCodec?: string;
}

export type CanPlayTester = (mimeType: string) => '' | 'maybe' | 'probably';

function containerMimeForProbe(probe: ProbeResponse): string {
  // Browsers evaluate MP4 codec strings consistently under video/mp4 even for .mov/.m4v.
  if (probe.media.format === 'isobmff') {
    return probe.file.ext === '.mov' ? 'video/mp4' : probe.file.mime;
  }
  return probe.file.mime;
}

function buildAudioMime(containerMime: string, codecString: string): string {
  const audioBase = containerMime.startsWith('video/webm') ? 'audio/webm' : 'audio/mp4';
  return `${audioBase}; codecs="${codecString}"`;
}

/**
 * Decides the optimal playback strategy for the current browser and media file.
 *
 * Hybrid pipeline stages:
 *   1. native-direct       — Direct HTTP Range <video> hardware/native decode (H.264 / HEVC / AV1 / VP9)
 *   2. native-hev1-compat  — Lossless server hev1 -> hvc1 FourCC patch for Safari HEVC playback
 *   3. unsupported-deferred — Reserved for future WebCodecs/WASM or server ffmpeg transcode fallback
 */
export function selectPlaybackPlan(
  probe: ProbeResponse,
  canPlayType: CanPlayTester,
): PlaybackPlan {
  const videoTrack = probe.media.videoTracks[0];
  const audioTrack = probe.media.audioTracks[0];
  const baseMime = containerMimeForProbe(probe);

  const detectedVideoCodec = videoTrack
    ? `${videoTrack.codecName} (${videoTrack.codecString})`
    : undefined;
  const detectedAudioCodec = audioTrack
    ? `${audioTrack.codecName} (${audioTrack.codecString})`
    : undefined;

  let audioWarning: string | undefined;
  if (audioTrack && audioTrack.codecString) {
    const audioTest = canPlayType(buildAudioMime(baseMime, audioTrack.codecString));
    const fallbackAudioTest =
      probe.file.ext === '.mov'
        ? canPlayType(`video/quicktime; codecs="${audioTrack.codecString}"`)
        : '';
    if (audioTest === '' && fallbackAudioTest === '') {
      audioWarning = `当前浏览器可能不支持音轨编码 ${audioTrack.codecName} (${audioTrack.codecString})，播放时可能无声（转码回退将在后续版本支持）。`;
    }
  }

  // Non-native container (e.g. MKV, AVI, TS): check container support first
  if (!probe.file.browserNativeContainer) {
    const containerSupport = canPlayType(probe.file.mime);
    if (containerSupport === '') {
      return {
        mode: 'unsupported-deferred',
        compat: 'none',
        canAttemptNative: true,
        unsupportedReason: 'container-unsupported',
        label: '容器暂不支持',
        summary: `当前浏览器未声明原生支持 ${probe.file.container} 容器。免转码直出优先支持 MP4 / MOV / WebM，该格式的封装或转码回退留待后续迭代。`,
        detectedVideoCodec,
        detectedAudioCodec,
      };
    }
  }

  // Native container with probed video codec
  if (videoTrack) {
    const exactVideoMime = `${baseMime}; codecs="${videoTrack.codecString}"`;
    const directSupport = canPlayType(exactVideoMime);

    if (directSupport !== '') {
      return {
        mode: 'native-direct',
        compat: 'none',
        canAttemptNative: true,
        label: '原生硬解直出',
        summary: `浏览器原生支持 ${videoTrack.codecName}，采用 HTTP Range 直出播放。`,
        audioWarning,
        detectedVideoCodec,
        detectedAudioCodec,
      };
    }

    // Stage 2: Safari/WebKit rejects "hev1" sample entries even when it natively decodes "hvc1".
    if (
      videoTrack.fourcc === 'hev1' &&
      probe.media.hev1Patchable &&
      videoTrack.hvc1CompatCodecString
    ) {
      const hvc1Mime = `${baseMime}; codecs="${videoTrack.hvc1CompatCodecString}"`;
      if (canPlayType(hvc1Mime) !== '') {
        return {
          mode: 'native-hev1-compat',
          compat: 'hvc1',
          canAttemptNative: true,
          label: 'HEV1→HVC1 兼容直出',
          summary:
            '检测到浏览器支持 HEVC (hvc1) 但不接受 hev1 标签，已自动启用服务端无损实时标签修正直出。',
          audioWarning,
          detectedVideoCodec,
          detectedAudioCodec,
        };
      }
    }

    // Some browsers return "" for overly specific codec level/constraint strings; test generic profile fallback.
    if (videoTrack.fourcc === 'av01' && canPlayType(`${baseMime}; codecs="av01.0.04M.08"`) !== '') {
      return {
        mode: 'native-direct',
        compat: 'none',
        canAttemptNative: true,
        label: '原生直出 (AV1)',
        summary: `浏览器支持 AV1，将尝试原生直出播放（文件编码：${videoTrack.codecString}）。`,
        audioWarning,
        detectedVideoCodec,
        detectedAudioCodec,
      };
    }

    if (
      (videoTrack.fourcc === 'hvc1' || videoTrack.fourcc === 'hev1') &&
      canPlayType(`${baseMime}; codecs="hvc1.1.6.L93.B0"`) !== ''
    ) {
      const usePatch = videoTrack.fourcc === 'hev1' && probe.media.hev1Patchable;
      return {
        mode: usePatch ? 'native-hev1-compat' : 'native-direct',
        compat: usePatch ? 'hvc1' : 'none',
        canAttemptNative: true,
        label: usePatch ? 'HEV1→HVC1 兼容直出' : '原生直出 (HEVC)',
        summary: `浏览器支持 HEVC，将尝试原生直出播放（文件编码：${videoTrack.codecString}）。`,
        audioWarning,
        detectedVideoCodec,
        detectedAudioCodec,
      };
    }

    return {
      mode: 'unsupported-deferred',
      compat: 'none',
      canAttemptNative: true,
      unsupportedReason: 'codec-unsupported',
      label: '编码暂不支持',
      summary: `当前浏览器不支持原生解码 ${videoTrack.codecName} (${videoTrack.codecString})。软解（WebCodecs/WASM）与服务端转码回退已预留接口，留待后续迭代实现。`,
      detectedVideoCodec,
      detectedAudioCodec,
    };
  }

  // Fallback when file couldn't be probed (e.g., non-standard header) but container is native
  return {
    mode: 'native-direct',
    compat: 'none',
    canAttemptNative: true,
    label: '原生直出',
    summary: '未解析到具体轨道参数，直接尝试浏览器原生播放。',
    audioWarning,
    detectedVideoCodec,
    detectedAudioCodec,
  };
}
