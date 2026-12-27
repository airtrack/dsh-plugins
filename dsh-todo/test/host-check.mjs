/**
 * Host-half verification for @local/dsh-todo with a fake Cordis context.
 *
 * It exercises the storage lifecycle (load, restart, backup, atomic write,
 * write-failure rollback), request admission, every op, validation, the
 * activity ordering rules, and the workspace_todo tool. Run with:
 *   node test/host-check.mjs
 */

import assert from 'node:assert/strict'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const root = path.join(os.tmpdir(), `dsh-todo-host-check-${process.pid}`)
await fsp.rm(root, { recursive: true, force: true })
await fsp.mkdir(root, { recursive: true })
process.on('exit', () => {
  fs.rmSync(root, { recursive: true, force: true })
})

const { apply } = await import('../index.js')

let passed = 0
async function check(name, fn) {
  try {
    await fn()
    passed += 1
  } catch (error) {
    console.error(`FAIL ${name}`)
    throw error
  }
}

function makeRequest(body, { method = 'POST', headers = {}, oversized = false } = {}) {
  let payload = body
  if (oversized) payload = 'x'.repeat(70 * 1024)
  const text = payload === undefined ? '' : typeof payload === 'string' ? payload : JSON.stringify(payload)
  return (async function* emit() {
    yield Buffer.from(text)
  })()
}

/** A minimal IncomingMessage stand-in that streams one body chunk. */
function request(body, { method = 'POST', headers = {}, oversized = false } = {}) {
  const listeners = new Map()
  const stream = makeRequest(body, { method, headers, oversized })
  const req = {
    method,
    headers,
    on(event, listener) {
      const list = listeners.get(event) ?? []
      list.push(listener)
      listeners.set(event, list)
      return req
    },
    destroy() {},
  }
  queueMicrotask(async () => {
    try {
      for await (const chunk of stream) {
        for (const listener of listeners.get('data') ?? []) listener(chunk)
      }
      for (const listener of listeners.get('end') ?? []) listener()
    } catch (error) {
      for (const listener of listeners.get('error') ?? []) listener(error)
    }
  })
  return req
}

/** A ServerResponse stand-in that records status, headers, and body. */
function response() {
  const res = { statusCode: 0, headers: {}, body: '', headersSent: false, writableEnded: false }
  res.writeHead = (status, headers = {}) => {
    res.statusCode = status
    for (const [key, value] of Object.entries(headers)) res.headers[key.toLowerCase()] = value
    res.headersSent = true
    return res
  }
  res.end = (chunk) => {
    if (chunk !== undefined) res.body += String(chunk)
    res.writableEnded = true
    return res
  }
  return res
}

/**
 * Build a fake plugin context with the services the Host half may look up.
 * @param {object} options - fake services and behavior.
 */
function fakeContext(options = {}) {
  const routes = []
  const disposers = []
  const workspaces = options.workspaces ?? []
  const liveSessions = options.liveSessions ?? []
  const records = options.records ?? []
  const tools = options.tools ?? { registered: [], register(definition) { this.registered.push(definition); return () => {} } }
  const workspaceRegistry = options.workspaceRegistry ?? {
    list: () => workspaces,
    ...(options.environments === undefined ? {} : { environments: options.environments }),
  }
  const services = {
    workspaceRegistry,
    sessions: { list: () => liveSessions },
    sessionQuery: {
      listSessions: async (signal) => {
        options.onListSessions?.(signal)
        return records
      },
    },
    tools,
  }
  const scope = {
    tools,
    effect(fn) {
      const dispose = fn()
      disposers.push(dispose)
      return dispose
    },
  }
  const ctx = {
    effect(fn) {
      const dispose = fn()
      disposers.push(dispose)
      return dispose
    },
    get(name) {
      return services[name]
    },
    inject(deps, callback) {
      const nested = { ...ctx, ...scope }
      if (deps.every(name => services[name] !== undefined)) callback(nested)
      return () => {}
    },
    logger: { debug() {}, warn() {} },
    webServer: {
      /**
       * Model DSH's route admission: WebServer resolves the declared `auth`
       * policy and Connection's `webserver/authorize` decision before the
       * route handler runs, so a refused request never reaches the plugin.
       */
      register(route) {
        const registered = {
          ...route,
          handler: async (request, response) => {
            const rejection = typeof options.rejection === 'function'
              ? options.rejection(request)
              : options.rejection
            if (rejection !== undefined) {
              response.writeHead(rejection, { 'cache-control': 'no-store' })
              response.end(rejection === 401 ? 'unauthorized' : 'forbidden')
              return
            }
            await route.handler(request, response)
          },
        }
        routes.push(registered)
        return () => {
          const index = routes.indexOf(registered)
          if (index >= 0) routes.splice(index, 1)
        }
      },
    },
  }
  return { ctx, routes, disposers, tools }
}

