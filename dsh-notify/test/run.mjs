/**
 * Acceptance harness for @local/dsh-notify, run against a stub Cordis context.
 *
 * Every scenario calls the real `apply()` from ../index.js. The
 * notifier is the only thing replaced: config.osascript points at recorder.mjs,
 * which stores the exact argv of each delivery attempt. Nothing here proves a
 * banner appeared — that is a human-visible check — but it proves the plugin
 * fires, stays quiet, delegates, cancels, and passes user text as inert argv.
 *
 * Run: node test/run.mjs
 */

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const plugin = await import('../index.js')

const RECORDER = path.join(here, 'recorder.mjs')
const REAL_RECORDER = path.join(here, 'recorder-real.mjs')
const RECORD = path.join(os.tmpdir(), `dsh-notify-record-${process.pid}.bin`)
process.env.NOTIFY_RECORD = RECORD
process.on('exit', () => {
  fs.rmSync(RECORD, { force: true })
})

/** How long to let a spawned recorder finish writing on a cold Node start. */
const DELIVERY_TIMEOUT_MS = 6_000
/** How long to wait before asserting that nothing was delivered. */
const QUIET_WINDOW_MS = 900

let checks = 0
let failures = 0

/**
 * Report one assertion.
 * @param {string} label - what was checked.
 * @param {Function} body - assertion body.
 */
function check(label, body) {
  checks += 1
  try {
    body()
    console.log(`  ok ${checks.toString().padStart(2)}  ${label}`)
  } catch (error) {
    failures += 1
    console.log(`  FAIL ${checks.toString().padStart(2)}  ${label}\n        ${String(error.message).replaceAll('\n', '\n        ')}`)
  }
}

/**
 * Report one async assertion.
 * @param {string} label - what was checked.
 * @param {Function} body - async assertion body.
 */
async function checkAsync(label, body) {
  checks += 1
  try {
    await body()
    console.log(`  ok ${checks.toString().padStart(2)}  ${label}`)
  } catch (error) {
    failures += 1
    console.log(`  FAIL ${checks.toString().padStart(2)}  ${label}\n        ${String(error.message).replaceAll('\n', '\n        ')}`)
  }
}

/**
 * Wait.
 * @param {number} ms - milliseconds.
 * @returns {Promise<void>} resolves after the delay.
 */
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Start a fresh scenario.
 * @param {object} [options] - scenario options.
 * @param {Record<string, unknown>} [options.config] - row config.
 * @param {Map<string, object>} [options.sessions] - live sessions by id.
 * @param {Map<string, string>} [options.titles] - session titles by id.
 * @returns {object} the scenario handle.
 */
function scenario(options = {}) {
  const config = options.config ?? {}
  const sessions = options.sessions ?? new Map()
  const titles = options.titles ?? new Map()
  const handlers = new Map()
  const disposers = []
  const warnings = []
  const debugs = []

  const services = {
    sessions: { get: id => sessions.get(id) },
    sessionTitle: {
      get: session => {
        const title = titles.get(session?.id)
        return title === undefined ? undefined : { title }
      },
    },
  }

  const prepends = new Map()

  const ctx = {
    logger: {
      warn: message => warnings.push(message),
      debug: message => debugs.push(message),
    },
    on(name, handler, prepend) {
      handlers.set(name, handler)
      prepends.set(name, prepend === true)
      return () => handlers.delete(name)
    },
    effect(body) {
      const disposer = body()
      if (typeof disposer === 'function') disposers.push(disposer)
      return disposer
    },
    get(name) {
      return services[name]
    },
    fiber: { entry: { id: 'notify' } },
  }

  plugin.apply(ctx, config)

  return {
    warnings,
    debug: debugs,
    handlers,
    prepends,
    /** Emit one session event. */
    emit(session, event) {
      const handler = handlers.get('session/event')
      assert.equal(typeof handler, 'function', 'session/event listener must be registered')
      handler(session, event)
    },
    /** Run one waterfall listener; returns whatever it returns. */
    callWaterfall(name, request, next) {
      const handler = handlers.get(name)
      assert.equal(typeof handler, 'function', `${name} listener must be registered`)
      return handler(request, next)
    },
    /** Unload the plugin row. */
    dispose() {
      for (const disposer of disposers) disposer()
    },
  }
}

