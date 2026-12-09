import { useEffect } from 'react';
import type { BrowserCodecMatrix } from '../player/capabilities';
import type { PlaybackPlan } from '../player/strategy';
import type { ProbeResponse, ServerCapabilities } from '../types/api';
import { formatBytes, formatDuration } from '../utils/format';
import { CloseIcon } from './Icons';

interface MediaInfoModalProps {
  open: boolean;
  onClose: () => void;
  probe: ProbeResponse | null;
  plan: PlaybackPlan | null;
  codecMatrix: BrowserCodecMatrix | null;
  serverCaps: ServerCapabilities | null;
}

function formatLiveVideoState(): string | null {
  if (typeof document === 'undefined') return null;
  const video = document.querySelector<HTMLVideoElement>('.video-element');
  if (!video) return null;

  const readyLabels = ['0:NOTHING', '1:METADATA', '2:CURRENT', '3:FUTURE', '4:ENOUGH'];
  const netLabels = ['0:EMPTY', '1:IDLE', '2:LOADING', '3:NO_SOURCE'];
  const ranges: string[] = [];
  for (let i = 0; i < video.buffered.length; i += 1) {
    ranges.push(`${video.buffered.start(i).toFixed(1)}-${video.buffered.end(i).toFixed(1)}s`);
  }

  const parts = [
    `ready=${readyLabels[video.readyState] ?? video.readyState}`,
    `net=${netLabels[video.networkState] ?? video.networkState}`,
    video.paused ? 'paused' : 'playing',
    video.seeking ? 'seeking' : null,
    `t=${video.currentTime.toFixed(2)}s`,
    `buf=${ranges.length > 0 ? ranges.join(',') : 'none'}`,
    video.error ? `err=${video.error.code}` : null,
  ].filter(Boolean);
  return parts.join(' · ');
}

export function MediaInfoModal({
  open,
  onClose,
  probe,
  plan,
  codecMatrix,
  serverCaps,
}: MediaInfoModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const videoTrack = probe?.media.videoTracks[0];
  const audioTrack = probe?.media.audioTracks[0];
  const liveVideoState = formatLiveVideoState();

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>媒体与编解码信息</h2>
            <p className="muted-text">当前文件轨道探测与本设备浏览器解码能力矩阵</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>

        <div className="modal-body">
          {probe && (
            <section className="info-section">
              <h3>当前文件</h3>
              <div className="kv-grid">
                <div className="kv-row">
                  <span>文件名</span>
                  <strong className="mono break-all">{probe.file.name}</strong>
                </div>
                <div className="kv-row">
                  <span>位置</span>
                  <span className="mono break-all">
                    {probe.file.rootName}/{probe.file.path}
                  </span>
                </div>
                <div className="kv-row">
                  <span>容器 / 大小</span>
                  <span className="mono">
                    {probe.file.container} · {formatBytes(probe.file.size)}
                    {probe.media.majorBrand ? ` (${probe.media.majorBrand})` : ''}
                  </span>
                </div>
                {probe.media.durationSeconds !== undefined && (
                  <div className="kv-row">
                    <span>时长 / 分辨率</span>
                    <span className="mono">
                      {formatDuration(probe.media.durationSeconds)}
                      {probe.media.width && probe.media.height
                        ? ` · ${probe.media.width}×${probe.media.height}`
                        : ''}
                    </span>
                  </div>
                )}
                {videoTrack && (
                  <div className="kv-row">
                    <span>视频编码</span>
                    <span className="mono">
                      {videoTrack.codecName} ({videoTrack.codecString})
                      {videoTrack.profile ? ` · ${videoTrack.profile}` : ''}
                      {videoTrack.bitDepth ? ` · ${videoTrack.bitDepth}-bit` : ''}
                    </span>
                  </div>
                )}
                {audioTrack && (
                  <div className="kv-row">
                    <span>音频编码</span>
                    <span className="mono">
                      {audioTrack.codecName} ({audioTrack.codecString})
                      {audioTrack.channels ? ` · ${audioTrack.channels}ch` : ''}
                      {audioTrack.sampleRate ? ` · ${Math.round(audioTrack.sampleRate / 1000)}kHz` : ''}
                    </span>
                  </div>
                )}
                {probe.media.format === 'isobmff' && (
                  <div className="kv-row">
                    <span>Fast-Start (moov 前置)</span>
                    <span className="mono">
                      {probe.media.fastStart ? '是（秒开友好）' : '否（moov 在末尾，通过 Range 读取）'}
                    </span>
                  </div>
                )}
                {plan && (
                  <div className="kv-row">
                    <span>播放引擎策略</span>
                    <span>
                      <span className={`pill pill-${plan.mode}`}>{plan.label}</span>
                    </span>
                  </div>
                )}
                {liveVideoState && (
                  <div className="kv-row">
                    <span>播放器状态</span>
                    <span className="mono break-all">{liveVideoState}</span>
                  </div>
                )}
              </div>
            </section>
          )}

          <section className="info-section">
            <h3>当前浏览器原生解码支持</h3>
            {codecMatrix ? (
              <>
                <div className="codec-table">
                  {codecMatrix.codecs.map((c) => (
                    <div key={c.id} className="codec-row">
                      <div className="codec-name">
                        <strong>{c.label}</strong>
                        <span className="codec-mime mono">{c.mimeType}</span>
                      </div>
                      <div className="codec-badges">
                        <span className={`status-badge ${c.supported ? 'ok' : 'no'}`}>
                          {c.supported ? '支持' : '不支持'}
                        </span>
                        {c.supported && c.powerEfficient && (
                          <span className="status-badge hw">硬解/低功耗</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="caps-footer mono">
                  <span>
                    WebCodecs API: {codecMatrix.webCodecsVideoDecoder ? '可用（预留）' : '不可用'}
                  </span>
                  <span>
                    MSE: {codecMatrix.mediaSourceAvailable ? '可用' : '不可用'}
                  </span>
                  {serverCaps && (
                    <span>
                      服务端 FFmpeg:{' '}
                      {serverCaps.ffmpegAvailable ? '已检测到（转码预留）' : '未安装'}
                    </span>
                  )}
                </div>
              </>
            ) : (
              <p className="muted-text">正在检测浏览器解码能力...</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
