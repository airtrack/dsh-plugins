/**
 * Tests for Markdown `file://` link normalization (`lib/markdown-links.js`) and
 * its integration into `AcpManager` (`lib/manager.js`).
 *
 * Run: node test/markdown-links-test.mjs
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  applyEditsToChunks,
  normalizeMarkdownFileLinks,
  normalizeMarkdownFileLinksWithEdits,
  rewriteFileUri,
} from '../lib/markdown-links.js'
import { AcpManager } from '../lib/manager.js'

const NODE = process.execPath
const ACP_SDK_URL = import.meta.resolve('@agentclientprotocol/sdk')

let failures = 0
function check(label, condition, detail) {
  if (condition) {
    console.log(`  ok   ${label}`)
    return
  }
  failures += 1
  console.log(`  FAIL ${label}${detail === undefined ? '' : ` — ${detail}`}`)
}

async function waitUntil(predicate, { timeoutMs = 5000, stepMs = 20 } = {}) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return true
    await new Promise(resolve => setTimeout(resolve, stepMs))
  }
  return predicate()
}

// ------------------------------------------------------------------ rewriteFileUri
console.log('rewriteFileUri')
{
  const cases = [
    ['file:///Users/me/app.ts', '/Users/me/app.ts'],
    ['FILE:///Users/me/app.ts#L10-L20', '/Users/me/app.ts#L10-L20'],
    ['file:///Users/me/app.ts:42:5', '/Users/me/app.ts:42:5'],
    ['file:///Users/me/My%20Notes.md#L3', '/Users/me/My%20Notes.md#L3'],
    ['file:///Users/me/My Notes.md#L3', '/Users/me/My Notes.md#L3'],
    ['file://localhost/Users/me/app.ts#L7', '/Users/me/app.ts#L7'],
    ['file://LOCALHOST/C:/work/app.ts#L2', 'C:/work/app.ts#L2'],
    ['file:///C:/work/app.ts:12', 'C:/work/app.ts:12'],
    ['file:///C%3A/work/app.ts#L4', 'C:/work/app.ts#L4'],
    ['file:///C:%5Cwork%5Capp.ts', 'C:%5Cwork%5Capp.ts'],
    ['file://server/share/app.ts:24', '//server/share/app.ts:24'],
    ['file:///Users/me/a%23b%3Fc.txt', '/Users/me/a%23b%3Fc.txt'],
    // Non-rewritable / invalid inputs
    ['https://example.com/a.ts', undefined],
    ['/Users/me/app.ts', undefined],
    ['file:///', undefined],
    ['file://localhost', undefined],
    ['file://localhost/', undefined],
    ['file:///Users/me/app.ts?raw=1', undefined],
    ['file:///Users/me/%ZZ.ts', undefined],
    ['file:///Users/me/%00.ts', undefined],
  ]
  for (const [input, expected] of cases) {
    const actual = rewriteFileUri(input)
    check(`rewrite ${input}`, actual === expected, `got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`)
  }
}

// ------------------------------------------------------------------ inline & reference markdown
console.log('normalizeMarkdownFileLinks: inline, image, table, reference links')
{
  check('basic file:// link with line range',
    normalizeMarkdownFileLinks('See [models.rs](file:///Users/me/src/models.rs#L10-L20).')
      === 'See [models.rs](/Users/me/src/models.rs#L10-L20).')

  check('code-formatted label',
    normalizeMarkdownFileLinks('Edited [`app.ts`](file:///Users/me/app.ts#L5).')
      === 'Edited [`app.ts`](/Users/me/app.ts#L5).')

  check('angle-bracketed destination with raw spaces',
    normalizeMarkdownFileLinks('Open [My Notes](<file:///Users/me/My Notes.md#L12>).')
      === 'Open [My Notes](</Users/me/My Notes.md#L12>).')

  check('balanced parentheses in path',
    normalizeMarkdownFileLinks('See [a.ts](file:///Users/me/dir(1)/a.ts#L3).')
      === 'See [a.ts](/Users/me/dir(1)/a.ts#L3).')

  check('link titles preserved (double, single, paren)',
    normalizeMarkdownFileLinks(
      '[a](file:///Users/me/a.ts "Title A") [b](file:///Users/me/b.ts \'Title B\') [c](file:///Users/me/c.ts (Title C))',
    ) === '[a](/Users/me/a.ts "Title A") [b](/Users/me/b.ts \'Title B\') [c](/Users/me/c.ts (Title C))')

  check('local image and linked image',
    normalizeMarkdownFileLinks('[![chart](file:///Users/me/chart.png)](file:///Users/me/chart.png)')
      === '[![chart](/Users/me/chart.png)](/Users/me/chart.png)')

  check('nested list & markdown table',
    normalizeMarkdownFileLinks(
      '    - [RippleSettings.swift](file:///Users/me/RippleSettings.swift)\n\n| File | Line |\n| --- | --- |\n| [a.ts](file:///Users/me/a.ts#L8) | 8 |',
    ) === '    - [RippleSettings.swift](/Users/me/RippleSettings.swift)\n\n| File | Line |\n| --- | --- |\n| [a.ts](/Users/me/a.ts#L8) | 8 |')

  check('escaped bracket inside label still rewrites outer link',
    normalizeMarkdownFileLinks('[foo\\]](file:///Users/me/a.ts)')
      === '[foo\\]](/Users/me/a.ts)')

  check('reference link definitions',
    normalizeMarkdownFileLinks(
      'See [doc][d] and [spaced][s].\n\n[d]: file:///Users/me/doc.md#L4 "Doc"\n[s]: <file:///Users/me/My Doc.md>\n> [q]: file:///Users/me/quoted.md',
    ) === 'See [doc][d] and [spaced][s].\n\n[d]: /Users/me/doc.md#L4 "Doc"\n[s]: </Users/me/My Doc.md>\n> [q]: /Users/me/quoted.md')
}

// ------------------------------------------------------------------ code spans, fences & untouched prose
console.log('normalizeMarkdownFileLinks: untouched code spans, fences, escapes, prose')
{
  const unchanged = [
    'Use `[notes.md](file:///Users/me/notes.md)` for links.',
    'Double ``[notes.md](file:///Users/me/notes.md)`` code span.',
    '```markdown\n[notes.md](file:///Users/me/notes.md)\n```',
    '~~~md\n[notes.md](file:///Users/me/notes.md)\n~~~',
    '  ```ts\n  // [notes.md](file:///Users/me/notes.md)\n  ```',
    '> ```\n> [notes.md](file:///Users/me/notes.md)\n> ```',
    'Escaped \\[notes.md\\](file:///Users/me/notes.md).',
    'Bare autolink <file:///Users/me/notes.md> and prose file:///Users/me/notes.md.',
    'Unclosed [notes.md](file:///Users/me/notes.md without paren.',
    'Query [notes.md](file:///Users/me/notes.md?raw=1).',
    'Web [site](https://example.com/a) and bare [local](/Users/me/notes.md).',
  ]
  for (const sample of unchanged) {
    const out = normalizeMarkdownFileLinks(sample)
    check(`unchanged: ${sample.replace(/\n/g, '\\n').slice(0, 56)}`, out === sample, `got ${JSON.stringify(out)}`)
  }

  // Fence closed properly: links after fence are rewritten while inside fence stay untouched.
  const mixed = '```\n[inside](file:///Users/me/in.ts)\n```\n\n[outside](file:///Users/me/out.ts#L9)'
  check('rewrites after closed fence only',
    normalizeMarkdownFileLinks(mixed) === '```\n[inside](file:///Users/me/in.ts)\n```\n\n[outside](/Users/me/out.ts#L9)')

  // Unclosed backtick in one paragraph must not suppress links in the following paragraph.
  const unclosedTick = 'Dangling ` tick in paragraph 1.\n\nSee [next.ts](file:///Users/me/next.ts).'
  check('unclosed backtick does not cross blank line',
    normalizeMarkdownFileLinks(unclosedTick) === 'Dangling ` tick in paragraph 1.\n\nSee [next.ts](/Users/me/next.ts).')

  // Link inside reference definition title is not rewritten.
  const refWithTitle = '[r]: file:///Users/me/r.ts "see [x](file:///Users/me/x.ts)"'
  check('reference definition title untouched',
    normalizeMarkdownFileLinks(refWithTitle) === '[r]: /Users/me/r.ts "see [x](file:///Users/me/x.ts)"')
}

// ------------------------------------------------------------------ applyEditsToChunks
console.log('applyEditsToChunks')
{
  const chunks = [
    { time: 100, text: 'See [a.ts](fi' },
    { time: 120, text: 'le://' },
    { time: 140, text: '/Users/me/a.ts#L4) and [b.ts](file:///Users/me/b.ts).' },
  ]
  const joined = chunks.map(c => c.text).join('')
  const { text, edits } = normalizeMarkdownFileLinksWithEdits(joined)
  const rewritten = applyEditsToChunks(chunks, edits)
  check('edits count is 2', edits.length === 2, edits.length)
  check('rewritten chunks join to normalized text',
    rewritten.map(c => c.text).join('') === text,
    JSON.stringify(rewritten))
  check('first chunk timestamp preserved', rewritten[0]?.time === 100, rewritten[0]?.time)
  check('last chunk timestamp preserved', rewritten.at(-1)?.time === 140, rewritten.at(-1)?.time)
}

// ------------------------------------------------------------------ AcpManager end-to-end
console.log('AcpManager normalizes file:// links & PascalCase tool calls')
{
  const work = await mkdtemp(join(tmpdir(), 'acp-mdlinks-work-'))
  const dir = await mkdtemp(join(tmpdir(), 'acp-mdlinks-dir-'))
  const fakeAgentPath = join(work, 'fake-link-agent.mjs')

  await writeFile(fakeAgentPath, `#!/usr/bin/env node
import { Readable, Writable } from 'node:stream'
import { agent, ndJsonStream } from ${JSON.stringify(ACP_SDK_URL)}

const stream = ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin))
const app = agent({ name: 'fake-link-agent' })

app.onRequest('initialize', () => ({ protocolVersion: 1, agentCapabilities: {} }))
app.onRequest('session/new', () => ({ sessionId: 'link-sess-1' }))
app.onRequest('session/prompt', async ({ params, client }) => {
  const send = update => client.notify('session/update', { sessionId: params.sessionId, update })
  await send({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'Checking [foo.ts](file://' } })
  await send({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: '/work/foo.ts#L1).' } })
  await send({
    sessionUpdate: 'tool_call',
    toolCallId: 'call-edit-1',
    title: 'File foo.ts',
    kind: 'edit',
    status: 'in_progress',
    rawInput: { Path: '/work/foo.ts', Target: 'const a = 1', Replacement: 'const a = 2' },
    locations: [{ path: '/work/foo.ts' }],
  })
  await send({
    sessionUpdate: 'tool_call_update',
    toolCallId: 'call-edit-1',
    status: 'completed',
    content: [{ type: 'diff', path: '/work/foo.ts', oldText: 'const a = 1\\n', newText: 'const a = 2\\n' }],
  })
  await send({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Updated [foo.ts](file:' } })
  await send({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: ${JSON.stringify('///work/foo.ts#L1) and `foo.ts`.\n\n```md\n[keep](file:///work/keep.ts)\n```')} } })
  return { stopReason: 'end_turn' }
})

app.connect(stream)
`)

  const events = []
  const session = {
    id: 'sess-links',
    header: { id: 'sess-links', cwd: work, version: 4, createdAt: Date.now() },
    append(type, data) {
      const event = { type, seq: events.length, time: Date.now(), data }
      events.push(event)
      return event
    },
    readEvents: async (from = 0) => events.slice(from),
    snapshotEvents: (from = 0) => events.slice(from),
  }
  const sessions = new Map([[session.id, session]])
  const ctx = {
    sessions: { get: id => sessions.get(id), list: () => [...sessions.values()], flush: async () => true },
    agents: {
      get: () => undefined,
      list: () => [],
      turnBoundaryOf: () => ({
        lastTurn: events.reduce((last, e) => e.type === 'turn/end' ? Math.max(last, e.data.turn) : last, 0),
        openTurnStartSeq: null,
      }),
    },
    get: name => name === 'workingDirectory' ? { get: () => work, defaultDirectory: work } : undefined,
    emit: () => {},
  }
  const logger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} }
  const manager = new AcpManager(ctx, { dir, logger })
  try {
    await manager.load()
    await manager.saveConfig([{
      id: 'link-agent',
      name: 'Fake Link Agent',
      command: NODE,
      args: [fakeAgentPath],
      env: {},
      enabled: true,
    }])
    await manager.attach(session.id, 'link-agent')
    await manager.prompt(session.id, 'edit foo.ts')
    await waitUntil(() => !manager.stateView(session.id).running)

    const assistantMessages = events.filter(e => e.type === 'assistant/message')
    const reasoningBlock = assistantMessages[0]?.data?.message?.content?.find(b => b.type === 'reasoning')
    const reasoningStream = assistantMessages[0]?.data?.stream?.find(s => s.type === 'reasoning-chunks')
    check('reasoning file:// link normalized across chunks',
      reasoningBlock?.text === 'Checking [foo.ts](/work/foo.ts#L1).',
      reasoningBlock?.text)
    check('reasoning stream chunks match normalized reasoning',
      reasoningStream?.texts?.join('') === reasoningBlock?.text,
      JSON.stringify(reasoningStream?.texts))

    const toolCall = events.find(e => e.type === 'tool/call')
    const toolArgs = toolCall ? JSON.parse(toolCall.data.arguments) : {}
    check('edit tool/call carries old_string and new_string for deliverables',
      toolCall?.data?.name === 'edit'
        && toolArgs.file_path === '/work/foo.ts'
        && toolArgs.old_string === 'const a = 1'
        && toolArgs.new_string === 'const a = 2',
      JSON.stringify(toolCall?.data))

    const closing = assistantMessages.at(-1)
    const textBlock = closing?.data?.message?.content?.find(b => b.type === 'text')
    const textStream = closing?.data?.stream?.find(s => s.type === 'text-chunks')
    const expectedText = 'Updated [foo.ts](/work/foo.ts#L1) and `foo.ts`.\n\n```md\n[keep](file:///work/keep.ts)\n```'
    check('closing text file:// link normalized and fenced code preserved',
      textBlock?.text === expectedText,
      JSON.stringify(textBlock?.text))
    check('closing text stream chunks match normalized text',
      textStream?.texts?.join('') === expectedText,
      JSON.stringify(textStream?.texts))
  } finally {
    await manager.dispose().catch(() => {})
    await rm(work, { recursive: true, force: true }).catch(() => {})
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

console.log(failures === 0 ? 'MARKDOWN LINKS OK' : `MARKDOWN LINKS FAILURES: ${failures}`)
process.exit(failures === 0 ? 0 : 1)