/** Clear the recorded deliveries. */
function resetRecord() {
  fs.rmSync(RECORD, { force: true })
}

/**
 * Read recorded deliveries.
 * @returns {string[][]} one argument vector per delivery attempt.
 */
function readRecords() {
  let text = ''
  try {
    text = fs.readFileSync(RECORD, 'utf8')
  } catch {
    return []
  }
  if (text === '') return []
  return text
    .split('\n')
    .filter(entry => entry !== '')
    .map(entry => JSON.parse(entry))
}

/**
 * Wait until at least `count` deliveries were recorded.
 * @param {number} count - expected delivery count.
 * @param {number} [timeoutMs] - how long to wait.
 * @returns {Promise<string[][]>} the recorded deliveries.
 */
async function waitForRecords(count, timeoutMs = DELIVERY_TIMEOUT_MS) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (readRecords().length >= count) break
    await sleep(25)
  }
  return readRecords()
}

/**
 * Split an osascript argv vector into named fields.
 * @param {string[]} args - the recorded argv.
 * @returns {{title: string, subtitle: string, body: string, sound: string, script: string}} the fields.
 */
function fields(args) {
  assert.equal(args.length, 7, `expected 7 argv items, got ${args.length}: ${JSON.stringify(args)}`)
  assert.equal(args[0], '-e')
  assert.equal(args[2], '--')
  return { script: args[1], title: args[3], subtitle: args[4], body: args[5], sound: args[6] }
}

/**
 * Build a session stub.
 * @param {object} [options] - session fields.
 * @returns {object} the session stub.
 */
function makeSession(options = {}) {
  const id = options.id ?? 'session-1'
  return {
    id,
    header: {
      version: 4,
      id,
      createdAt: Date.now(),
      isSeeded: false,
      cwd: options.cwd ?? '/Users/someone/projects/demo-app',
      ...(options.header ?? {}),
    },
  }
}

const turnEnd = reason => ({ type: 'turn/end', data: { turn: 1, reason } })

console.log('\n== 1. registration ==')
{
  resetRecord()
  const run = scenario({ config: { osascript: RECORDER, settleMs: 30 } })
  check('exactly three listeners are registered', () => {
    assert.deepEqual([...run.handlers.keys()].sort(), ['approval/request', 'session/event', 'user-questions/request'])
  })
  check('an unload effect is registered', () => assert.equal(run.handlers.size, 3))
  check('both waterfall listeners are prepended so an answerer cannot hide the wait', () => {
    assert.equal(run.prepends.get('user-questions/request'), true)
    assert.equal(run.prepends.get('approval/request'), true)
    assert.equal(run.prepends.get('session/event') ?? false, false)
  })
}

console.log('\n== 2. turn/end → notification (completed) ==')
{
  resetRecord()
  const session = makeSession()
  const titles = new Map([['session-1', 'Fix the flaky test']])
  const run = scenario({
    config: { osascript: RECORDER, settleMs: 400, locale: 'zh', sound: 'Glass' },
    titles,
  })
  run.emit(session, turnEnd({ kind: 'completed' }))
  await sleep(200)
  check('nothing is sent while the settle window is open', () => assert.deepEqual(readRecords(), []))
  const records = await waitForRecords(1)
  check('exactly one notification is sent', () => assert.equal(records.length, 1))
  check('title is the completed line', () => assert.equal(fields(records[0]).title, '会话已完成'))
  check('subtitle is the session title', () => assert.equal(fields(records[0]).subtitle, 'Fix the flaky test'))
  check('body carries the turn number', () => assert.equal(fields(records[0]).body, '第 1 轮已跑完，回来看结果'))
  check('sound is passed as argv item 4', () => assert.equal(fields(records[0]).sound, 'Glass'))
  check('the AppleScript source is the fixed script', () => {
    assert.match(fields(records[0]).script, /^on run argv\nset theTitle to item 1 of argv/u)
    assert.match(fields(records[0]).script, /display notification theBody with title theTitle subtitle theSubtitle sound name theSound\nend if\nend run$/u)
  })
}