/** POST one JSON body through the registered route and return its parsed answer. */
async function call(routes, body, options = {}) {
  assert.equal(routes.length, 1, 'exactly one route is registered')
  const route = routes[0]
  const req = request(body, options)
  const res = response()
  void route.handler(req, res)
  for (let tick = 0; tick < 4000 && !res.writableEnded; tick += 1) {
    await new Promise(resolve => setTimeout(resolve, 1))
  }
  let parsed
  try {
    parsed = res.body === '' ? undefined : JSON.parse(res.body)
  } catch {
    parsed = res.body
  }
  return { status: res.statusCode, headers: res.headers, body: parsed, raw: res }
}

function tmpDir(name) {
  const dir = path.join(root, name)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function newPlugin(options, services = {}) {
  const dataDir = options.dataDir ?? tmpDir(`data-${Math.random().toString(36).slice(2, 8)}`)
  const fake = fakeContext(services)
  apply(fake.ctx, { dataDir, activityCacheMs: 0, ...options.config })
  return { ...fake, dataDir }
}

// ---------------------------------------------------------------------------
// 1. Admission, method, body parsing
// ---------------------------------------------------------------------------
{
  const { routes } = newPlugin({ dataDir: tmpDir('api') })

  const wrongMethod = await call(routes, undefined, { method: 'GET' })
  await check('GET is 405 with Allow: POST', () => {
    assert.equal(wrongMethod.status, 405)
    assert.equal(wrongMethod.headers.allow, 'POST')
    assert.equal(wrongMethod.body.ok, false)
  })

  await check('the API route declares authenticated admission', () => {
    assert.equal(routes[0].kind, 'exact')
    assert.equal(routes[0].auth, 'required')
  })

  const unauthorized = await call(routes, { op: 'state' }, { headers: { cookie: '' } })
  await check('an admitted call succeeds', () => assert.equal(unauthorized.status, 200))

  const rejected = newPlugin({ dataDir: tmpDir('api-401') }, { rejection: () => 401 })
  const denied = await call(rejected.routes, {
    op: 'add',
    key: path.join(root, 'denied-workspace'),
    text: 'must not persist',
  })
  await check('a refused request is answered by route admission and never reaches the handler', () => {
    assert.equal(denied.status, 401)
    assert.equal(denied.headers['cache-control'], 'no-store')
    assert.equal(denied.body, 'unauthorized')
    assert.equal(fs.existsSync(path.join(rejected.dataDir, 'todos.json')), false)
  })

  const malformed = await call(routes, 'not json')
  await check('invalid JSON is 400', () => {
    assert.equal(malformed.status, 400)
    assert.equal(malformed.body.ok, false)
  })

  const arrayBody = await call(routes, '[]')
  await check('non-object JSON is 400', () => assert.equal(arrayBody.status, 400))

  const unknownOp = await call(routes, { op: 'nope' })
  await check('unknown op is 400 with the expected list', () => {
    assert.equal(unknownOp.status, 400)
    assert.match(unknownOp.body.message, /state, add, update, toggle, remove, clearDone/)
  })

  const oversized = await call(routes, undefined, { oversized: true })
  await check('a body over 64 KiB is 413', () => {
    assert.equal(oversized.status, 413)
    assert.match(oversized.body.message, /65536/)
  })
}

// ---------------------------------------------------------------------------
// 2. Op validation and the happy path
// ---------------------------------------------------------------------------
{
  const dataDir = tmpDir('ops')
  const { routes } = newPlugin({ dataDir })
  const key = path.join(root, 'workspace-a')
  fs.mkdirSync(key, { recursive: true })

  const relative = await call(routes, { op: 'add', key: 'relative/path', text: 'x' })
  await check('a relative key is 400', () => {
    assert.equal(relative.status, 400)
    assert.match(relative.body.message, /absolute/)
  })

  const emptyText = await call(routes, { op: 'add', key, text: '   \n\t ' })
  await check('whitespace-only text is 400', () => assert.equal(emptyText.status, 400))

  const longText = await call(routes, { op: 'add', key, text: 'x'.repeat(501) })
  await check('501 characters is 400', () => {
    assert.equal(longText.status, 400)
    assert.match(longText.body.message, /500/)
  })

  const added = await call(routes, { op: 'add', key, text: '  write   the\nrelease notes  ', title: 'Release' })
  await check('add trims and collapses whitespace', () => {
    assert.equal(added.status, 200)
    const group = added.body.value.groups[key]
    assert.equal(group.total, 1)
    assert.equal(group.pending, 1)
    assert.equal(group.todos[0].title, 'write the release notes')
    assert.equal(group.title, 'Release')
    assert.equal(added.body.value.pendingTotal, 1)
    assert.deepEqual(added.body.value.order, [key])
  })
  const todoId = added.body.value.groups[key].todos[0].id

  const snapshot = (await call(routes, { op: 'state' })).body.value
  await check('state returns the documented snapshot shape', () => {
    assert.deepEqual(Object.keys(snapshot).sort(), ['aliases', 'groups', 'now', 'order', 'pendingTotal'])
    const group = snapshot.groups[key]
    for (const field of ['key', 'workspaceId', 'title', 'path', 'registered', 'pending', 'done', 'total',
      'createdAt', 'lastTodoAt', 'sessionCount', 'live', 'activeAt', 'todos']) {
      assert.ok(Object.hasOwn(group, field), `group.${field}`)
    }
    assert.equal(group.registered, false)
    assert.equal(group.sessionCount, 0)
    assert.equal(group.live, false)
  })

  const updated = await call(routes, { op: 'update', key, id: todoId, text: 'ship the release' })
  await check('update replaces the text and returns the snapshot', () => {
    assert.equal(updated.status, 200)
    assert.equal(updated.body.value.groups[key].todos[0].title, 'ship the release')
  })

  const toggled = await call(routes, { op: 'toggle', key, id: todoId, done: true })
  await check('toggle completes and stamps doneAt', () => {
    assert.equal(toggled.status, 200)
    const todo = toggled.body.value.groups[key].todos[0]
    assert.equal(todo.done, true)
    assert.equal(typeof todo.doneAt, 'number')
    assert.equal(toggled.body.value.groups[key].pending, 0)
  })

  const untoggled = await call(routes, { op: 'toggle', key, id: todoId, done: false })
  await check('toggle un-completes and clears doneAt', () => {
    assert.equal(untoggled.body.value.groups[key].todos[0].doneAt, null)
    assert.equal(untoggled.body.value.groups[key].pending, 1)
  })

  const badDone = await call(routes, { op: 'toggle', key, id: todoId, done: 'yes' })
  await check('a non-boolean done is 400', () => assert.equal(badDone.status, 400))

  const missingTodo = await call(routes, { op: 'toggle', key, id: 't-missing', done: true })
  await check('a missing todo is 404', () => assert.equal(missingTodo.status, 404))

  const removed = await call(routes, { op: 'remove', key, id: todoId })
  await check('remove empties the list', () => {
    assert.equal(removed.status, 200)
    assert.equal(removed.body.value.groups[key].total, 0)
  })

  await call(routes, { op: 'add', key, text: 'a' })
  await call(routes, { op: 'add', key, text: 'b' })
  const addedTwo = (await call(routes, { op: 'state' })).body.value
  const two = addedTwo.groups[key].todos
  await call(routes, { op: 'toggle', key, id: two[0].id, done: true })
  const cleared = await call(routes, { op: 'clearDone', key })
  await check('clearDone drops only completed todos', () => {
    assert.equal(cleared.body.value.groups[key].total, 1)
    assert.equal(cleared.body.value.groups[key].pending, 1)
  })
}

// ---------------------------------------------------------------------------
// 3. Persistence across instances, atomic writes, incompatible backups
// ---------------------------------------------------------------------------
{
  const dataDir = tmpDir('persist')
  const key = path.join(root, 'workspace-persist')
  const first = newPlugin({ dataDir })
  await call(first.routes, { op: 'add', key, text: 'survive restart' })
  const file = path.join(dataDir, 'todos.json')
  await check('the store is written where documented', () => assert.ok(fs.existsSync(file)))
  await check('no temporary files are left behind', () => {
    assert.deepEqual(fs.readdirSync(dataDir).filter(name => name.includes('.tmp-')), [])
  })

  const second = newPlugin({ dataDir })
  const reloaded = (await call(second.routes, { op: 'state' })).body.value
  await check('a new instance reloads the document', () => {
    assert.equal(reloaded.groups[key].total, 1)
    assert.equal(reloaded.groups[key].todos[0].title, 'survive restart')
  })

  const brokenDir = tmpDir('broken')
  fs.writeFileSync(path.join(brokenDir, 'todos.json'), '{ this is not json', 'utf8')
  const broken = newPlugin({ dataDir: brokenDir })
  const emptyAfterBreak = (await call(broken.routes, { op: 'state' })).body.value
  await check('invalid JSON is backed up as .incompatible and reads empty', () => {
    assert.equal(emptyAfterBreak.pendingTotal, 0)
    const names = fs.readdirSync(brokenDir)
    const backup = names.find(name => name.startsWith('todos.json.incompatible-'))
    assert.ok(backup, `backup file missing in ${names.join(', ')}`)
    assert.equal(fs.readFileSync(path.join(brokenDir, backup), 'utf8'), '{ this is not json')
  })

  const versionDir = tmpDir('version')
  fs.writeFileSync(path.join(versionDir, 'todos.json'), JSON.stringify({ version: 9, groups: {} }), 'utf8')
  const versioned = newPlugin({ dataDir: versionDir })
  const emptyAfterVersion = (await call(versioned.routes, { op: 'state' })).body.value
  await check('a version mismatch is backed up as .incompatible', () => {
    assert.equal(emptyAfterVersion.pendingTotal, 0)
    assert.ok(fs.readdirSync(versionDir).some(name => name.startsWith('todos.json.incompatible-')))
  })

  const unreadableDir = tmpDir('unreadable')
  fs.mkdirSync(path.join(unreadableDir, 'todos.json'))
  const unreadable = newPlugin({ dataDir: unreadableDir })
  const emptyAfterReadError = (await call(unreadable.routes, { op: 'state' })).body.value
  await check('an I/O read failure backs the file up as .unreadable', () => {
    assert.equal(emptyAfterReadError.pendingTotal, 0)
    assert.ok(fs.readdirSync(unreadableDir).some(name => name.startsWith('todos.json.unreadable-')))
  })

  const blockedDir = tmpDir('blocked')
  const blocker = path.join(blockedDir, 'file-not-dir')
  fs.writeFileSync(blocker, 'x', 'utf8')
  const blocked = newPlugin({ dataDir: blocker })
  const blockedInitial = (await call(blocked.routes, { op: 'state' })).body.value
  await check('an unwritable dataDir still serves reads', () => assert.equal(blockedInitial.pendingTotal, 0))
  const blockedAdd = await call(blocked.routes, { op: 'add', key, text: 'will fail' })
  await check('a failed write is reported and leaves memory unchanged', async () => {
    assert.equal(blockedAdd.status, 500)
    const after = (await call(blocked.routes, { op: 'state' })).body.value
    assert.equal(after.pendingTotal, 0)
  })
}

// ---------------------------------------------------------------------------
// 4. Serialized mutations
// ---------------------------------------------------------------------------
{
  const dataDir = tmpDir('serial')
  const key = path.join(root, 'workspace-serial')
  const { routes } = newPlugin({ dataDir })
  await Promise.all(Array.from({ length: 24 }, (_, index) => call(routes, { op: 'add', key, text: `item ${index}` })))
  const snapshot = (await call(routes, { op: 'state' })).body.value
  await check('24 concurrent adds all persist', () => {
    assert.equal(snapshot.groups[key].total, 24)
    const titles = new Set(snapshot.groups[key].todos.map(todo => todo.title))
    assert.equal(titles.size, 24)
  })
}

// ---------------------------------------------------------------------------
// 5. Activity ordering and the capacity guard
// ---------------------------------------------------------------------------
{
  const dataDir = tmpDir('order')
  const oldWorkspace = { id: 'w-old', path: path.join(root, 'old'), title: 'Old', createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-02T00:00:00.000Z', sessionIds: [] }
  const liveWorkspace = { id: 'w-live', path: path.join(root, 'live'), title: 'Live', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', sessionIds: ['s-live'] }
  const records = [
    { header: { id: 's-live', cwd: liveWorkspace.path, createdAt: Date.parse('2026-11-20T00:00:00.000Z') }, live: true, persisted: true },
    { header: { id: 's-old', cwd: oldWorkspace.path, createdAt: Date.parse('2024-02-01T00:00:00.000Z') }, live: false, persisted: true },
  ]
  const { routes } = newPlugin({ dataDir }, {
    workspaces: [oldWorkspace, liveWorkspace],
    liveSessions: [{ id: 's-live', header: { cwd: liveWorkspace.path, createdAt: Date.parse('2026-11-20T00:00:00.000Z') } }],
    records,
  })
  const storedOnly = path.join(root, 'stored-only')
  await call(routes, { op: 'add', key: liveWorkspace.path, text: 'one' })
  await call(routes, { op: 'add', key: oldWorkspace.path, text: 'one' })
  await call(routes, { op: 'add', key: storedOnly, text: 'one' })
  await call(routes, { op: 'add', key: liveWorkspace.path, text: 'two' })
  const snapshot = (await call(routes, { op: 'state' })).body.value
  await check('order is live, then registered by activeAt, then stored-only', () => {
    assert.deepEqual(snapshot.order, [liveWorkspace.path, oldWorkspace.path, storedOnly])
  })
  await check('activeAt uses the newest session, never todo edits', () => {
    assert.equal(snapshot.groups[liveWorkspace.path].activeAt, Date.parse('2026-11-20T00:00:00.000Z'))
    assert.equal(snapshot.groups[liveWorkspace.path].live, true)
    assert.equal(snapshot.groups[liveWorkspace.path].sessionCount, 1)
    assert.equal(snapshot.groups[oldWorkspace.path].activeAt, Date.parse('2024-02-01T00:00:00.000Z'))
    assert.ok(snapshot.groups[liveWorkspace.path].lastTodoAt > 0)
    assert.equal(snapshot.groups[storedOnly].activeAt, snapshot.groups[storedOnly].lastTodoAt)
  })

  const capacityDir = tmpDir('capacity')
  const key = path.join(root, 'workspace-capacity')
  fs.writeFileSync(path.join(capacityDir, 'todos.json'), JSON.stringify({
    version: 1,
    groups: {
      [key]: {
        path: key,
        title: 'Capacity',
        updatedAt: 1,
        todos: Array.from({ length: 2000 }, (_, index) => ({
          id: `t-${index}`, title: `todo ${index}`, done: false, createdAt: index, updatedAt: index, doneAt: null,
        })),
      },
    },
  }), 'utf8')
  const capacity = newPlugin({ dataDir: capacityDir })
  const tooMany = await call(capacity.routes, { op: 'add', key, text: 'one more' })
  await check('a 2001st todo is rejected with 400', () => {
    assert.equal(tooMany.status, 400)
    assert.match(tooMany.body.message, /2000/)
  })
}

// ---------------------------------------------------------------------------
// 6. sessionQuery degradation
// ---------------------------------------------------------------------------
{
  const dataDir = tmpDir('degrade')
  const key = path.join(root, 'workspace-degrade')
  const workspace = { id: 'w', path: key, title: 'Degrade', createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z', sessionIds: [] }
  const { routes } = newPlugin({ dataDir }, {
    workspaces: [workspace],
    liveSessions: [{ id: 's', header: { cwd: key, createdAt: Date.parse('2026-03-01T00:00:00.000Z') } }],
    onListSessions() { throw new Error('corpus unavailable') },
  })
  const snapshot = (await call(routes, { op: 'state' })).body.value
  await check('a failing listSessions degrades to live sessions', () => {
    assert.equal(snapshot.groups[key].live, true)
    assert.equal(snapshot.groups[key].activeAt, Date.parse('2026-03-01T00:00:00.000Z'))
  })
}

// ---------------------------------------------------------------------------
// 7. The agent tool shares the same operation table
// ---------------------------------------------------------------------------
{
  const dataDir = tmpDir('tool')
  const key = path.join(root, 'workspace-tool')
  const registered = []
  const tools = { register(definition) { registered.push(definition); return () => {} } }
  const fake = fakeContext({ tools })
  apply(fake.ctx, { dataDir, activityCacheMs: 0 })
  const tool = registered[0]
  await check('workspace_todo registers with a name and parameters', () => {
    assert.equal(tool.name, 'workspace_todo')
    assert.equal(tool.parameters.type, 'object')
    assert.equal(tool.parameters.required[0], 'action')
    assert.equal(typeof tool.output.render, 'function')
  })
  const exec = { agent: { session: { header: { cwd: key } } } }
  const added = await tool.execute({ action: 'add', text: 'from the model' }, exec)
  await check('tool add defaults to the session cwd and hits the same store', async () => {
    assert.equal(added.workspace.key, key)
    assert.equal(added.workspace.pending, 1)
  })
  const listed = await tool.execute({ action: 'list' }, exec)
  await check('tool list returns pending counts and todos', () => {
    assert.equal(listed.pendingTotal, 1)
    assert.equal(listed.workspaces.length, 1)
    assert.equal(listed.workspaces[0].todos[0].title, 'from the model')
  })
  const text = tool.output.render({ action: 'list' }, listed)[0]
  await check('the tool renders readable text', () => {
    assert.equal(text.type, 'text')
    assert.match(text.text, /from the model/)
  })
  const viaHttp = (await call(fake.routes, { op: 'state' })).body.value
  await check('the UI snapshot sees the tool mutation', () => assert.equal(viaHttp.groups[key].total, 1))
  await assert.rejects(tool.execute({ action: 'add', text: 'no cwd' }, {}), /path is required/)
}

// ---------------------------------------------------------------------------
// 8. Two profiles share one store: reads revalidate, writes are locked
// ---------------------------------------------------------------------------
{
  const dataDir = tmpDir('shared')
  const key = path.join(root, 'workspace-shared')
  const a = newPlugin({ dataDir })
  const b = newPlugin({ dataDir })

  await call(a.routes, { op: 'add', key, text: 'from A' })
  const seenByB = (await call(b.routes, { op: 'state' })).body.value
  await check('a write in one instance becomes visible to the other', () => {
    assert.equal(seenByB.groups[key].total, 1)
    assert.equal(seenByB.groups[key].todos[0].title, 'from A')
  })

  await call(b.routes, { op: 'add', key, text: 'from B' })
  const seenByA = (await call(a.routes, { op: 'state' })).body.value
  await check('the reverse direction revalidates too', () => {
    assert.deepEqual(seenByA.groups[key].todos.map(todo => todo.title).sort(), ['from A', 'from B'])
  })

  await Promise.all([
    ...Array.from({ length: 6 }, (_, index) => call(a.routes, { op: 'add', key, text: `A ${index}` })),
    ...Array.from({ length: 6 }, (_, index) => call(b.routes, { op: 'add', key, text: `B ${index}` })),
  ])
  const mergedA = (await call(a.routes, { op: 'state' })).body.value
  const mergedB = (await call(b.routes, { op: 'state' })).body.value
  const onDisk = JSON.parse(fs.readFileSync(path.join(dataDir, 'todos.json'), 'utf8'))
  await check('concurrent mutations from two instances lose nothing', () => {
    for (const snapshot of [mergedA, mergedB]) {
      assert.equal(snapshot.groups[key].total, 14)
      assert.equal(new Set(snapshot.groups[key].todos.map(todo => todo.title)).size, 14)
    }
    assert.equal(onDisk.groups[key].todos.length, 14)
  })

  // A live lock makes the writer wait; removing it lets the mutation finish.
  const lockPath = path.join(dataDir, 'todos.json.lock')
  fs.writeFileSync(lockPath, JSON.stringify({ pid: 1, time: Date.now(), token: 'other' }), 'utf8')
  const waiting = call(a.routes, { op: 'add', key, text: 'waited for the lock' })
  await new Promise(resolve => setTimeout(resolve, 200))
  await check('a live lock actually blocks the writer', () => {
    assert.equal(fs.existsSync(lockPath), true)
    fs.rmSync(lockPath, { force: true })
  })
  const waited = await waiting
  await check('the writer proceeds once the lock is released', () => {
    assert.equal(waited.status, 200)
    assert.equal(waited.body.value.groups[key].total, 15)
  })

  // A crashed writer leaves a stale lock; the next mutation reclaims it.
  fs.writeFileSync(lockPath, JSON.stringify({ pid: 1, time: Date.now(), token: 'stale' }), 'utf8')
  const old = new Date(Date.now() - 60_000)
  fs.utimesSync(lockPath, old, old)
  const reclaimed = await call(a.routes, { op: 'add', key, text: 'stale lock reclaimed' })
  await check('a stale lock is reclaimed automatically', () => {
    assert.equal(reclaimed.status, 200)
    assert.equal(fs.existsSync(lockPath), false)
    assert.equal(reclaimed.body.value.groups[key].total, 16)
  })

  // A hand edit or another tool writes the same document format.
  const handEdited = JSON.parse(fs.readFileSync(path.join(dataDir, 'todos.json'), 'utf8'))
  handEdited.groups[key].todos.push({
    id: 't-hand-edit', title: 'hand edited', done: false, createdAt: 1, updatedAt: 1, doneAt: null,
  })
  fs.writeFileSync(path.join(dataDir, 'todos.json'), JSON.stringify(handEdited), 'utf8')
  const afterHandEdit = (await call(b.routes, { op: 'state' })).body.value
  await check('an external edit of the same format is picked up', () => {
    assert.equal(afterHandEdit.groups[key].todos.some(todo => todo.title === 'hand edited'), true)
  })

  fs.rmSync(path.join(dataDir, 'todos.json'))
  const afterDelete = (await call(a.routes, { op: 'state' })).body.value
  await check('deleting the file externally converges to an empty snapshot', () => {
    assert.equal(afterDelete.groups[key]?.total ?? 0, 0)
  })
}

// ---------------------------------------------------------------------------
// 9. config.dataDir default and DSH_HOME override
// ---------------------------------------------------------------------------
{
  const previous = process.env.DSH_HOME
  const home = tmpDir('home')
  process.env.DSH_HOME = home
  const fake = fakeContext({})
  apply(fake.ctx, { activityCacheMs: 0 })
  const key = path.join(root, 'workspace-home')
  await call(fake.routes, { op: 'add', key, text: 'home stored' })
  await check('DSH_HOME/todo is the default data directory', async () => {
    assert.ok(fs.existsSync(path.join(home, 'todo', 'todos.json')))
  })
  if (previous === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previous
}

// ---------------------------------------------------------------------------
// 10. DSH 0.4 environment-backed workspaces (no Workspace.path)
// ---------------------------------------------------------------------------
{
  const dataDir = tmpDir('v04-environments')
  const emptyDir = path.join(root, 'env-no-todos')
  const withTodoDir = path.join(root, 'env-with-todos')
  const worktreeDir = path.join(root, 'env-worktree')
  const envMap = new Map([
    ['env-empty', { id: 'env-empty', resources: [{ kind: 'dir', path: emptyDir }], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-05-01T00:00:00.000Z' }],
    ['env-todo', { id: 'env-todo', resources: [{ kind: 'dir', path: withTodoDir }], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-02-01T00:00:00.000Z' }],
    ['env-dup', { id: 'env-dup', resources: [{ kind: 'dir', path: emptyDir }], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }],
  ])

  /** Mimics DSH 0.4 WorkspaceEntity: getters only, no `.path`. */
  class FakeWorkspaceEntity {
    constructor(record) { this._record = record }
    get id() { return this._record.id }
    get defaultEnvironmentId() { return this._record.defaultEnvironmentId }
    get title() { return this._record.title }
    get createdAt() { return this._record.createdAt }
    get updatedAt() { return this._record.updatedAt }
    get sessionIds() { return this._record.sessionIds }
  }

  const workspaces = [
    new FakeWorkspaceEntity({
      id: 'w-empty',
      defaultEnvironmentId: 'env-empty',
      title: 'No Todos Yet',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      sessionIds: ['s-wt'],
    }),
    new FakeWorkspaceEntity({
      id: 'w-todo',
      defaultEnvironmentId: 'env-todo',
      title: 'Has Todos',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      sessionIds: [],
    }),
    new FakeWorkspaceEntity({
      id: 'w-broken',
      defaultEnvironmentId: 'env-missing',
      title: 'Broken Env',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      sessionIds: [],
    }),
    new FakeWorkspaceEntity({
      id: 'w-dup',
      defaultEnvironmentId: 'env-dup',
      title: 'Duplicate Main Dir',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      sessionIds: ['s-dup'],
    }),
  ]
  const environments = {
    get: id => envMap.get(id),
    mainDirectory(id) {
      const env = envMap.get(id)
      if (env === undefined) throw new Error(`no environment has the id '${id}'`)
      return env.resources[0].path
    },
  }
  const { routes } = newPlugin({ dataDir }, {
    workspaces,
    environments,
    liveSessions: [
      { id: 's-wt', header: { cwd: worktreeDir, createdAt: Date.parse('2026-06-01T00:00:00.000Z') } },
    ],
    records: [
      { header: { id: 's-wt', cwd: worktreeDir, createdAt: Date.parse('2026-06-01T00:00:00.000Z') }, live: true, persisted: true },
      { header: { id: 's-dup', cwd: path.join(root, 'dup-cwd'), createdAt: Date.parse('2026-03-01T00:00:00.000Z') }, live: false, persisted: true },
    ],
  })

  await call(routes, { op: 'add', key: withTodoDir, text: 'already tracked' })
  const snapshot = (await call(routes, { op: 'state' })).body.value
  await check('environment-backed workspaces without todos appear as registered groups', () => {
    assert.deepEqual(snapshot.order, [emptyDir, withTodoDir])
    assert.equal(snapshot.groups[emptyDir].registered, true)
    assert.equal(snapshot.groups[emptyDir].workspaceId, 'w-empty')
    assert.equal(snapshot.groups[emptyDir].title, 'No Todos Yet')
    assert.equal(snapshot.groups[emptyDir].total, 0)
    assert.equal(snapshot.groups[withTodoDir].registered, true)
    assert.equal(snapshot.groups[withTodoDir].workspaceId, 'w-todo')
    assert.equal(snapshot.groups[withTodoDir].title, 'Has Todos')
    assert.equal(snapshot.groups[withTodoDir].total, 1)
  })
  await check('accounted sessions in another cwd still contribute live status, activity, and aliases', () => {
    assert.equal(snapshot.groups[emptyDir].live, true)
    assert.equal(snapshot.groups[emptyDir].activeAt, Date.parse('2026-06-01T00:00:00.000Z'))
    assert.equal(snapshot.groups[emptyDir].sessionCount, 2)
    assert.equal(snapshot.aliases[worktreeDir], emptyDir)
    assert.equal(snapshot.aliases[path.join(root, 'dup-cwd')], emptyDir)
  })
  await check('environment.updatedAt feeds activeAt when newer than workspace.updatedAt', () => {
    assert.equal(snapshot.groups[withTodoDir].activeAt, Date.parse('2026-02-01T00:00:00.000Z'))
  })

  const getOnlyDir = path.join(root, 'env-get-only')
  const getOnly = newPlugin({ dataDir: tmpDir('v04-get-only') }, {
    workspaces: [
      new FakeWorkspaceEntity({
        id: 'w-get-only',
        defaultEnvironmentId: 'env-only',
        title: 'Get Only',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        sessionIds: [],
      }),
    ],
    environments: {
      get: id => (id === 'env-only' ? { id, resources: [{ kind: 'dir', path: getOnlyDir }], updatedAt: '2026-04-01T00:00:00.000Z' } : undefined),
    },
  })
  const getOnlySnapshot = (await call(getOnly.routes, { op: 'state' })).body.value
  await check('environments.get fallback resolves main directory without mainDirectory()', () => {
    assert.deepEqual(getOnlySnapshot.order, [getOnlyDir])
    assert.equal(getOnlySnapshot.groups[getOnlyDir].registered, true)
    assert.equal(getOnlySnapshot.groups[getOnlyDir].activeAt, Date.parse('2026-04-01T00:00:00.000Z'))
  })
}

await fsp.rm(root, { recursive: true, force: true })
console.log(`host-check: ${passed} checks passed`)
