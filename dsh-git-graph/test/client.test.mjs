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

    // Slots (main Git Graph tab + independent Diff tab + session header button)
    const paneTabs = env.registrations.filter(r => r.options.name === 'sidebar.right.pane.tab').map(r => r.options.key)
    const paneTitles = env.registrations.filter(r => r.options.name === 'sidebar.right.pane.tab.title').map(r => r.options.key)
    assert.deepEqual(paneTabs, ['@local/dsh-git-graph', '@local/dsh-git-graph/diff'])
    assert.deepEqual(paneTitles, ['@local/dsh-git-graph', '@local/dsh-git-graph/diff'])
    const headerSlot = env.registrations.find(r => r.options.name === 'conversation.session.header.utilities')
    assert.equal(headerSlot.options.id, 'git-graph')

    // Deferred sidebarRightTabs registration (Graph tab + Diff tab)
    assert.equal(env.injectRequests.length, 1)
    assert.deepEqual(env.injectRequests[0].deps, ['sidebarRightTabs'])
    assert.equal(env.injectRequests[0].invoked, false)

    const registeredTabs = []
    env.services.sidebarRightTabs = {
      register(def) { registeredTabs.push(def); return () => {} },
    }
    env.injectRequests[0].callback({ ...env.ctx, sidebarRightTabs: env.services.sidebarRightTabs })
    assert.equal(registeredTabs.length, 2)
    assert.equal(registeredTabs[0].id, '@local/dsh-git-graph')
    assert.equal(registeredTabs[0].kind, 'git-graph')
    assert.equal(registeredTabs[0].keepMounted, true)
    assert.equal(registeredTabs[0].guide.length, 1)
    assert.equal(registeredTabs[0].guide[0].id, 'git-graph')

    const diffDef = registeredTabs[1]
    assert.equal(diffDef.id, '@local/dsh-git-graph/diff')
    assert.equal(diffDef.kind, 'git-graph-diff')
    assert.equal(diffDef.keepMounted, true)
    assert.deepEqual(diffDef.patterns, ['dsh-resource://git-graph-diff/**'])
    const validCommitAddr = 'dsh-resource://git-graph-diff/v1/commit/aaaa1111bbbb/commit/%2Fmock%2Frepo/src%2Fapp.js/none'
    const validWorkingAddr = 'dsh-resource://git-graph-diff/v1/working/staged/worktree/%2Fmock%2Frepo/staged.js/none'
    assert.equal(diffDef.canOpen(validCommitAddr), true)
    assert.equal(diffDef.canOpen(validWorkingAddr), true)
    assert.equal(diffDef.canOpen('dsh-resource://git-graph-diff/v1/bad'), false)
    assert.equal(diffDef.title(validCommitAddr), 'app.js (aaaa111)')
    assert.equal(diffDef.title(validWorkingAddr), 'staged.js (diff.badge.staged)')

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

  it('executes full interactive render pass (graph rows, details without embedded diff, clicking file opens independent Side-by-Side Diff tab)', async () => {
    // Stateful mini-React runner with per-instance hook arrays & proper deps memoization
    let hookStates = []
    let hookIndex = 0
    let pendingEffects = []
    let currentEl = null

    const depsChanged = (prevDeps, nextDeps) => (
      !prevDeps || !nextDeps || prevDeps.length !== nextDeps.length || nextDeps.some((d, i) => d !== prevDeps[i])
    )

    const statefulReact = {
      Component: ComponentShim,
      Fragment: FragmentShim,
      createElement: ReactShim.createElement,
      useState(initial) {
        const states = hookStates
        const idx = hookIndex++
        if (!(idx in states)) {
          states[idx] = typeof initial === 'function' ? initial() : initial
        }
        const setState = (next) => {
          states[idx] = typeof next === 'function' ? next(states[idx]) : next
        }
        return [states[idx], setState]
      },
      useMemo(factory, deps) {
        const states = hookStates
        const idx = hookIndex++
        const prev = states[idx]
        if (!prev || depsChanged(prev.deps, deps)) {
          states[idx] = { deps, value: factory() }
        }
        return states[idx].value
      },
      useCallback(fn, deps) {
        const states = hookStates
        const idx = hookIndex++
        const prev = states[idx]
        if (!prev || depsChanged(prev.deps, deps)) {
          states[idx] = { deps, value: fn }
        }
        return states[idx].value
      },
      useRef(initial) {
        const states = hookStates
        const idx = hookIndex++
        if (!(idx in states)) states[idx] = { current: initial }
        return states[idx]
      },
      useEffect(fn, deps) {
        const states = hookStates
        const idx = hookIndex++
        const prev = states[idx]
        if (!prev || depsChanged(prev.deps, deps)) {
          states[idx] = { deps }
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

    const fetchLog = []
    const prevFetch = globalThis.fetch
    globalThis.fetch = async (_url, init) => {
      const req = JSON.parse(init.body)
      fetchLog.push(req)
      let value
      if (req.op === 'discover') {
        value = { sessionCwd: '/mock/repo', primaryRepo: '/mock/repo', repos: [{ path: '/mock/repo', name: 'repo', relative: '.', isPrimary: true }] }
      } else if (req.op === 'graph') {
        value = mockGraph
      } else if (req.op === 'commitDetails') {
        const match = mockGraph.commits.find(c => c.hash === req.hash) ?? mockGraph.commits[0]
        value = {
          ...match,
          body: `Detailed body for ${match.shortHash}`,
          files: [{ path: 'src/app.js', status: 'M', insertions: 2, deletions: 1, binary: false }],
          stats: { filesChanged: 1, insertions: 2, deletions: 1 },
        }
      } else if (req.op === 'fileDiff') {
        value = {
          filePath: 'src/app.js',
          oldPath: null,
          binary: false,
          truncated: false,
          fullContext: req.contextLines === 'all',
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
      const bodyComp = env.registrations.find(r => r.options.name === 'sidebar.right.pane.tab' && r.options.key === '@local/dsh-git-graph').component
      const diffBodyComp = env.registrations.find(r => r.options.name === 'sidebar.right.pane.tab' && r.options.key === '@local/dsh-git-graph/diff').component
      const diffTitleComp = env.registrations.find(r => r.options.name === 'sidebar.right.pane.tab.title' && r.options.key === '@local/dsh-git-graph/diff').component

      // Render helper that gives each mounted root tab its own isolated hook state array
      const makeRenderer = (RootComp, rootNames) => {
        const instanceStates = []
        return (props) => {
          hookStates = instanceStates
          hookIndex = 0
          pendingEffects = []
          const root = RootComp(props)
          // Walk and render root workspace + children (isolated hooks for leaf components)
          const expand = (el) => {
            if (!el || typeof el !== 'object') return el
            if (Array.isArray(el)) return el.map(expand)
            if (typeof el.type === 'function') {
              if (el.type.prototype && typeof el.type.prototype.render === 'function') {
                const inst = new el.type(el.props)
                return expand(inst.render())
              }
              const savedIdx = hookIndex
              const isRoot = rootNames.has(el.type.name)
              if (!isRoot) {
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
      }

      const renderGraphTree = makeRenderer(bodyComp, new Set(['GitGraphWorkspace', 'GitGraphTabBody']))
      const openedResources = []
      const props = {
        t: translate,
        sessionId: 's1',
        useSessions: sel => sel({ byId: { s1: { cwd: '/mock/repo' } }, projectionsBySession: {} }),
        useTabInfo: () => ({
          tab: {
            actions: {
              bindCommands: () => () => {},
              openResource: (addr) => { openedResources.push(addr) },
            },
          },
        }),
      }

      // Pass 1: mount -> triggers discover
      renderGraphTree(props)
      await new Promise(r => setTimeout(r, 15))
      // Pass 2: activeRepo set -> triggers graph load
      renderGraphTree(props)
      await new Promise(r => setTimeout(r, 15))
      // Pass 3: graph loaded -> renders Uncommitted row + 3 commits + combined ref pills + SVG cells!
      const loaded = renderGraphTree(props)

      const rows = byClass(loaded, 'gg_row')
      assert.equal(rows.length, 4, '1 uncommitted row + 3 commits')
      assert.equal(byClass(loaded, 'gg_svg').length, 4, 'each row renders an SVG graph cell')
      assert.ok(byClass(loaded, 'gg_ref_current').length === 1, 'current branch pill highlighted')
      assert.ok(byClass(loaded, 'gg_ref_remote_tail').length === 1, 'combined local+remote pill rendered')
      assert.ok(byClass(loaded, 'gg_ref_tag').length === 1, 'tag pill rendered')

      // Click commit row 1 (Merge commit) -> expands inline directly below row 1 with continuous SVG rails!
      rows[1].props.onClick({ metaKey: false, ctrlKey: false, shiftKey: false })
      await new Promise(r => setTimeout(r, 15))
      const withDetails = renderGraphTree(props)
      const inlinePanels1 = byClass(withDetails, 'gg_inline_row')
      assert.equal(inlinePanels1.length, 1, 'exactly one inline expanded panel rendered')
      assert.equal(inlinePanels1[0].props['data-expanded-hash'], mockGraph.commits[0].hash)
      assert.equal(byClass(withDetails, 'gg_svg_cont').length, 1, 'continuous SVG graph rails rendered alongside expanded panel')
      assert.equal(byClass(withDetails, 'gg_detail').length, 1, 'details card rendered inline')
      assert.equal(byClass(withDetails, 'gg_detail_head').length, 0, 'no redundant top commit-message header in commit details')
      assert.equal(byClass(withDetails, 'gg_detail_resizer').length, 1, 'draggable vertical divider rendered between commit message and file list')
      assert.equal(byClass(withDetails, 'gg_inline_resizer_b').length, 1, 'draggable bottom edge resizer rendered on inline details')
      assert.equal(byClass(withDetails, 'gg_close_desktop').length, 1, 'desktop close button in top-right of files bar')
      assert.equal(byClass(withDetails, 'gg_close_mobile').length, 1, 'mobile close button in top-right of commit header row')
      assert.equal(byClass(withDetails, 'gg_commit_body')[0].props.children, 'Merge feat into main\n\nDetailed body for aaaa111')

      // Drag bottom edge resizer and verify strict clamping between 1/5 (20%) and 2/3 (66.67%) of page height
      const winListeners = new Map()
      const prevWinHeight = globalThis.window.innerHeight
      const prevAddListener = globalThis.window.addEventListener
      const prevRemoveListener = globalThis.window.removeEventListener
      globalThis.window.innerHeight = 900
      globalThis.window.addEventListener = (type, fn) => { winListeners.set(type, fn) }
      globalThis.window.removeEventListener = (type) => { winListeners.delete(type) }
      try {
        const bottomResizer = byClass(withDetails, 'gg_inline_resizer_b')[0]
        bottomResizer.props.onMouseDown({ clientY: 300, preventDefault() {}, stopPropagation() {} })
        // Drag far down -> clamps to max 2/3 (600px of 900px = 66.67vh)
        winListeners.get('mousemove')({ clientY: 2000 })
        winListeners.get('mouseup')()
        const maxDragged = renderGraphTree(props)
        assert.match(byClass(maxDragged, 'gg_inline_card')[0].props.style.height, /66\.67vh|600px/)

        // Drag far up -> clamps to min 1/5 (180px of 900px = 20.00vh)
        byClass(maxDragged, 'gg_inline_resizer_b')[0].props.onMouseDown({ clientY: 600, preventDefault() {}, stopPropagation() {} })
        winListeners.get('mousemove')({ clientY: -500 })
        winListeners.get('mouseup')()
        const minDragged = renderGraphTree(props)
        assert.match(byClass(minDragged, 'gg_inline_card')[0].props.style.height, /20\.00vh|180px/)

        // Double click resets height back to default 36%
        byClass(minDragged, 'gg_inline_resizer_b')[0].props.onDoubleClick()
        renderGraphTree(props)
      } finally {
        globalThis.window.innerHeight = prevWinHeight
        globalThis.window.addEventListener = prevAddListener
        globalThis.window.removeEventListener = prevRemoveListener
      }
      assert.equal(byClass(withDetails, 'gg_diff_table').length, 0, 'no embedded diff table inside inline details')
      const commitFiles = byClass(withDetails, 'gg_ffile')
      assert.equal(commitFiles.length, 1, 'changed file row rendered in commit details')

      // Click the changed file -> opens an independent git-graph-diff tab via openResource!
      commitFiles[0].props.onClick()
      assert.equal(openedResources.length, 1)
      const openedCommitDiffAddr = openedResources[0]
      assert.ok(openedCommitDiffAddr.startsWith('dsh-resource://git-graph-diff/v1/commit/aaaa1111bbbb2222cccc3333dddd4444eeee5555/commit/'))
      assert.ok(openedCommitDiffAddr.includes('src%2Fapp.js'))

      // Simulate switching back to Git Graph after unmount/remount: restores opened commit without refetching!
      const fetchesBeforeGraphRemount = fetchLog.length
      const renderGraphRemounted = makeRenderer(bodyComp, new Set(['GitGraphWorkspace', 'GitGraphTabBody']))
      const remountedGraph = renderGraphRemounted(props)
      await new Promise(r => setTimeout(r, 15))
      assert.equal(fetchLog.length, fetchesBeforeGraphRemount, 'remounting Git Graph uses cache and does NOT re-fetch')
      assert.equal(byClass(remountedGraph, 'gg_inline_row').length, 1, 'previously expanded inline commit stays open')
      assert.equal(byClass(remountedGraph, 'gg_commit_body')[0].props.children, 'Merge feat into main\n\nDetailed body for aaaa111')
      assert.equal(byClass(remountedGraph, 'gg_ffile').length, 1, 'changed files list stays open for inspecting more files')

      // Click another commit (row 2) -> closes row 1 and expands row 2 (only one expanded at a time!)
      byClass(withDetails, 'gg_row')[2].props.onClick({ metaKey: false, ctrlKey: false, shiftKey: false })
      await new Promise(r => setTimeout(r, 15))
      const withCommit2 = renderGraphTree(props)
      const inlinePanels2 = byClass(withCommit2, 'gg_inline_row')
      assert.equal(inlinePanels2.length, 1, 'still only one commit expanded at a time')
      assert.equal(inlinePanels2[0].props['data-expanded-hash'], mockGraph.commits[1].hash)
      assert.equal(byClass(withCommit2, 'gg_commit_body')[0].props.children, 'Feature commit\n\nDetailed body for cccc333')

      // Click the same commit (row 2) again -> collapses it!
      byClass(withCommit2, 'gg_row')[2].props.onClick({ metaKey: false, ctrlKey: false, shiftKey: false })
      const afterCollapse = renderGraphTree(props)
      assert.equal(byClass(afterCollapse, 'gg_inline_row').length, 0, 'clicking expanded commit again collapses it')

      // Click Uncommitted Changes row (row 0) -> expands Working Tree view inline below row 0
      byClass(afterCollapse, 'gg_row')[0].props.onClick({ metaKey: false, ctrlKey: false, shiftKey: false })
      await new Promise(r => setTimeout(r, 15))
      const withWt = renderGraphTree(props)
      assert.equal(byClass(withWt, 'gg_inline_row').length, 1)
      assert.equal(byClass(withWt, 'gg_inline_row')[0].props['data-expanded-hash'], '__UNCOMMITTED__')
      assert.equal(byClass(withWt, 'gg_wt_commit').length, 1, 'working tree commit box rendered inline')
      assert.equal(byClass(withWt, 'gg_diff_table').length, 0, 'no embedded diff table in working tree panel')
      const wtFiles = byClass(withWt, 'gg_ffile')
      assert.equal(wtFiles.length, 3, 'staged + unstaged + untracked files listed')
      wtFiles[0].props.onClick()
      assert.equal(openedResources.length, 2)
      assert.ok(openedResources[1].startsWith('dsh-resource://git-graph-diff/v1/working/staged/worktree/'))

      // Click Uncommitted Changes row again -> collapses it!
      byClass(withWt, 'gg_row')[0].props.onClick({ metaKey: false, ctrlKey: false, shiftKey: false })
      const wtCollapsed = renderGraphTree(props)
      assert.equal(byClass(wtCollapsed, 'gg_inline_row').length, 0, 'clicking Uncommitted Changes row again collapses it')

      // Now mount the independent Diff tab with the opened commit diff address!
      const renderDiffTree = makeRenderer(diffBodyComp, new Set(['GitGraphDiffWorkspace', 'GitGraphDiffTabBody']))
      const diffProps = {
        t: translate,
        sessionId: 's1',
        useSessions: sel => sel({ byId: { s1: { cwd: '/mock/repo' } }, projectionsBySession: {} }),
        useTabInfo: () => ({
          tab: {
            contentId: openedCommitDiffAddr,
            navigation: { address: openedCommitDiffAddr, revision: 1 },
            actions: {
              bindCommands: () => () => {},
              openResource: (addr) => { openedResources.push(addr) },
            },
          },
        }),
      }

      // Mount diff tab -> fetches fileDiff
      renderDiffTree(diffProps)
      await new Promise(r => setTimeout(r, 15))
      const diffPage = renderDiffTree(diffProps)

      // Defaults to Side-by-Side (split) diff mode!
      assert.equal(byClass(diffPage, 'gg_diff_split').length, 1, 'defaults to side-by-side split diff table')
      assert.equal(byClass(diffPage, 'gg_diff_side_th').length, 2, 'renders original and modified sticky headers')
      assert.ok(byClass(diffPage, 'gg_d_mid').length > 0, 'renders center divider between left and right panes')
      assert.equal(byClass(diffPage, 'gg_diff_inline').length, 2, 'inline character diff highlights rendered in split mode')

      // Simulate remounting the Diff tab -> uses in-memory cache and does NOT re-fetch!
      const fetchesBeforeDiffRemount = fetchLog.length
      const renderDiffRemounted = makeRenderer(diffBodyComp, new Set(['GitGraphDiffWorkspace', 'GitGraphDiffTabBody']))
      const remountedDiff = renderDiffRemounted(diffProps)
      await new Promise(r => setTimeout(r, 15))
      assert.equal(fetchLog.length, fetchesBeforeDiffRemount, 'remounting Diff tab hits cache and does NOT re-fetch')
      assert.equal(byClass(remountedDiff, 'gg_diff_split').length, 1, 'cached side-by-side diff renders immediately')

      // Switch context dropdown to Full file ('all') -> sends contextLines: 'all', then switching back to 3 hits cache!
      const ctxSelect = byClass(diffPage, 'gg_select_sm')[0]
      assert.ok(ctxSelect, 'context selector rendered')
      const optValues = ctxSelect.props.children.map(o => o.props.value)
      assert.deepEqual(optValues, ['3', '10', '25', 'all'])
      ctxSelect.props.onChange({ target: { value: 'all' } })
      renderDiffTree(diffProps)
      await new Promise(r => setTimeout(r, 15))
      renderDiffTree(diffProps)
      assert.equal(fetchLog[fetchLog.length - 1].op, 'fileDiff')
      assert.equal(fetchLog[fetchLog.length - 1].contextLines, 'all')

      const fetchesAfterAll = fetchLog.length
      ctxSelect.props.onChange({ target: { value: '3' } })
      renderDiffTree(diffProps)
      await new Promise(r => setTimeout(r, 15))
      assert.equal(fetchLog.length, fetchesAfterAll, 'switching context back to 3 hits diff cache with zero fetch')

      // Explicit manual Refresh button forces a fresh fileDiff request
      const refreshBtn = byClass(diffPage, 'gg_iconbtn').find(b => b.props.title === 'common.refresh')
      assert.ok(refreshBtn, 'manual refresh button present on diff page')
      refreshBtn.props.onClick()
      await new Promise(r => setTimeout(r, 15))
      assert.equal(fetchLog.length, fetchesAfterAll + 1, 'manual Refresh button forces fresh fetch')

      // Toggle to Unified diff mode
      const unifiedBtn = byClass(diffPage, 'gg_seg_btn').find(b => b.props.children === 'diff.unified')
      assert.ok(unifiedBtn, 'unified diff toggle button present')
      unifiedBtn.props.onClick()
      const unifiedPage = renderDiffTree(diffProps)
      assert.equal(byClass(unifiedPage, 'gg_diff_unified').length, 1, 'toggles cleanly to unified diff table')
      assert.equal(byClass(unifiedPage, 'gg_diff_inline').length, 2, 'inline highlights rendered in unified mode too')

      // Reset preference back to default split
      const splitBtn = byClass(unifiedPage, 'gg_seg_btn').find(b => b.props.children === 'diff.split')
      splitBtn.props.onClick()

      // Verify independent Diff tab title component
      const diffTitleEl = diffTitleComp({
        t: translate,
        useTabInfo: diffProps.useTabInfo,
      })
      assert.equal(byClass(diffTitleEl, 'gg_tab_title_text')[0].props.children, 'app.js')
      assert.equal(byClass(diffTitleEl, 'gg_tab_branch')[0].props.children, 'aaaa111')

      for (const effect of env.effects) effect.dispose()
    } finally {
      globalThis.fetch = prevFetch
    }
  })

  it('reuses DSH ui-primitives Shiki syntax highlighter and overlays inline character diff highlights cleanly', async () => {
    let hookStates = []
    let hookIndex = 0
    let pendingEffects = []
    const depsChanged = (a, b) => !a || !b || a.length !== b.length || b.some((d, i) => d !== a[i])

    const statefulReact = {
      Component: ComponentShim,
      Fragment: FragmentShim,
      createElement: ReactShim.createElement,
      useState(initial) {
        const states = hookStates
        const idx = hookIndex++
        if (!(idx in states)) states[idx] = typeof initial === 'function' ? initial() : initial
        return [states[idx], next => { states[idx] = typeof next === 'function' ? next(states[idx]) : next }]
      },
      useMemo(factory, deps) {
        const states = hookStates
        const idx = hookIndex++
        const prev = states[idx]
        if (!prev || depsChanged(prev.deps, deps)) states[idx] = { deps, value: factory() }
        return states[idx].value
      },
      useCallback(fn, deps) {
        const states = hookStates
        const idx = hookIndex++
        const prev = states[idx]
        if (!prev || depsChanged(prev.deps, deps)) states[idx] = { deps, value: fn }
        return states[idx].value
      },
      useRef(initial) {
        const states = hookStates
        const idx = hookIndex++
        if (!(idx in states)) states[idx] = { current: initial }
        return states[idx]
      },
      useEffect(fn, deps) {
        const states = hookStates
        const idx = hookIndex++
        const prev = states[idx]
        if (!prev || depsChanged(prev.deps, deps)) {
          states[idx] = { deps }
          pendingEffects.push(fn)
        }
      },
      useSyncExternalStore(_sub, getSnap) {
        return getSnap()
      },
    }

    const requestedLangs = []
    const mockPrimitives = {
      languageForPath(p) {
        if (p.endsWith('.ts') || p.endsWith('.js')) return 'typescript'
        return undefined
      },
      useCodeHighlighter(lang) {
        requestedLangs.push(lang)
        if (!lang) return () => undefined
        return (code) => code.split('\n').map((line) => {
          // Simple deterministic Shiki-shaped token spans matching DSH `--shiki-*` vars
          const m = /^(const|export)(\s+.*)$/.exec(line)
          if (m) {
            return [
              { text: m[1], style: { color: 'var(--shiki-token-keyword)' } },
              { text: m[2], style: { color: 'var(--shiki-foreground)' } },
            ]
          }
          return [{ text: line, style: { color: 'var(--shiki-foreground)' } }]
        })
      },
    }

    const prevFetch = globalThis.fetch
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      async json() {
        return {
          ok: true,
          value: {
            filePath: 'src/index.ts',
            oldPath: null,
            binary: false,
            truncated: false,
            hunks: [{
              header: '@@ -1,2 +1,2 @@',
              oldStart: 1,
              oldCount: 2,
              newStart: 1,
              newCount: 2,
              lines: [
                { type: 'context', oldNum: 1, newNum: 1, text: 'const alpha = 1' },
                { type: 'del', oldNum: 2, newNum: null, text: 'const beta = 2' },
                { type: 'add', oldNum: null, newNum: 2, text: 'const beta = 9' },
              ],
            }],
          },
        }
      },
    })

    try {
      const hiPlugin = captured.factory((spec) => {
        if (spec === 'react') return statefulReact
        if (spec === '@deepseek-ai/dsh-client-ui-primitives') return mockPrimitives
        throw new Error(`Unexpected require(${spec})`)
      })
      const env = fakeCtx()
      hiPlugin.apply(env.ctx)
      const diffBodyComp = env.registrations.find(r => r.options.name === 'sidebar.right.pane.tab' && r.options.key === '@local/dsh-git-graph/diff').component

      const instanceStates = []
      const render = (props) => {
        hookStates = instanceStates
        hookIndex = 0
        pendingEffects = []
        const root = diffBodyComp(props)
        const expand = (el) => {
          if (!el || typeof el !== 'object') return el
          if (Array.isArray(el)) return el.map(expand)
          if (typeof el.type === 'function') {
            if (el.type.prototype?.render) return expand(new el.type(el.props).render())
            const isRoot = el.type.name === 'GitGraphDiffWorkspace' || el.type.name === 'GitGraphDiffTabBody'
            if (!isRoot) {
              const prevS = hookStates; const prevI = hookIndex; const prevP = pendingEffects
              hookStates = []; hookIndex = 0; pendingEffects = []
              const out = expand(el.type(el.props))
              hookStates = prevS; hookIndex = prevI; pendingEffects = prevP
              return out
            }
            return expand(el.type(el.props))
          }
          return el.props?.children !== undefined ? { ...el, props: { ...el.props, children: expand(el.props.children) } } : el
        }
        const tree = expand(root)
        const todo = [...pendingEffects]
        pendingEffects = []
        for (const fn of todo) fn()
        return tree
      }

      const addr = 'dsh-resource://git-graph-diff/v1/commit/aaaa1111/commit/%2Fmock%2Frepo/src%2Findex.ts/none'
      const diffProps = {
        t: translate,
        sessionId: 's1',
        useSessions: sel => sel({ byId: { s1: { cwd: '/mock/repo' } }, projectionsBySession: {} }),
        useTabInfo: () => ({
          tab: {
            contentId: addr,
            navigation: { address: addr, revision: 1 },
            actions: { bindCommands: () => () => {}, openResource: () => {} },
          },
        }),
      }

      render(diffProps)
      await new Promise(r => setTimeout(r, 15))
      const splitTree = render(diffProps)

      assert.ok(requestedLangs.includes('typescript'), 'resolved language via DSH languageForPath')
      const codeSpans = byClass(splitTree, 'gg_diff_code_span')
      assert.equal(codeSpans.length, 4, '2 context cells + 1 deleted cell + 1 added cell all syntax-highlighted')

      // Collect colored token spans and inline-highlighted spans
      const keywordSpans = []
      walk(splitTree, el => {
        if (el.type === 'span' && el.props?.style?.color === 'var(--shiki-token-keyword)') {
          keywordSpans.push(el)
        }
      })
      assert.equal(keywordSpans.length, 4, 'Shiki keyword color token preserved across all 4 code cells')

      const inlineSpans = byClass(splitTree, 'gg_diff_inline')
      assert.equal(inlineSpans.length, 2, 'inline character diff spans rendered on old (2) and new (9)')
      assert.equal(inlineSpans[0].props.children, '2')
      assert.equal(inlineSpans[0].props.style?.color, 'var(--shiki-foreground)', 'inline diff span also preserves Shiki token color')
      assert.equal(inlineSpans[1].props.children, '9')

      // Switch to Unified mode and confirm syntax + inline highlights both stay intact
      const unifiedBtn = byClass(splitTree, 'gg_seg_btn').find(b => b.props.children === 'diff.unified')
      unifiedBtn.props.onClick()
      const unifiedTree = render(diffProps)
      assert.equal(byClass(unifiedTree, 'gg_diff_unified').length, 1)
      assert.equal(byClass(unifiedTree, 'gg_diff_code_span').length, 3, 'context + del + add highlighted in unified mode')
      assert.equal(byClass(unifiedTree, 'gg_diff_inline').length, 2, 'inline character highlights preserved in unified mode')

      for (const effect of env.effects) effect.dispose()
    } finally {
      globalThis.fetch = prevFetch
    }
  })

  it('refreshes uncommitted working-tree diffs from Git Graph refresh, Diff tab refresh, file reopen, and git actions without stale cache', async () => {
    let hookStates = []
    let hookIndex = 0
    let pendingEffects = []
    const depsChanged = (a, b) => !a || !b || a.length !== b.length || b.some((d, i) => d !== a[i])

    const statefulReact = {
      Component: ComponentShim,
      Fragment: FragmentShim,
      createElement: ReactShim.createElement,
      useState(initial) {
        const states = hookStates
        const idx = hookIndex++
        if (!(idx in states)) states[idx] = typeof initial === 'function' ? initial() : initial
        return [states[idx], next => { states[idx] = typeof next === 'function' ? next(states[idx]) : next }]
      },
      useMemo(factory, deps) {
        const states = hookStates
        const idx = hookIndex++
        const prev = states[idx]
        if (!prev || depsChanged(prev.deps, deps)) states[idx] = { deps, value: factory() }
        return states[idx].value
      },
      useCallback(fn, deps) {
        const states = hookStates
        const idx = hookIndex++
        const prev = states[idx]
        if (!prev || depsChanged(prev.deps, deps)) states[idx] = { deps, value: fn }
        return states[idx].value
      },
      useRef(initial) {
        const states = hookStates
        const idx = hookIndex++
        if (!(idx in states)) states[idx] = { current: initial }
        return states[idx]
      },
      useEffect(fn, deps) {
        const states = hookStates
        const idx = hookIndex++
        const prev = states[idx]
        if (!prev || depsChanged(prev.deps, deps)) {
          const prevCleanup = prev?.cleanup
          const entry = { deps, cleanup: null }
          states[idx] = entry
          pendingEffects.push(() => {
            if (typeof prevCleanup === 'function') prevCleanup()
            const cleanup = fn()
            entry.cleanup = typeof cleanup === 'function' ? cleanup : null
          })
        }
      },
      useSyncExternalStore(_sub, getSnap) {
        return getSnap()
      },
    }

    const collectText = (root) => {
      const chunks = []
      const visit = (node) => {
        if (typeof node === 'string' || typeof node === 'number') {
          chunks.push(String(node))
          return
        }
        if (Array.isArray(node)) {
          for (const item of node) visit(item)
          return
        }
        if (node && typeof node === 'object' && node.props && node.props.children !== undefined) {
          visit(node.props.children)
        }
      }
      visit(root)
      return chunks.join('')
    }

    let workingText = 'const value = "v1"'
    const fetchLog = []
    const prevFetch = globalThis.fetch
    globalThis.fetch = async (_url, init) => {
      const req = JSON.parse(init.body)
      fetchLog.push(req)
      let value
      if (req.op === 'discover') {
        value = { sessionCwd: '/mock/repo', primaryRepo: '/mock/repo', repos: [{ path: '/mock/repo', name: 'repo', relative: '.', isPrimary: true }] }
      } else if (req.op === 'graph') {
        value = {
          repoPath: '/mock/repo',
          repoName: 'repo',
          status: {
            headOid: 'aaaa1111bbbb2222cccc3333dddd4444eeee5555',
            headBranch: 'main',
            detached: false,
            unborn: false,
            upstream: null,
            ahead: 0,
            behind: 0,
            operation: null,
            staged: [],
            unstaged: [{ path: 'work.js', status: 'M', code: '.M' }],
            untracked: [],
            conflicts: [],
            totalChanges: 1,
          },
          branches: [{ name: 'main', hash: 'aaaa1111bbbb2222cccc3333dddd4444eeee5555', current: true, upstream: null }],
          remoteBranches: [],
          tags: [],
          remotes: [],
          stashes: [],
          commits: [{
            hash: 'aaaa1111bbbb2222cccc3333dddd4444eeee5555',
            shortHash: 'aaaa111',
            parents: [],
            author: 'Alice',
            authorEmail: 'alice@example.com',
            authorDate: 1700000000,
            committer: 'Alice',
            committerEmail: 'alice@example.com',
            date: 1700000000,
            subject: 'Initial commit',
            isStash: false,
            refs: [{ type: 'head', name: 'main', current: true, upstream: null }],
          }],
          hasMore: false,
          skip: 0,
          limit: 200,
          order: 'date',
        }
      } else if (req.op === 'fileDiff') {
        value = {
          filePath: req.filePath,
          oldPath: null,
          binary: false,
          truncated: false,
          fullContext: req.contextLines === 'all',
          hunks: [{
            header: '@@ -1,1 +1,1 @@',
            oldStart: 1,
            oldCount: 1,
            newStart: 1,
            newCount: 1,
            lines: [
              { type: 'del', oldNum: 1, newNum: null, text: 'const value = "base"' },
              { type: 'add', oldNum: null, newNum: 1, text: workingText },
            ],
          }],
        }
      } else {
        value = { output: 'ok' }
      }
      return { ok: true, status: 200, async json() { return { ok: true, value } } }
    }

    try {
      const pluginInst = captured.factory((spec) => {
        if (spec === 'react') return statefulReact
        throw new Error(`Unexpected require(${spec})`)
      })
      const env = fakeCtx()
      pluginInst.apply(env.ctx)
      const bodyComp = env.registrations.find(r => r.options.name === 'sidebar.right.pane.tab' && r.options.key === '@local/dsh-git-graph').component
      const diffBodyComp = env.registrations.find(r => r.options.name === 'sidebar.right.pane.tab' && r.options.key === '@local/dsh-git-graph/diff').component

      const makeMount = (RootComp, rootNames) => {
        const instanceStates = []
        const render = (props) => {
          hookStates = instanceStates
          hookIndex = 0
          pendingEffects = []
          const root = RootComp(props)
          const expand = (el) => {
            if (!el || typeof el !== 'object') return el
            if (Array.isArray(el)) return el.map(expand)
            if (typeof el.type === 'function') {
              if (el.type.prototype?.render) return expand(new el.type(el.props).render())
              const isRoot = rootNames.has(el.type.name)
              if (!isRoot) {
                const prevS = hookStates; const prevI = hookIndex; const prevP = pendingEffects
                hookStates = []; hookIndex = 0; pendingEffects = []
                const out = expand(el.type(el.props))
                hookStates = prevS; hookIndex = prevI; pendingEffects = prevP
                return out
              }
              return expand(el.type(el.props))
            }
            return el.props?.children !== undefined ? { ...el, props: { ...el.props, children: expand(el.props.children) } } : el
          }
          const tree = expand(root)
          const todo = [...pendingEffects]
          pendingEffects = []
          for (const fn of todo) fn()
          return tree
        }
        const unmount = () => {
          for (const entry of instanceStates) {
            if (entry && typeof entry.cleanup === 'function') entry.cleanup()
          }
        }
        return { render, unmount }
      }

      const graphMount = makeMount(bodyComp, new Set(['GitGraphWorkspace', 'GitGraphTabBody']))
      const opened = []
      const graphProps = {
        t: translate,
        sessionId: 's1',
        useSessions: sel => sel({ byId: { s1: { cwd: '/mock/repo' } }, projectionsBySession: {} }),
        useTabInfo: () => ({
          tab: {
            actions: {
              bindCommands: () => () => {},
              openResource: (addr) => { opened.push(addr) },
            },
          },
        }),
      }

      // Mount Git Graph, load graph, expand Uncommitted Changes, click work.js
      graphMount.render(graphProps)
      await new Promise(r => setTimeout(r, 15))
      graphMount.render(graphProps)
      await new Promise(r => setTimeout(r, 15))
      const loadedGraph = graphMount.render(graphProps)
      byClass(loadedGraph, 'gg_row')[0].props.onClick({ metaKey: false, ctrlKey: false, shiftKey: false })
      const withWt = graphMount.render(graphProps)
      const wtFileRow = byClass(withWt, 'gg_ffile')[0]
      wtFileRow.props.onClick()
      assert.equal(opened.length, 1)
      const workingAddr = opened[0]
      assert.ok(workingAddr.startsWith('dsh-resource://git-graph-diff/v1/working/unstaged/worktree/'))

      // Mount working-tree Diff tab (keepMounted)
      let navRev = 1
      const makeDiffProps = () => ({
        t: translate,
        sessionId: 's1',
        useSessions: sel => sel({ byId: { s1: { cwd: '/mock/repo' } }, projectionsBySession: {} }),
        useTabInfo: () => ({
          tab: {
            contentId: workingAddr,
            navigation: { address: workingAddr, revision: navRev },
            actions: { bindCommands: () => () => {}, openResource: () => {} },
          },
        }),
      })
      const diffMount = makeMount(diffBodyComp, new Set(['GitGraphDiffWorkspace', 'GitGraphDiffTabBody']))
      diffMount.render(makeDiffProps())
      await new Promise(r => setTimeout(r, 15))
      const diffV1 = diffMount.render(makeDiffProps())
      assert.ok(collectText(diffV1).includes('"v1"'), 'initial working diff renders v1')

      // 1. Modify local file -> click Git Graph toolbar Refresh button -> open Diff tab reloads live!
      workingText = 'const value = "v2"'
      const graphRefreshBtn = byClass(withWt, 'gg_iconbtn').find(b => b.props.title === 'common.refresh')
      assert.ok(graphRefreshBtn, 'Git Graph refresh button exists')
      graphRefreshBtn.props.onClick()
      await new Promise(r => setTimeout(r, 15))
      const diffV2 = diffMount.render(makeDiffProps())
      assert.ok(collectText(diffV2).includes('"v2"'), 'Git Graph refresh reloads mounted working-tree diff tab to v2')

      // 2. Modify local file -> click Diff tab Refresh button -> updates to v3, and switching context stays fresh (never stale cache)!
      workingText = 'const value = "v3"'
      const diffRefreshBtn = byClass(diffV2, 'gg_iconbtn').find(b => b.props.title === 'common.refresh')
      assert.ok(diffRefreshBtn, 'Diff tab refresh button exists')
      diffRefreshBtn.props.onClick()
      await new Promise(r => setTimeout(r, 15))
      const diffV3 = diffMount.render(makeDiffProps())
      assert.ok(collectText(diffV3).includes('"v3"'), 'Diff tab refresh reloads working-tree diff to v3')

      workingText = 'const value = "v3-all"'
      const ctxSelect = byClass(diffV3, 'gg_select_sm')[0]
      ctxSelect.props.onChange({ target: { value: 'all' } })
      diffMount.render(makeDiffProps())
      await new Promise(r => setTimeout(r, 15))
      const diffV3All = diffMount.render(makeDiffProps())
      assert.ok(collectText(diffV3All).includes('"v3-all"'), 'switching context to all loads fresh working diff')

      workingText = 'const value = "v3-ctx3"'
      byClass(diffV3All, 'gg_select_sm')[0].props.onChange({ target: { value: '3' } })
      diffMount.render(makeDiffProps())
      await new Promise(r => setTimeout(r, 15))
      const diffV3Back = diffMount.render(makeDiffProps())
      assert.ok(collectText(diffV3Back).includes('"v3-ctx3"'), 'switching context back to 3 never serves stale cached working diff')

      // 3. Modify local file -> click the same file in Git Graph Uncommitted Changes (with nav revision bump) -> reloads ONCE!
      workingText = 'const value = "v4"'
      const fileDiffCountBeforeReclick = fetchLog.filter(r => r.op === 'fileDiff').length
      const withWtLatest = graphMount.render(graphProps)
      byClass(withWtLatest, 'gg_ffile')[0].props.onClick()
      navRev += 1
      diffMount.render(makeDiffProps())
      await new Promise(r => setTimeout(r, 15))
      const diffV4 = diffMount.render(makeDiffProps())
      assert.ok(collectText(diffV4).includes('"v4"'), 're-clicking file in Uncommitted Changes reloads open working diff tab to v4')
      assert.equal(
        fetchLog.filter(r => r.op === 'fileDiff').length,
        fileDiffCountBeforeReclick + 1,
        're-clicking file deduplicates invalidation + navigation.revision into a single fileDiff fetch',
      )

      // 4. Stage action in Git Graph -> reloads open working-tree diff tab!
      workingText = 'const value = "v5-after-action"'
      const stageBtn = byClass(withWtLatest, 'gg_fbtn').find(b => b.props.title === 'wt.stage')
      assert.ok(stageBtn, 'stage button rendered on unstaged file')
      stageBtn.props.onClick({ stopPropagation() {} })
      await new Promise(r => setTimeout(r, 15))
      const diffV5 = diffMount.render(makeDiffProps())
      assert.ok(collectText(diffV5).includes('"v5-after-action"'), 'mutating git action reloads open working-tree diff tab')

      // 5. Close (unmount) Diff tab -> modify file -> reopen Diff tab -> fetches fresh v6 instead of stale cache!
      diffMount.unmount()
      workingText = 'const value = "v6-reopened"'
      const diffMountReopened = makeMount(diffBodyComp, new Set(['GitGraphDiffWorkspace', 'GitGraphDiffTabBody']))
      diffMountReopened.render(makeDiffProps())
      await new Promise(r => setTimeout(r, 15))
      const diffV6 = diffMountReopened.render(makeDiffProps())
      assert.ok(collectText(diffV6).includes('"v6-reopened"'), 'reopening a working-tree diff tab always fetches fresh diff')

      diffMountReopened.unmount()
      graphMount.unmount()
      for (const effect of env.effects) effect.dispose()
    } finally {
      globalThis.fetch = prevFetch
    }
  })

  it('re-discovers newly added or removed sub-repositories on Refresh while preserving active repo selection', async () => {
    let hookStates = []
    let hookIndex = 0
    let pendingEffects = []
    const depsChanged = (a, b) => !a || !b || a.length !== b.length || b.some((d, i) => d !== a[i])

    const statefulReact = {
      Component: ComponentShim,
      Fragment: FragmentShim,
      createElement: ReactShim.createElement,
      useState(initial) {
        const states = hookStates
        const idx = hookIndex++
        if (!(idx in states)) states[idx] = typeof initial === 'function' ? initial() : initial
        return [states[idx], next => { states[idx] = typeof next === 'function' ? next(states[idx]) : next }]
      },
      useMemo(factory, deps) {
        const states = hookStates
        const idx = hookIndex++
        const prev = states[idx]
        if (!prev || depsChanged(prev.deps, deps)) states[idx] = { deps, value: factory() }
        return states[idx].value
      },
      useCallback(fn, deps) {
        const states = hookStates
        const idx = hookIndex++
        const prev = states[idx]
        if (!prev || depsChanged(prev.deps, deps)) states[idx] = { deps, value: fn }
        return states[idx].value
      },
      useRef(initial) {
        const states = hookStates
        const idx = hookIndex++
        if (!(idx in states)) states[idx] = { current: initial }
        return states[idx]
      },
      useEffect(fn, deps) {
        const states = hookStates
        const idx = hookIndex++
        const prev = states[idx]
        if (!prev || depsChanged(prev.deps, deps)) {
          const prevCleanup = prev?.cleanup
          const entry = { deps, cleanup: null }
          states[idx] = entry
          pendingEffects.push(() => {
            if (typeof prevCleanup === 'function') prevCleanup()
            const cleanup = fn()
            entry.cleanup = typeof cleanup === 'function' ? cleanup : null
          })
        }
      },
      useSyncExternalStore(_sub, getSnap) {
        return getSnap()
      },
    }

    const repoEntry = name => ({ path: `/multi/${name}`, name, relative: name, isPrimary: false })
    let discoveredRepos = [repoEntry('repo-a')]
    let emptyWsRepos = []
    const fetchLog = []
    const prevFetch = globalThis.fetch

    const makeGraphFor = (repoPath) => {
      const name = repoPath.split('/').pop()
      return {
        repoPath,
        repoName: name,
        status: {
          headOid: '1111222233334444555566667777888899990000',
          headBranch: 'main',
          detached: false,
          unborn: false,
          upstream: null,
          ahead: 0,
          behind: 0,
          operation: null,
          staged: [],
          unstaged: [],
          untracked: [],
          conflicts: [],
          totalChanges: 0,
        },
        branches: [{ name: 'main', hash: '1111222233334444555566667777888899990000', current: true, upstream: null }],
        remoteBranches: [],
        tags: [],
        remotes: [],
        stashes: [],
        commits: [{
          hash: '1111222233334444555566667777888899990000',
          shortHash: '1111222',
          parents: [],
          author: 'Alice',
          authorEmail: 'alice@example.com',
          authorDate: 1700000000,
          committer: 'Alice',
          committerEmail: 'alice@example.com',
          date: 1700000000,
          subject: `Commit in ${name}`,
          isStash: false,
          refs: [{ type: 'head', name: 'main', current: true, upstream: null }],
        }],
        hasMore: false,
        skip: 0,
        limit: 200,
        order: 'date',
      }
    }

    globalThis.fetch = async (_url, init) => {
      const req = JSON.parse(init.body)
      fetchLog.push(req)
      let value
      if (req.op === 'discover') {
        const list = req.cwd === '/empty-ws' ? emptyWsRepos : discoveredRepos
        value = {
          sessionCwd: req.cwd,
          primaryRepo: list[0]?.path ?? null,
          repos: list.map((r, i) => ({ ...r, isPrimary: i === 0 })),
        }
      } else if (req.op === 'graph') {
        value = makeGraphFor(req.repoPath)
      } else {
        value = { output: 'ok' }
      }
      return { ok: true, status: 200, async json() { return { ok: true, value } } }
    }

    try {
      const pluginInst = captured.factory((spec) => {
        if (spec === 'react') return statefulReact
        throw new Error(`Unexpected require(${spec})`)
      })
      const env = fakeCtx()
      pluginInst.apply(env.ctx)
      const bodyComp = env.registrations.find(r => r.options.name === 'sidebar.right.pane.tab' && r.options.key === '@local/dsh-git-graph').component

      const makeMount = (RootComp, rootNames) => {
        const instanceStates = []
        const render = (props) => {
          hookStates = instanceStates
          hookIndex = 0
          pendingEffects = []
          const root = RootComp(props)
          const expand = (el) => {
            if (!el || typeof el !== 'object') return el
            if (Array.isArray(el)) return el.map(expand)
            if (typeof el.type === 'function') {
              if (el.type.prototype?.render) return expand(new el.type(el.props).render())
              const isRoot = rootNames.has(el.type.name)
              if (!isRoot) {
                const prevS = hookStates; const prevI = hookIndex; const prevP = pendingEffects
                hookStates = []; hookIndex = 0; pendingEffects = []
                const out = expand(el.type(el.props))
                hookStates = prevS; hookIndex = prevI; pendingEffects = prevP
                return out
              }
              return expand(el.type(el.props))
            }
            return el.props?.children !== undefined ? { ...el, props: { ...el.props, children: expand(el.props.children) } } : el
          }
          const tree = expand(root)
          const todo = [...pendingEffects]
          pendingEffects = []
          for (const fn of todo) fn()
          return tree
        }
        const unmount = () => {
          for (const entry of instanceStates) {
            if (entry && typeof entry.cleanup === 'function') entry.cleanup()
          }
        }
        return { render, unmount }
      }

      const propsFor = cwd => ({
        t: translate,
        sessionId: 's-multi',
        useSessions: sel => sel({ byId: { 's-multi': { cwd } }, projectionsBySession: {} }),
        useTabInfo: () => ({ tab: { actions: { bindCommands: () => () => {}, openResource: () => {} } } }),
      })

      // 1. Mount workspace with 1 sub-repo -> renders chip, not <select>
      const mount = makeMount(bodyComp, new Set(['GitGraphWorkspace', 'GitGraphTabBody']))
      mount.render(propsFor('/multi'))
      await new Promise(r => setTimeout(r, 15))
      mount.render(propsFor('/multi'))
      await new Promise(r => setTimeout(r, 15))
      const tree1 = mount.render(propsFor('/multi'))
      assert.equal(byClass(tree1, 'gg_repo_sel').length, 0, 'single repo renders chip without select')
      assert.equal(byClass(tree1, 'gg_subj')[0].props.children, 'Commit in repo-a')

      // 2. Add a 2nd independent git sub-repo -> click Refresh -> dropdown appears with both repos!
      discoveredRepos = [repoEntry('repo-a'), repoEntry('repo-b')]
      const refreshBtn1 = byClass(tree1, 'gg_iconbtn').find(b => b.props.title === 'common.refresh')
      refreshBtn1.props.onClick()
      await new Promise(r => setTimeout(r, 15))
      const tree2 = mount.render(propsFor('/multi'))
      const sel2 = byClass(tree2, 'gg_repo_sel')[0]
      assert.ok(sel2, 'repo selector dropdown appears after Refresh detects 2nd repo')
      assert.deepEqual(sel2.props.children.map(o => o.props.value), ['/multi/repo-a', '/multi/repo-b'])
      assert.equal(sel2.props.value, '/multi/repo-a', 'stays on repo-a after refresh')

      // 3. Switch to repo-b -> add 3rd repo-c -> click Refresh -> stays on repo-b and lists repo-c!
      sel2.props.onChange({ target: { value: '/multi/repo-b' } })
      mount.render(propsFor('/multi'))
      await new Promise(r => setTimeout(r, 15))
      const treeOnB = mount.render(propsFor('/multi'))
      assert.equal(byClass(treeOnB, 'gg_repo_sel')[0].props.value, '/multi/repo-b')
      assert.equal(byClass(treeOnB, 'gg_subj')[0].props.children, 'Commit in repo-b')

      discoveredRepos = [repoEntry('repo-a'), repoEntry('repo-b'), repoEntry('repo-c')]
      const refreshBtn2 = byClass(treeOnB, 'gg_iconbtn').find(b => b.props.title === 'common.refresh')
      refreshBtn2.props.onClick()
      await new Promise(r => setTimeout(r, 15))
      const tree3 = mount.render(propsFor('/multi'))
      const sel3 = byClass(tree3, 'gg_repo_sel')[0]
      assert.deepEqual(sel3.props.children.map(o => o.props.value), ['/multi/repo-a', '/multi/repo-b', '/multi/repo-c'])
      assert.equal(sel3.props.value, '/multi/repo-b', 'preserves active repo-b when repo-c is added')

      // 4. Remove currently active repo-b -> click Refresh -> falls back cleanly to repo-a!
      discoveredRepos = [repoEntry('repo-a'), repoEntry('repo-c')]
      const refreshBtn3 = byClass(tree3, 'gg_iconbtn').find(b => b.props.title === 'common.refresh')
      refreshBtn3.props.onClick()
      await new Promise(r => setTimeout(r, 15))
      mount.render(propsFor('/multi'))
      await new Promise(r => setTimeout(r, 15))
      const tree4 = mount.render(propsFor('/multi'))
      const sel4 = byClass(tree4, 'gg_repo_sel')[0]
      assert.deepEqual(sel4.props.children.map(o => o.props.value), ['/multi/repo-a', '/multi/repo-c'])
      assert.equal(sel4.props.value, '/multi/repo-a', 'falls back to primary repo when active repo is removed')
      assert.equal(byClass(tree4, 'gg_subj')[0].props.children, 'Commit in repo-a')

      mount.unmount()

      // 5. Empty workspace (notRepo) -> add sub-repo -> click Refresh button on notRepo screen -> loads new repo!
      const emptyMount = makeMount(bodyComp, new Set(['GitGraphWorkspace', 'GitGraphTabBody']))
      emptyMount.render(propsFor('/empty-ws'))
      await new Promise(r => setTimeout(r, 15))
      const emptyTree = emptyMount.render(propsFor('/empty-ws'))
      assert.equal(byClass(emptyTree, 'gg_state_title')[0].props.children, 'state.notRepoTitle')
      const notRepoRefreshBtn = byClass(emptyTree, 'gg_btn').find(b => Array.isArray(b.props.children) && b.props.children.includes('common.refresh'))
      assert.ok(notRepoRefreshBtn, 'Refresh button rendered on notRepo empty state')

      emptyWsRepos = [{ path: '/empty-ws/fresh-repo', name: 'fresh-repo', relative: 'fresh-repo', isPrimary: true }]
      notRepoRefreshBtn.props.onClick()
      await new Promise(r => setTimeout(r, 15))
      emptyMount.render(propsFor('/empty-ws'))
      await new Promise(r => setTimeout(r, 15))
      const loadedEmptyWs = emptyMount.render(propsFor('/empty-ws'))
      assert.equal(byClass(loadedEmptyWs, 'gg_subj')[0].props.children, 'Commit in fresh-repo')

      emptyMount.unmount()
      for (const effect of env.effects) effect.dispose()
    } finally {
      globalThis.fetch = prevFetch
    }
  })
})