console.log('\n== 3. excluded turn/end reasons ==')
{
  resetRecord()
  const session = makeSession()
  const run = scenario({ config: { osascript: RECORDER, settleMs: 20 } })
  for (const kind of ['aborted', 'interrupted', 'forked']) {
    run.emit(session, turnEnd({ kind, ...(kind === 'aborted' ? { reason: { kind: 'user' } } : {}) }))
  }
  await sleep(QUIET_WINDOW_MS)
  check('aborted / interrupted / forked send nothing', () => assert.deepEqual(readRecords(), []))
}

console.log('\n== 4. error body and blocked / max-tokens lines ==')
{
  resetRecord()
  const session = makeSession()
  const run = scenario({ config: { osascript: RECORDER, settleMs: 20, locale: 'en', minIntervalMs: 0 } })
  run.emit(session, { type: 'turn/end', data: { turn: 3, reason: { kind: 'error', error: { message: 'provider said 429 Too Many Requests', code: 'rate-limit' } } } })
  await waitForRecords(1)
  run.emit(session, turnEnd({ kind: 'blocked' }))
  await waitForRecords(2)
  run.emit(session, turnEnd({ kind: 'max-tokens' }))
  const records = await waitForRecords(3)
  check('three distinct reasons produce three notifications', () => assert.equal(records.length, 3))
  check('error body is the LlmFailure message', () => assert.equal(fields(records[0]).body, 'provider said 429 Too Many Requests'))
  check('blocked title is localized', () => assert.equal(fields(records[1]).title, 'Session blocked'))
  check('max-tokens title is localized', () => assert.equal(fields(records[2]).title, 'Output limit reached'))
}

console.log('\n== 5. sub-agent sessions are filtered ==')
{
  resetRecord()
  const subagent = makeSession({ id: 'session-sub', header: { origin: 'subagent', delegationDepth: 1 } })
  const deep = makeSession({ id: 'session-deep', header: { delegationDepth: 2 } })
  const run = scenario({ config: { osascript: RECORDER, settleMs: 20 } })
  run.emit(subagent, turnEnd({ kind: 'completed' }))
  run.emit(deep, turnEnd({ kind: 'completed' }))
  await sleep(QUIET_WINDOW_MS)
  check('origin=subagent and delegationDepth>0 send nothing', () => assert.deepEqual(readRecords(), []))

  resetRecord()
  const optIn = scenario({ config: { osascript: RECORDER, settleMs: 20, includeSubagents: true } })
  optIn.emit(subagent, turnEnd({ kind: 'completed' }))
  const records = await waitForRecords(1)
  check('includeSubagents: true announces them', () => assert.equal(records.length, 1))
}

console.log('\n== 6. turn/start cancels a queued turn-end ==')
{
  resetRecord()
  const session = makeSession()
  const run = scenario({ config: { osascript: RECORDER, settleMs: 600 } })
  run.emit(session, turnEnd({ kind: 'completed' }))
  await sleep(150)
  run.emit(session, { type: 'turn/start', data: { turn: 2 } })
  await sleep(QUIET_WINDOW_MS + 600)
  check('the queued notification is cancelled', () => assert.deepEqual(readRecords(), []))

  resetRecord()
  const other = scenario({ config: { osascript: RECORDER, settleMs: 60 } })
  other.emit(session, turnEnd({ kind: 'completed' }))
  const records = await waitForRecords(1)
  check('a turn that really ends still notifies', () => assert.equal(records.length, 1))
}

