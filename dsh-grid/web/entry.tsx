/**
 * Client half of the Grid plugin.
 *
 * Grid's own React application is vendored under `vendor/grid`; this module
 * supplies the DSH-specific shell around it: the slot registrations, the single
 * DSH React runtime, the theme bridge, and the scoped stylesheet/sprite.
 *
 * The API base lives in the Host half at `/plugin-grid`; Grid's request helper
 * prefixes every relative `/api/...` URL with it.
 */

import { Component, useSyncExternalStore } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App } from '../vendor/grid/src/App'
import { ToastProvider } from '../vendor/grid/src/components/Toast'

declare const __GRID_CSS__: string
declare const __GRID_SPRITE__: string

const PANEL_ID = 'grid'
const NAV_ORDER = 50

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 0,
      refetchOnWindowFocus: false,
    },
  },
})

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
class PanelBoundary extends Component<
  { children: React.ReactNode },
  { error: string | null }
> {
  state = { error: null as string | null }

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) }
  }

  render() {
    if (this.state.error !== null) {
      return (
        <div className="grid-root grid-crash" data-theme="dark">
          <style dangerouslySetInnerHTML={{ __html: __GRID_CSS__ }} />
          <div role="alert">
            <strong>Grid 面板渲染失败</strong>
            <p>{this.state.error}</p>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function GridRoot({ ctx }: { ctx: SlotContext }) {
  const scheme = useColorScheme(ctx)
  return (
    <div className="grid-root" data-theme={scheme} lang="zh-CN">
      <style dangerouslySetInnerHTML={{ __html: __GRID_CSS__ }} />
      <svg className="sprite" aria-hidden="true" dangerouslySetInnerHTML={{ __html: __GRID_SPRITE__ }} />
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/']}>
          <ToastProvider>
            <App />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>
    </div>
  )
}

function Panel({ ctx }: { ctx: SlotContext }) {
  return (
    <PanelBoundary>
      <GridRoot ctx={ctx} />
    </PanelBoundary>
  )
}

/** Sidebar glyph: the four-square Grid mark, drawn with the page's icon stroke. */
function GridSidebarIcon({ size = 18, active = false }: { size?: number; active?: boolean }) {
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
      <rect x="3.6" y="3.6" width="7" height="7" rx="2" {...stroke} />
      <rect x="13.4" y="3.6" width="7" height="7" rx="2" {...stroke} />
      <rect x="3.6" y="13.4" width="7" height="7" rx="2" {...stroke} />
      <rect x="13.4" y="13.4" width="7" height="7" rx="2" {...stroke} />
    </svg>
  )
}

export const inject = ['slots', 'locale']

export function apply(ctx: SlotContext) {
  const locale = ctx.locale
  ctx.effect(
    () => locale.register('grid', 'en', { 'nav.label': 'Grid' }),
    'grid: en dictionary',
  )
  ctx.effect(
    () => locale.register('grid', 'zh', { 'nav.label': 'Grid 控制台' }),
    'grid: zh dictionary',
  )

  const navT = locale.bind('grid')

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
      GridSidebarIcon,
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
