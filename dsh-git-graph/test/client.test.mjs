import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

// ---------------------------------------------------------------------------
// Minimal React calling shim for verifying client.js without a browser DOM
// ---------------------------------------------------------------------------
class ComponentShim {
  constructor(props) {
    this.props = props
    this.state = {}
  }
  setState(patch) {
    this.state = { ...this.state, ...(typeof patch === 'function' ? patch(this.state) : patch) }
  }
}

const FragmentShim = Symbol('Fragment')

const ReactShim = {
  Component: ComponentShim,
  Fragment: FragmentShim,
  createElement(type, props, ...children) {
    const flat = children.length === 0 ? undefined : children.length === 1 ? children[0] : children
    return { type, props: { ...(props ?? {}), ...(flat === undefined ? {} : { children: flat }) } }
  },
  useState(initial) {
    return [typeof initial === 'function' ? initial() : initial, () => {}]
  },
  useMemo(factory) {
    return factory()
  },
  useCallback(fn) {
    return fn
  },
  useRef(initial) {
    return { current: initial }
  },
  useEffect() {},
  useSyncExternalStore(_subscribe, getSnapshot) {
    return getSnapshot()
  },
}

let captured = null
globalThis.window = {
  __ModuleLoader__: {
    load(definition) {
      captured = definition
    },
  },
}
globalThis.fetch = async () => ({
  ok: true,
  status: 200,
  async json() { return { ok: true, value: { repos: [], primaryRepo: null } } },
})

await import('../client.js')

const plugin = captured.factory((specifier) => {
  if (specifier === 'react') return ReactShim
  throw new Error(`Unexpected require(${specifier})`)
})

function translate(key, params) {
  if (!params) return key
  return `${key}(${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(',')})`
}

function fakeCtx(options = {}) {
  const registrations = []
  const localeRegistrations = []
  const effects = []
  const injectRequests = []
  const services = { ...(options.services ?? {}) }
  const ctx = {
    effect(fn, label) {
      const dispose = fn()
      effects.push({ label, dispose })
      return dispose
    },
    get(name) { return services[name] },
    inject(deps, callback) {
      const req = { deps, callback, invoked: false }
      injectRequests.push(req)
      if (deps.every(name => services[name] !== undefined)) {
        req.invoked = true
        callback({ ...ctx, sidebarRightTabs: services.sidebarRightTabs })
      }
      return () => {}
    },
    locale: {
      bind() { return translate },
      register(ns, dicts) {
        localeRegistrations.push({ ns, dicts })
        return () => {}
      },
    },
    slots: {
      inject(slotKey, callback) {
        const dispose = callback()
        effects.push({ label: `slot:${slotKey}`, dispose })
        return () => {}
      },
      register(opts, component) {
        registrations.push({ options: opts, component })
        return () => {}
      },
    },
  }
  return { ctx, registrations, localeRegistrations, effects, injectRequests, services }
}

function walk(el, visit) {
  if (el === null || el === undefined || typeof el !== 'object') return
  if (Array.isArray(el)) {
    for (const item of el) walk(item, visit)
    return
  }
  visit(el)
  if (typeof el.type === 'function') {
    if (el.type.prototype && typeof el.type.prototype.render === 'function') {
      const inst = new el.type(el.props)
      walk(inst.render(), visit)
    } else {
      walk(el.type(el.props), visit)
    }
    return
  }
  if (el.props !== undefined) walk(el.props.children, visit)
}

function byClass(root, cls) {
  const found = []
  walk(root, el => {
    if (typeof el.props?.className === 'string' && el.props.className.split(/\s+/).includes(cls)) {
      found.push(el)
    }
  })
  return found
}