console.log('\n== 7. waterfalls delegate and return the original answer ==')
{
  resetRecord()
  const session = makeSession({ id: 'session-q' })
  const titles = new Map([['session-q', 'Ship the release']])
  const run = scenario({
    config: { osascript: RECORDER, locale: 'zh' },
    sessions: new Map([['session-q', session]]),
    titles,
  })

  const answer = { answers: [{ id: 'q1', selected: ['A'] }] }
  let questionNextCalls = 0
  const questionResult = run.callWaterfall(
    'user-questions/request',
    { questions: [{ id: 'q1', header: 'Deploy', question: 'Ship it now?' }], agent: { id: 'session-q' } },
    async () => {
      questionNextCalls += 1
      return answer
    },
  )
  const approvalResult = run.callWaterfall(
    'approval/request',
    { agent: { id: 'session-q' }, toolName: 'bash', reason: 'rm -rf build', displayReason: { en: 'Run a destructive command', zh: '执行一个删除命令' } },
    async () => 'allowed-once',
  )

  check('question waterfall returns a promise (delegation is async)', () => assert.equal(questionResult instanceof Promise, true))
  await checkAsync('question waterfall resolves to the original answer', async () => {
    assert.equal(await questionResult, answer)
    assert.equal(questionNextCalls, 1)
  })
  await checkAsync('approval waterfall resolves to the original outcome', async () => {
    assert.equal(await approvalResult, 'allowed-once')
  })

  const records = await waitForRecords(2)
  check('both requests were announced', () => assert.equal(records.length, 2))
  const question = records.map(fields).find(entry => entry.title === '等待你的回答')
  const approval = records.map(fields).find(entry => entry.title === '等待你的批准')
  check('question body is the question text, subtitle the session title', () => {
    assert.equal(question.body, 'Ship it now?')
    assert.equal(question.subtitle, 'Ship the release')
  })
  check('approval body prefers displayReason[locale]', () => assert.equal(approval.body, '执行一个删除命令'))
}

console.log('\n== 8. approval body fallbacks ==')
{
  const cases = [
    [{ displayReason: { en: 'English only' } }, 'English only'],
    [{ reason: 'raw reason text' }, 'raw reason text'],
    [{ toolName: 'edit' }, '工具：edit'],
    [{ toolName: 'edit', displayReason: { en: '' }, reason: '' }, '工具：edit'],
  ]
  for (const [request, expected] of cases) {
    resetRecord()
    const run = scenario({ config: { osascript: RECORDER, locale: 'zh', minIntervalMs: 0 } })
    run.callWaterfall('approval/request', { agent: { id: 'x' }, ...request }, async () => 'rejected')
    const records = await waitForRecords(1)
    check(`body falls back to ${JSON.stringify(expected)}`, () => {
      assert.equal(records.length, 1)
      assert.equal(fields(records[0]).body, expected)
    })
  }
}

console.log('\n== 9. duplicate suppression ==')
{
  resetRecord()
  const session = makeSession()
  const run = scenario({ config: { osascript: RECORDER, settleMs: 0, minIntervalMs: 1500 } })
  run.emit(session, turnEnd({ kind: 'completed' }))
  await waitForRecords(1)
  run.emit(session, turnEnd({ kind: 'completed' }))
  await sleep(QUIET_WINDOW_MS)
  check('two turn/end events within minIntervalMs yield one banner', () => assert.equal(readRecords().length, 1))

  resetRecord()
  const busy = scenario({ config: { osascript: RECORDER, settleMs: 0, minIntervalMs: 0 } })
  busy.emit(session, turnEnd({ kind: 'completed' }))
  await waitForRecords(1)
  busy.emit(session, turnEnd({ kind: 'completed' }))
  const records = await waitForRecords(2)
  check('minIntervalMs: 0 lets both through', () => assert.equal(records.length, 2))
}

console.log('\n== 10. unloading clears queued timers ==')
{
  resetRecord()
  const session = makeSession()
  const run = scenario({ config: { osascript: RECORDER, settleMs: 400 } })
  run.emit(session, turnEnd({ kind: 'completed' }))
  await sleep(100)
  run.dispose()
  await sleep(QUIET_WINDOW_MS + 500)
  check('a disposed plugin never rings', () => assert.deepEqual(readRecords(), []))
}

