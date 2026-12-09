import { execFile } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface ServerCapabilities {
  version: string;
  platform: NodeJS.Platform;
  hostname: string;
  ffmpegAvailable: boolean;
  features: {
    hev1Patch: boolean;
    subtitleConvert: boolean;
    serverTranscode: boolean;
  };
}

let cachedFfmpegAvailable: boolean | null = null;

async function detectFfmpeg(): Promise<boolean> {
  if (cachedFfmpegAvailable !== null) return cachedFfmpegAvailable;
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 2000 });
    cachedFfmpegAvailable = true;
  } catch {
    cachedFfmpegAvailable = false;
  }
  return cachedFfmpegAvailable;
}

export async function getServerCapabilities(): Promise<ServerCapabilities> {
  const ffmpegAvailable = await detectFfmpeg();
  return {
    version: '0.1.0',
    platform: process.platform,
    hostname: os.hostname(),
    ffmpegAvailable,
    features: {
      hev1Patch: true,
      subtitleConvert: true,
      // Reserved for future iteration: hybrid server-side remux/transcode fallback
      serverTranscode: false,
    },
  };
}