describe('Client Git Graph plugin', () => {
  it('registers with window.__ModuleLoader__ cleanly', () => {
    assert.ok(captured)
    assert.equal(captured.id, '@local/dsh-git-graph')
    assert.deepEqual(plugin.inject, ['slots', 'locale'])
    assert.equal(typeof plugin.apply, 'function')
  })

  it('registers dictionaries, slots, and deferred sidebarRightTabs type with cleanups', () => {
    const env = fakeCtx()
    plugin.apply(env.ctx)

    // Locale registration
    assert.equal(env.localeRegistrations.length, 1)
    assert.equal(env.localeRegistrations[0].ns, 'git-graph')
    assert.ok(env.localeRegistrations[0].dicts.en['tab.title'])
    assert.ok(env.localeRegistrations[0].dicts.zh['tab.title'])

    // Slots
    const byName = new Map(env.registrations.map(r => [r.options.name, r.options]))
    assert.equal(byName.get('sidebar.right.pane.tab').key, '@local/dsh-git-graph')
    assert.equal(byName.get('sidebar.right.pane.tab.title').key, '@local/dsh-git-graph')
    assert.equal(byName.get('conversation.session.header.utilities').id, 'git-graph')

    // Deferred sidebarRightTabs registration
    assert.equal(env.injectRequests.length, 1)
    assert.deepEqual(env.injectRequests[0].deps, ['sidebarRightTabs'])
    assert.equal(env.injectRequests[0].invoked, false)

    const registeredTabs = []
    env.services.sidebarRightTabs = {
      register(def) { registeredTabs.push(def); return () => {} },
    }
    env.injectRequests[0].callback({ ...env.ctx, sidebarRightTabs: env.services.sidebarRightTabs })
    assert.equal(registeredTabs.length, 1)
    assert.equal(registeredTabs[0].id, '@local/dsh-git-graph')
    assert.equal(registeredTabs[0].kind, 'git-graph')
    assert.equal(registeredTabs[0].guide.length, 1)
    assert.equal(registeredTabs[0].guide[0].id, 'git-graph')

    // Every effect has a cleanup function
    for (const effect of env.effects) {
      assert.equal(typeof effect.dispose, 'function', `effect ${effect.label} has disposer`)
      effect.dispose()
    }
  })

  it('toggles right sidebar smartly: open -> switch from other tab -> hide when already active', () => {
    const calls = []
    const state = { expanded: false, activeKind: 'files' }
    const sidebar = {
      isExpanded: () => state.expanded,
      active: () => ({ id: `tab-${state.activeKind}`, kind: state.activeKind }),
      openTab(kind) {
        calls.push(`open:${kind}`)
        state.expanded = true
        state.activeKind = kind
      },
      hide(id) {
        calls.push(`hide:${id}`)
        state.expanded = false
      },
      toggleExpanded() {
        calls.push('toggle')
        state.expanded = !state.expanded
      },
    }

    const env = fakeCtx({ services: { sidebarRight: sidebar } })
    plugin.apply(env.ctx)
    const headerEntry = env.registrations.find(r => r.options.name === 'conversation.session.header.utilities')
    const injected = headerEntry.options.inject()

    // 1. Collapsed -> opens git-graph
    assert.equal(injected.isActive(), false)
    injected.toggleTab()
    assert.equal(injected.isActive(), true)

    // 2. Expanded with another tab active -> switches to git-graph instead of collapsing
    state.activeKind = 'files'
    assert.equal(injected.isActive(), false)
    injected.toggleTab()
    assert.equal(state.expanded, true)
    assert.equal(state.activeKind, 'git-graph')

    // 3. Expanded with git-graph already active -> hides git-graph
    injected.toggleTab()
    assert.equal(state.expanded, false)

    assert.deepEqual(calls, ['open:git-graph', 'open:git-graph', 'hide:tab-git-graph'])
    for (const effect of env.effects) effect.dispose()
  })

  it('renders tab body, tab title, and header button cleanly for workspace and no-workspace sessions', () => {
    const env = fakeCtx()
    plugin.apply(env.ctx)

    const bodyComp = env.registrations.find(r => r.options.name === 'sidebar.right.pane.tab').component
    const titleComp = env.registrations.find(r => r.options.name === 'sidebar.right.pane.tab.title').component
    const headerComp = env.registrations.find(r => r.options.name === 'conversation.session.header.utilities').component

    // No workspace
    const noWs = bodyComp({
      t: translate,
      sessionId: 's1',
      useSessions: sel => sel({ byId: { s1: {} }, projectionsBySession: {} }),
    })
    assert.equal(byClass(noWs, 'gg_state_title')[0].props.children, 'state.noWorkspace')

    // With projected workingDirectory (worktree)
    const withWs = bodyComp({
      t: translate,
      sessionId: 's1',
      useSessions: sel => sel({
        byId: { s1: { cwd: '/repo' } },
        projectionsBySession: { s1: { values: { workingDirectory: '/repo-worktree' } } },
      }),
      useTabInfo: () => ({ tab: { actions: { bindCommands: () => () => {}, openResource: () => {} } } }),
    })
    assert.equal(byClass(withWs, 'gg_toolbar').length, 1)

    // Tab title & header button
    const titleEl = titleComp({
      t: translate,
      sessionId: 's1',
      useSessions: sel => sel({ byId: { s1: { cwd: '/repo' } }, projectionsBySession: {} }),
    })
    assert.equal(byClass(titleEl, 'gg_tab_title_text')[0].props.children, 'tab.title')

    const headerEl = headerComp({
      t: translate,
      sessionId: 's1',
      useSessions: sel => sel({ byId: { s1: { cwd: '/repo' } }, projectionsBySession: {} }),
      isActive: () => false,
      toggleTab: () => {},
    })
    assert.equal(byClass(headerEl, 'gg_header_label')[0].props.children, 'header.button')

    for (const effect of env.effects) effect.dispose()
  })

  it('executes full interactive render pass (graph rows, SVG cells, ref pills, uncommitted row, commit details, unified & split diffs)', async () => {
    // Stateful mini-React runner for a single root component so async effects update state
    let hookStates = []
    let hookIndex = 0
    let pendingEffects = []
    let currentEl = null

    const statefulReact = {
      Component: ComponentShim,
      Fragment: FragmentShim,
      createElement: ReactShim.createElement,
      useState(initial) {
        const idx = hookIndex++
        if (!(idx in hookStates)) {
          hookStates[idx] = typeof initial === 'function' ? initial() : initial
        }
        const setState = (next) => {
          hookStates[idx] = typeof next === 'function' ? next(hookStates[idx]) : next
        }
        return [hookStates[idx], setState]
      },
      useMemo(factory) {
        const idx = hookIndex++
        hookStates[idx] = factory()
        return hookStates[idx]
      },
      useCallback(fn) {
        return fn
      },
      useRef(initial) {
        const idx = hookIndex++
        if (!(idx in hookStates)) hookStates[idx] = { current: initial }
        return hookStates[idx]
      },
      useEffect(fn, deps) {
        const idx = hookIndex++
        const prev = hookStates[idx]
        const changed = !prev || !deps || !prev.deps || deps.length !== prev.deps.length || deps.some((d, i) => d !== prev.deps[i])
        if (changed) {
          hookStates[idx] = { deps }
          pendingEffects.push(fn)
        }
      },
      useSyncExternalStore(_sub, getSnap) {
        return getSnap()
      },
    }

    const mockGraph = {
      repoPath: '/mock/repo',
      repoName: 'repo',
      status: {
        headOid: 'aaaa1111bbbb2222cccc3333dddd4444eeee5555',
        headBranch: 'main',
        detached: false,
        unborn: false,
        upstream: 'origin/main',
        ahead: 1,
        behind: 2,
        operation: null,
        staged: [{ path: 'staged.js', status: 'M', code: 'M.' }],
        unstaged: [{ path: 'unstaged.js', status: 'M', code: '.M' }],
        untracked: [{ path: 'new.txt', status: '?', code: '??' }],
        conflicts: [],
        totalChanges: 3,
      },
      branches: [{ name: 'main', hash: 'aaaa1111bbbb2222cccc3333dddd4444eeee5555', current: true, upstream: 'origin/main' }],
      remoteBranches: [{ name: 'origin/main', remote: 'origin', branchName: 'main', hash: 'aaaa1111bbbb2222cccc3333dddd4444eeee5555' }],
      tags: [{ name: 'v1.0.0', hash: 'bbbb2222cccc3333dddd4444eeee5555ffff6666', annotated: true, subject: 'v1' }],
      remotes: [{ name: 'origin', fetchUrl: 'git@example/repo.git', pushUrl: 'git@example/repo.git' }],
      stashes: [],
      commits: [
        {
          hash: 'aaaa1111bbbb2222cccc3333dddd4444eeee5555',
          shortHash: 'aaaa111',
          parents: ['bbbb2222cccc3333dddd4444eeee5555ffff6666', 'cccc3333dddd4444eeee5555ffff6666aaaa1111'],
          author: 'Alice',
          authorEmail: 'alice@example.com',
          authorDate: 1700000100,
          committer: 'Alice',
          committerEmail: 'alice@example.com',
          date: 1700000100,
          subject: 'Merge feat into main',
          isStash: false,
          refs: [
            { type: 'head', name: 'main', current: true, upstream: 'origin/main' },
            { type: 'remote', name: 'origin/main', remote: 'origin', branchName: 'main' },
          ],
        },
        {
          hash: 'cccc3333dddd4444eeee5555ffff6666aaaa1111',
          shortHash: 'cccc333',
          parents: ['bbbb2222cccc3333dddd4444eeee5555ffff6666'],
          author: 'Bob',
          authorEmail: 'bob@example.com',
          authorDate: 1700000050,
          committer: 'Bob',
          committerEmail: 'bob@example.com',
          date: 1700000050,
          subject: 'Feature commit',
          isStash: false,
          refs: [],
        },
        {
          hash: 'bbbb2222cccc3333dddd4444eeee5555ffff6666',
          shortHash: 'bbbb222',
          parents: [],
          author: 'Alice',
          authorEmail: 'alice@example.com',
          authorDate: 1700000000,
          committer: 'Alice',
          committerEmail: 'alice@example.com',
          date: 1700000000,
          subject: 'Initial commit',
          isStash: false,
          refs: [{ type: 'tag', name: 'v1.0.0', annotated: true, subject: 'v1' }],
        },
      ],
      hasMore: false,
      skip: 0,
      limit: 200,
      order: 'date',
    }

    const prevFetch = globalThis.fetch
    globalThis.fetch = async (_url, init) => {
      const req = JSON.parse(init.body)
      let value
      if (req.op === 'discover') {
        value = { sessionCwd: '/mock/repo', primaryRepo: '/mock/repo', repos: [{ path: '/mock/repo', name: 'repo', relative: '.', isPrimary: true }] }
      } else if (req.op === 'graph') {
        value = mockGraph
      } else if (req.op === 'commitDetails') {
        value = {
          ...mockGraph.commits[0],
          body: 'Detailed commit body',
          files: [{ path: 'src/app.js', status: 'M', insertions: 2, deletions: 1, binary: false }],
          stats: { filesChanged: 1, insertions: 2, deletions: 1 },
        }
      } else if (req.op === 'fileDiff') {
        value = {
          filePath: 'src/app.js',
          oldPath: null,
          binary: false,
          truncated: false,
          hunks: [{
            header: '@@ -1,2 +1,3 @@',
            oldStart: 1,
            oldCount: 2,
            newStart: 1,
            newCount: 3,
            lines: [
              { type: 'context', oldNum: 1, newNum: 1, text: 'const x = 1' },
              { type: 'del', oldNum: 2, newNum: null, text: 'const y = 2' },
              { type: 'add', oldNum: null, newNum: 2, text: 'const y = 9' },
              { type: 'add', oldNum: null, newNum: 3, text: 'export { x, y }' },
            ],
          }],
        }
      } else {
        value = { output: 'ok' }
      }
      return { ok: true, status: 200, async json() { return { ok: true, value } } }
    }

    try {
      const statefulPlugin = captured.factory((spec) => {
        if (spec === 'react') return statefulReact
        throw new Error(`Unexpected require(${spec})`)
      })
      const env = fakeCtx()
      statefulPlugin.apply(env.ctx)
      const bodyComp = env.registrations.find(r => r.options.name === 'sidebar.right.pane.tab').component

      // Render helper that recursively expands function components cleanly
      const renderTree = (props) => {
        hookIndex = 0
        pendingEffects = []
        const root = bodyComp(props)
        // Walk and render root workspace + children (using stateless ReactShim for leaf components)
        const expand = (el) => {
          if (!el || typeof el !== 'object') return el
          if (Array.isArray(el)) return el.map(expand)
          if (typeof el.type === 'function') {
            if (el.type.prototype && typeof el.type.prototype.render === 'function') {
              const inst = new el.type(el.props)
              return expand(inst.render())
            }
            // Only the root GitGraphWorkspace uses persistent hook slots; nested stateless renders don't collide
            const savedIdx = hookIndex
            const isRoot = el.type.name === 'GitGraphWorkspace' || el.type.name === 'GitGraphTabBody'
            if (!isRoot) {
              // Give subcomponents their own fresh isolated hook pass
              const prevStates = hookStates
              const prevPending = pendingEffects
              hookStates = []
              hookIndex = 0
              pendingEffects = []
              const out = expand(el.type(el.props))
              hookStates = prevStates
              hookIndex = savedIdx
              pendingEffects = prevPending
              return out
            }
            return expand(el.type(el.props))
          }
          if (el.props && el.props.children !== undefined) {
            return { ...el, props: { ...el.props, children: expand(el.props.children) } }
          }
          return el
        }
        currentEl = expand(root)
        const effectsToRun = [...pendingEffects]
        pendingEffects = []
        for (const fn of effectsToRun) fn()
        return currentEl
      }

      const props = {
        t: translate,
        sessionId: 's1',
        useSessions: sel => sel({ byId: { s1: { cwd: '/mock/repo' } }, projectionsBySession: {} }),
        useTabInfo: () => ({ tab: { actions: { bindCommands: () => () => {}, openResource: () => {} } } }),
      }

      // Pass 1: mount -> triggers discover
      renderTree(props)
      await new Promise(r => setTimeout(r, 15))
      // Pass 2: activeRepo set -> triggers graph load
      renderTree(props)
      await new Promise(r => setTimeout(r, 15))
      // Pass 3: graph loaded -> renders Uncommitted row + 3 commits + combined ref pills + SVG cells!
      const loaded = renderTree(props)

      const rows = byClass(loaded, 'gg_row')
      assert.equal(rows.length, 4, '1 uncommitted row + 3 commits')
      assert.equal(byClass(loaded, 'gg_svg').length, 4, 'each row renders an SVG graph cell')
      assert.ok(byClass(loaded, 'gg_ref_current').length === 1, 'current branch pill highlighted')
      assert.ok(byClass(loaded, 'gg_ref_remote_tail').length === 1, 'combined local+remote pill rendered')
      assert.ok(byClass(loaded, 'gg_ref_tag').length === 1, 'tag pill rendered')

      // Click commit row 1 (Merge commit) -> opens Commit Details + loads diff
      rows[1].props.onClick({ metaKey: false, ctrlKey: false, shiftKey: false })
      await new Promise(r => setTimeout(r, 15))
      const withDetails = renderTree(props)
      assert.equal(byClass(withDetails, 'gg_detail').length, 1, 'details drawer rendered')
      assert.equal(byClass(withDetails, 'gg_diff_table').length, 1, 'diff table rendered')
      assert.equal(byClass(withDetails, 'gg_diff_inline').length, 2, 'inline character diff highlights rendered for old and new lines')

      // Switch to Side-by-Side (split) diff mode
      const splitBtn = byClass(withDetails, 'gg_seg_btn').find(b => b.props.children === 'diff.split')
      assert.ok(splitBtn, 'split diff toggle button present')
      splitBtn.props.onClick()
      const withSplitDiff = renderTree(props)
      assert.equal(byClass(withSplitDiff, 'gg_diff_split').length, 1, 'side-by-side split diff table rendered')
      assert.equal(byClass(withSplitDiff, 'gg_diff_inline').length, 2, 'inline highlights rendered in split mode too')

      // Click Uncommitted Changes row (row 0) -> opens Working Tree view with commit box
      rows[0].props.onClick({ metaKey: false, ctrlKey: false, shiftKey: false })
      await new Promise(r => setTimeout(r, 15))
      const withWt = renderTree(props)
      assert.equal(byClass(withWt, 'gg_wt_commit').length, 1, 'working tree commit box rendered')

      for (const effect of env.effects) effect.dispose()
    } finally {
      globalThis.fetch = prevFetch
    }
  })
})