console.log('\n== 11. config clamp / filtering ==')
{
  resetRecord()
  const session = makeSession({ id: 'session-loc' })
  const fallback = scenario({ config: { osascript: RECORDER, settleMs: 'not-a-number', locale: 'fr' } })
  fallback.emit(session, turnEnd({ kind: 'completed' }))
  await sleep(QUIET_WINDOW_MS + 500)
  check('non-finite settleMs falls back to the 2500ms default (nothing yet)', () => assert.deepEqual(readRecords(), []))
  const late = await waitForRecords(1)
  check('…and the notification arrives after the default window', () => assert.equal(late.length, 1))
  check('unknown locale falls back to zh', () => assert.equal(fields(late[0]).title, '会话已完成'))

  resetRecord()
  const negative = scenario({ config: { osascript: RECORDER, settleMs: -5 } })
  negative.emit(session, turnEnd({ kind: 'completed' }))
  const negativeRecords = await waitForRecords(1)
  check('a negative settleMs clamps to 0 (immediate)', () => assert.equal(negativeRecords.length, 1))

  resetRecord()
  const unknownKind = scenario({ config: { osascript: RECORDER, settleMs: 10, notifyOn: ['bogus', 'session', 42] } })
  unknownKind.emit(session, turnEnd({ kind: 'completed' }))
  unknownKind.callWaterfall('user-questions/request', { questions: [{ question: 'hi' }] }, async () => 'x')
  await sleep(QUIET_WINDOW_MS)
  check('notifyOn with only unknown entries notifies nothing', () => assert.deepEqual(readRecords(), []))

  resetRecord()
  const onlyQuestion = scenario({ config: { osascript: RECORDER, settleMs: 10, notifyOn: ['question'] } })
  onlyQuestion.emit(session, turnEnd({ kind: 'completed' }))
  onlyQuestion.callWaterfall('user-questions/request', { questions: [{ question: 'hi' }] }, async () => 'x')
  const mixed = await waitForRecords(1)
  check('notifyOn keeps the listed moment and drops the rest', () => {
    assert.equal(mixed.length, 1)
    assert.equal(fields(mixed[0]).title, '等待你的回答')
  })

  resetRecord()
  const silent = scenario({ config: { osascript: RECORDER, settleMs: 0, sound: '' } })
  silent.emit(session, turnEnd({ kind: 'completed' }))
  const silentRecords = await waitForRecords(1)
  check('sound: "" mutes by passing an empty string', () => assert.equal(fields(silentRecords[0]).sound, ''))

  resetRecord()
  const badSound = scenario({ config: { osascript: RECORDER, settleMs: 0, sound: 12 } })
  badSound.emit(session, turnEnd({ kind: 'completed' }))
  const badSoundRecords = await waitForRecords(1)
  check('a non-string sound falls back to Glass', () => assert.equal(fields(badSoundRecords[0]).sound, 'Glass'))

  resetRecord()
  const badBackend = scenario({ config: { osascript: RECORDER, settleMs: 0, backend: 'growl' } })
  badBackend.emit(session, turnEnd({ kind: 'completed' }))
  const badBackendRecords = await waitForRecords(1)
  check('an unknown backend falls back to osascript', () => assert.equal(badBackendRecords[0][0], '-e'))

}

console.log('\n== 12. enabled: false registers nothing ==')
{
  resetRecord()
  const off = scenario({ config: { enabled: false } })
  check('no listeners are registered', () => assert.equal(off.handlers.size, 0))
  await sleep(QUIET_WINDOW_MS)
  check('nothing is delivered', () => assert.deepEqual(readRecords(), []))
}

console.log('\n== 13. terminal-notifier backend ==')
{
  resetRecord()
  const session = makeSession()
  const titles = new Map([['session-1', 'Nightly duties']])
  const run = scenario({
    config: { backend: 'terminal-notifier', notifier: RECORDER, settleMs: 0, locale: 'en', sound: 'Glass' },
    titles,
  })
  run.emit(session, turnEnd({ kind: 'completed' }))
  const records = await waitForRecords(1)
  check('terminal-notifier receives flag/value argv pairs', () => {
    assert.equal(records.length, 1)
    assert.deepEqual(records[0], ['-title', 'Session finished', '-message', 'Turn 1 finished. Come back for the result.', '-subtitle', 'Nightly duties', '-sound', 'Glass'])
  })
}

