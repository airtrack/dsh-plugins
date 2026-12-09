export function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exp;
  return `${value >= 100 || exp === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exp]}`;
}

export function formatDuration(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatDate(mtimeMs: number): string {
  if (!Number.isFinite(mtimeMs) || mtimeMs <= 0) return '';
  const d = new Date(mtimeMs);
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return sameYear ? `${mm}-${dd} ${hh}:${mi}` : `${d.getFullYear()}-${mm}-${dd}`;
}

export interface HashRouteState {
  view: 'browser' | 'player';
  root: string;
  dir: string;
  file?: string;
}

export function parseHashRoute(hash: string): HashRouteState {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const params = new URLSearchParams(raw);
  const root = params.get('root') || 'home';
  const dir = params.get('dir') || '';
  const file = params.get('file') || undefined;
  const viewParam = params.get('view');
  const view: 'browser' | 'player' =
    viewParam === 'player' && file ? 'player' : file && viewParam !== 'browser' ? 'player' : 'browser';
  return { view, root, dir, file };
}

export function serializeHashRoute(state: HashRouteState): string {
  const params = new URLSearchParams();
  params.set('view', state.view);
  params.set('root', state.root || 'home');
  if (state.dir) params.set('dir', state.dir);
  if (state.file) params.set('file', state.file);
  return `#${params.toString()}`;
}
