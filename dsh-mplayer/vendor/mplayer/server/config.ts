import os from 'node:os';
import path from 'node:path';

export interface CustomMountConfig {
  name?: string;
  path: string;
}

export interface ServerConfig {
  host: string;
  port: number;
  rootDir: string;
  discoverVolumes: boolean;
  extraMounts: CustomMountConfig[];
  staticDir: string;
  /** Browser cache lifetime (seconds) advertised for streamed media. */
  mediaCacheSeconds: number;
}

const DEFAULT_MEDIA_CACHE_DAYS = 7;
const MAX_MEDIA_CACHE_DAYS = 3650;

function parseMediaCacheDays(raw: string | undefined, fallbackDays: number): number {
  if (raw === undefined || raw.trim() === '') return fallbackDays;
  const days = Number(raw);
  if (!Number.isFinite(days) || days < 0) return fallbackDays;
  return Math.min(days, MAX_MEDIA_CACHE_DAYS);
}

function parseMountSpec(spec: string): CustomMountConfig | null {
  const trimmed = spec.trim();
  if (!trimmed) return null;
  const eqIndex = trimmed.indexOf('=');
  if (eqIndex > 0 && !trimmed.startsWith('/')) {
    const name = trimmed.slice(0, eqIndex).trim();
    const mountPath = trimmed.slice(eqIndex + 1).trim();
    if (!mountPath) return null;
    return { name, path: path.resolve(mountPath) };
  }
  return { path: path.resolve(trimmed) };
}

export function parseConfig(
  argv: string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
): ServerConfig {
  let host = env.MPLAYER_HOST || '0.0.0.0';
  let port = Number(env.MPLAYER_PORT || env.PORT || 3800);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    port = 3800;
  }

  let rootDir = path.resolve(env.MPLAYER_ROOT || os.homedir());
  let discoverVolumes = env.MPLAYER_NO_VOLUMES !== '1' && env.MPLAYER_NO_VOLUMES !== 'true';
  const extraMounts: CustomMountConfig[] = [];
  let mediaCacheDays = parseMediaCacheDays(env.MPLAYER_MEDIA_CACHE_DAYS, DEFAULT_MEDIA_CACHE_DAYS);

  if (env.MPLAYER_MOUNTS) {
    const sep = process.platform === 'win32' ? ';' : ':';
    for (const part of env.MPLAYER_MOUNTS.split(sep)) {
      const parsed = parseMountSpec(part);
      if (parsed) extraMounts.push(parsed);
    }
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--host' && argv[i + 1]) {
      host = argv[++i]!;
    } else if ((arg === '--port' || arg === '-p') && argv[i + 1]) {
      const parsedPort = Number(argv[++i]);
      if (Number.isInteger(parsedPort) && parsedPort >= 0 && parsedPort <= 65535) {
        port = parsedPort;
      }
    } else if ((arg === '--root' || arg === '-r') && argv[i + 1]) {
      rootDir = path.resolve(argv[++i]!);
    } else if ((arg === '--mount' || arg === '-m') && argv[i + 1]) {
      const parsed = parseMountSpec(argv[++i]!);
      if (parsed) extraMounts.push(parsed);
    } else if (arg === '--media-cache-days' && argv[i + 1]) {
      mediaCacheDays = parseMediaCacheDays(argv[++i]!, DEFAULT_MEDIA_CACHE_DAYS);
    } else if (arg === '--no-volumes') {
      discoverVolumes = false;
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    }
  }

  const staticDir = path.resolve(import.meta.dirname, '../../dist/web');

  return {
    host,
    port,
    rootDir,
    discoverVolumes,
    extraMounts,
    staticDir,
    mediaCacheSeconds: Math.round(mediaCacheDays * 86400),
  };
}

function printHelp(): void {
  console.log(`mplayer-web - Standalone Web Video Player

Usage:
  mplayer-web [options]

Options:
  -p, --port <port>       Listen port (default: 3800, env: MPLAYER_PORT)
      --host <host>       Bind address (default: 0.0.0.0, env: MPLAYER_HOST)
  -r, --root <dir>        Primary root directory (default: $HOME, env: MPLAYER_ROOT)
  -m, --mount <spec>      Add extra mount shortcut: /path or Name=/path (repeatable, env: MPLAYER_MOUNTS)
      --media-cache-days <days>
                         Browser cache lifetime for streamed media (default: 7, env: MPLAYER_MEDIA_CACHE_DAYS)
      --no-volumes        Disable automatic mounted drive discovery (env: MPLAYER_NO_VOLUMES=1)
  -h, --help              Show this help
`);
}