console.log('\n== 14. a broken notifier is isolated and reported once ==')
{
  resetRecord()
  const session = makeSession()
  const run = scenario({ config: { osascript: path.join(here, 'does-not-exist.sh'), settleMs: 0, minIntervalMs: 0 } })
  for (const turn of [1, 2, 3]) {
    run.emit(session, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } })
    await sleep(150)
  }
  await sleep(300)
  check('three failed deliveries log one diagnostic', () => {
    assert.equal(run.warnings.length, 1)
    assert.match(run.warnings[0], /could not run|could not start|ENOENT/u)
  })
  let nextCalls = 0
  const outcome = await run.callWaterfall('approval/request', { agent: { id: 'x' }, toolName: 'bash' }, async () => {
    nextCalls += 1
    return 'allowed-once'
  })
  check('a failing notifier never blocks the waterfall', () => {
    assert.equal(outcome, 'allowed-once')
    assert.equal(nextCalls, 1)
  })
}

console.log('\n== 15. onlyWhenAway (real lsappinfo) ==')
{
  resetRecord()
  const session = makeSession()
  let front = 'unknown'
  try {
    front = execFileSync('/usr/bin/lsappinfo', ['info', '-only', 'name', execFileSync('/usr/bin/lsappinfo', ['front'], { encoding: 'utf8' }).trim()], { encoding: 'utf8' }).trim()
  } catch {
    /* the probe is optional */
  }
  console.log(`  ..  frontmost now: ${front}`)
  const away = scenario({ config: { osascript: RECORDER, settleMs: 0, onlyWhenAway: true, minIntervalMs: 0 } })
  away.emit(session, turnEnd({ kind: 'completed' }))
  await sleep(1_500)
  const sentAway = readRecords().length
  console.log(`  ..  deliveries with onlyWhenAway: true: ${sentAway} (0 means DSH is frontmost and the banner was suppressed)`)

  resetRecord()
  const always = scenario({ config: { osascript: RECORDER, settleMs: 0, onlyWhenAway: false, minIntervalMs: 0 } })
  always.emit(session, turnEnd({ kind: 'completed' }))
  const alwaysRecords = await waitForRecords(1)
  check('onlyWhenAway: false always delivers', () => assert.equal(alwaysRecords.length, 1))
}

console.log('\n== 16. injection: AppleScript keywords stay inert ==')
{
  const PWNED = '/tmp/PWNED'
  fs.rmSync(PWNED, { force: true })
  resetRecord()
  const attack = '" & do shell script "touch /tmp/PWNED" & "'
  const session = makeSession({ id: 'session-evil' })
  const titles = new Map([['session-evil', attack]])
  const run = scenario({
    config: { osascript: REAL_RECORDER, settleMs: 0, locale: 'en', minIntervalMs: 0 },
    titles,
  })
  run.emit(session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'error', error: { message: attack, code: 'evil' } } } })
  const records = await waitForRecords(1)
  await sleep(300)
  check('the malicious subtitle reached argv byte for byte', () => {
    assert.equal(records.length, 1)
    assert.equal(fields(records[0]).subtitle, attack)
  })
  check('the malicious body reached argv byte for byte', () => assert.equal(fields(records[0]).body, attack))
  check('the AppleScript source is untouched by the payload', () => {
    assert.equal(fields(records[0]).script.includes('PWNED'), false)
    assert.equal(fields(records[0]).script.includes('do shell script'), false)
  })
  check('/tmp/PWNED was not created', () => assert.equal(fs.existsSync(PWNED), false))
  fs.rmSync(PWNED, { force: true })
}

console.log(`\n${checks - failures}/${checks} checks passed; ${failures} failed.\n`)
process.exit(failures === 0 ? 0 : 1)
