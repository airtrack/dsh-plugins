/**
 * Client half of the mplayer plugin.
 *
 * mplayer's React application is vendored under `vendor/mplayer/src`; this
 * module supplies the DSH-specific shell around it: the sidebar entry and main
 * slot registrations, DSH theme following, and the scoped stylesheet.
 *
 * mplayer's API lives in the Host half at `/plugin-mplayer`; its request helper
 * prefixes every relative `api/...` URL with that mount.
 */

import { Component, useSyncExternalStore } from 'react'
import { App } from '../vendor/mplayer/src/App'
import { useTheme } from '../vendor/mplayer/src/hooks/useTheme'

declare const __MPLAYER_CSS__: string

const PANEL_ID = 'mplayer'
const NAV_ORDER = 60

interface SlotContext {
  get: (name: string) => any
  on: (name: string, listener: () => void) => () => void
  effect: (callback: () => unknown, label?: string) => () => void
  slots: any
  locale: any
}

/** Reads the page's resolved light/dark scheme and follows `theme/change`. */
function useColorScheme(ctx: SlotContext): 'light' | 'dark' {
  function read(): 'light' | 'dark' {
    try {
      const theme = ctx.get('theme')
      const scheme = theme?.getTheme?.().active?.colorScheme
      if (scheme === 'light' || scheme === 'dark') return scheme
    } catch {
      // The theme service is optional; fall back to the operating system.
    }
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  }

  function subscribe(onChange: () => void): () => void {
    const disposers: Array<() => void> = []
    try {
      disposers.push(ctx.on('theme/change', onChange))
    } catch {
      // No theme service; the media query below still reacts to OS changes.
    }
    const query = window.matchMedia?.('(prefers-color-scheme: light)')
    if (query) {
      query.addEventListener('change', onChange)
      disposers.push(() => query.removeEventListener('change', onChange))
    }
    return () => {
      for (const dispose of disposers) dispose()
    }
  }

  return useSyncExternalStore(subscribe, read, () => 'dark')
}

/** Keeps one rendering failure inside the panel instead of blanking the slot. */
class PanelBoundary extends Component<{ children: React.ReactNode }, { error: string | null }> {
  state = { error: null as string | null }

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) }
  }

  render() {
    if (this.state.error !== null) {
      return (
        <div className="mplayer-root mplayer-crash" data-theme="dark">
          <style dangerouslySetInnerHTML={{ __html: __MPLAYER_CSS__ }} />
          <div role="alert">
            <strong>mplayer 面板渲染失败</strong>
            <p>{this.state.error}</p>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function MplayerRoot({ ctx }: { ctx: SlotContext }) {
  const scheme = useColorScheme(ctx)
  // The wrapper is the only writer of `data-theme`: mplayer's own header
  // reads this controller, so the toggle and the CSS can never disagree.
  const theme = useTheme(scheme)
  return (
    <div className="mplayer-root" data-theme={theme.resolved} lang="zh-CN">
      <style dangerouslySetInnerHTML={{ __html: __MPLAYER_CSS__ }} />
      <App theme={theme} />
    </div>
  )
}

function Panel({ ctx }: { ctx: SlotContext }) {
  return (
    <PanelBoundary>
      <MplayerRoot ctx={ctx} />
    </PanelBoundary>
  )
}

/** Sidebar glyph: a rounded screen with a play triangle. */
function MplayerSidebarIcon({ size = 18, active = false }: { size?: number; active?: boolean }) {
  const stroke = {
    stroke: 'currentColor',
    strokeWidth: active ? 2 : 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ display: 'block', color: active ? 'var(--dsw-alias-brand-primary)' : 'currentColor' }}
    >
      <rect x="3" y="5" width="18" height="14" rx="3" {...stroke} />
      <path d="M10 9.4 15.2 12 10 14.6Z" fill="currentColor" />
    </svg>
  )
}

export const inject = ['slots', 'locale']

export function apply(ctx: SlotContext) {
  const locale = ctx.locale
  ctx.effect(
    () => locale.register('mplayer', 'en', { 'nav.label': 'mplayer' }),
    'mplayer: en dictionary',
  )
  ctx.effect(
    () => locale.register('mplayer', 'zh', { 'nav.label': 'mplayer 媒体库' }),
    'mplayer: zh dictionary',
  )

  const navT = locale.bind('mplayer')

  function PanelEntry() {
    return <Panel ctx={ctx} />
  }

  ctx.slots.inject('sidebar.panellist', () =>
    ctx.slots.register(
      {
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: NAV_ORDER,
        label: () => navT('nav.label'),
      },
      MplayerSidebarIcon,
    ),
  )

  ctx.slots.inject('main', () =>
    ctx.slots.register(
      {
        name: 'main',
        key: PANEL_ID,
      },
      PanelEntry,
    ),
  )
}
