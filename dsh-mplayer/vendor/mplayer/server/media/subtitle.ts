import fs from 'node:fs/promises';

const MAX_SUBTITLE_BYTES = 10 * 1024 * 1024; // 10 MiB limit

/**
 * Converts SubRip (.srt) text into standard WebVTT (.vtt).
 */
export function convertSrtToVtt(srtText: string): string {
  const normalized = srtText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Replace SRT timestamps "HH:MM:SS,mmm --> HH:MM:SS,mmm" with WebVTT dots
  const body = normalized.replace(
    /(\d{1,2}:\d{2}:\d{2}),(\d{3})(\s*-->\s*)(\d{1,2}:\d{2}:\d{2}),(\d{3})/g,
    (_match, h1: string, ms1: string, arrow: string, h2: string, ms2: string) => {
      const start = h1.length === 7 ? `0${h1}` : h1;
      const end = h2.length === 7 ? `0${h2}` : h2;
      return `${start}.${ms1}${arrow}${end}.${ms2}`;
    },
  );

  return `WEBVTT\n\n${body.trim()}\n`;
}

export async function readSubtitleAsVtt(filePath: string, ext: string): Promise<string> {
  const stat = await fs.stat(filePath);
  if (stat.size > MAX_SUBTITLE_BYTES) {
    throw new Error('Subtitle file exceeds 10 MiB limit');
  }
  const raw = await fs.readFile(filePath, 'utf8');
  if (ext.toLowerCase() === '.srt') {
    return convertSrtToVtt(raw);
  }
  const clean = raw.replace(/^\uFEFF/, '');
  return clean.startsWith('WEBVTT') ? clean : `WEBVTT\n\n${clean}`;
}
