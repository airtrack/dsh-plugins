/**
 * Tool-presentation tests: ACP tool calls must land on the native harness card
 * families (bash/read/edit/write/grep/glob/web) with arguments and result shapes
 * those cards parse, and stay on the plugin's fallback card when no native
 * family fits.
 *
 * Run: node test/tool-presentation-test.mjs
 */

import { classifyToolCall, presentToolCall, presentToolResult } from '../lib/tool-presentation.js'

let failures = 0
function check(label, condition, detail) {
  if (condition) {
    console.log(`  ok   ${label}`)
    return
  }
  failures += 1
  console.log(`  FAIL ${label}${detail === undefined ? '' : ` — ${detail}`}`)
}

const cwd = '/work/project'

// ------------------------------------------------------------------ execute
console.log('execute -> bash')
{
  const call = {
    toolCallId: 'c1',
    title: 'Run tests',
    kind: 'execute',
    rawInput: { command: 'npm test' },
    content: [{ type: 'content', content: { type: 'text', text: 'PASS' } }],
    rawOutput: { exitCode: 0 },
  }
  const presented = presentToolCall(call)
  check('family', presented.family === 'bash', presented.family)
  const args = JSON.parse(presented.arguments)
  check('name bash', presented.name === 'bash')
  check('command arg', args.command === 'npm test')
  check('description arg', args.description === 'Run tests', args.description)
  const result = presentToolResult({ ...call, presentation: presented }, { cwd, status: 'completed' })
  check('single text block', result?.content?.length === 1 && result.content[0].type === 'text')
  check('exit marker appended', typeof result?.content?.[0]?.text === 'string' && result.content[0].text.endsWith('[exit code: 0]'), result?.content?.[0]?.text)
  check('cwd metadata', result?.meta?.cwd === cwd)
}

console.log('execute without text content -> rawOutput rendering')
{
  const call = {
    toolCallId: 'c7',
    title: 'Run',
    kind: 'execute',
    rawInput: { command: 'ls' },
    rawOutput: { stdout: 'a.txt' },
  }
  const presented = presentToolCall(call)
  const result = presentToolResult({ ...call, presentation: presented }, { cwd })
  check('rawOutput text used', result?.content?.[0]?.text.includes('a.txt'), result?.content?.[0]?.text)
}

// ------------------------------------------------------------------ write
console.log('write (agy style: kind other, title write) -> write')
{
  const call = {
    toolCallId: 'c2',
    title: 'write',
    kind: 'other',
    rawInput: { file_path: 'src/app.ts', content: 'export const x = 1\n' },
    content: [{ type: 'content', content: { type: 'text', text: '<path>/work/project/src/app.ts</path>\n<type>file</type>\n<content>\nexport const x = 1\n</content>' } }],
  }
  const presented = presentToolCall(call)
  check('family write', presented.family === 'write', presented.family)
  const args = JSON.parse(presented.arguments)
  check('file_path', args.file_path === 'src/app.ts', args.file_path)
  check('content', args.content === 'export const x = 1\n')
  const result = presentToolResult({ ...call, presentation: presented }, { cwd })
  check('absolute path metadata', result?.meta?.path === '/work/project/src/app.ts', result?.meta?.path)
}

console.log('write without inline content -> whole-file diff from the result envelope')
{
  const call = {
    toolCallId: 'c6',
    title: 'write',
    kind: 'other',
    rawInput: { file_path: 'src/app.ts' },
    content: [{
      type: 'content',
      content: { type: 'text', text: '<path>/work/project/src/app.ts</path>\n<type>file</type>\n<content>\nexport const y = 2\n</content>' },
    }],
  }
  const presented = presentToolCall(call)
  check('family write', presented.family === 'write', presented.family)
  const result = presentToolResult({ ...call, presentation: presented }, { cwd })
  check('whole-file diff', result?.meta?.diffs?.[0]?.oldText === null && result?.meta?.diffs?.[0]?.newText === 'export const y = 2')
  check('diff path display', result?.meta?.diffs?.[0]?.path === 'src/app.ts')
}

// ------------------------------------------------------------------ edit with diffs
console.log('edit with ACP diff blocks -> edit + native diffs')
{
  const call = {
    toolCallId: 'c3',
    title: 'Edit src/app.ts',
    kind: 'edit',
    rawInput: { file_path: 'src/app.ts' },
    content: [
      { type: 'diff', path: 'src/app.ts', oldText: 'a\n', newText: 'b\n' },
      { type: 'content', content: { type: 'text', text: 'Updated src/app.ts' } },
    ],
  }
  const presented = presentToolCall(call)
  check('family edit', presented.family === 'edit', presented.family)
  const result = presentToolResult({ ...call, presentation: presented }, { cwd })
  check('diff metadata', Array.isArray(result?.meta?.diffs) && result.meta.diffs[0].newText === 'b\n', JSON.stringify(result?.meta))
  check('diff path display', result?.meta?.diffs?.[0]?.path === 'src/app.ts')
  check('content is text summary', result?.content?.[0]?.text === 'Updated src/app.ts')
}

// ------------------------------------------------------------------ read
console.log('read with the native envelope -> read + lines metadata')
{
  const call = {
    toolCallId: 'c4',
    title: 'Read file',
    kind: 'read',
    rawInput: { file_path: 'src/app.ts' },
    content: [{
      type: 'content',
      content: { type: 'text', text: '<path>/work/project/src/app.ts</path>\n<type>file</type>\n<content>\nline one\nline two\n</content>' },
    }],
  }
  const presented = presentToolCall(call)
  check('family read', presented.family === 'read', presented.family)
  const result = presentToolResult({ ...call, presentation: presented }, { cwd })
  check('envelope kept', result?.content?.[0]?.text.startsWith('<path>'))
  check('total lines', result?.meta?.totalLines === 2, result?.meta?.totalLines)
  check('line numbers', result?.meta?.lines?.[1]?.number === 2 && result.meta.lines[1].text === 'line two')
  check('offset one', result?.meta?.offset === 1)
}

console.log('read with plain text -> wrapped envelope')
{
  const call = {
    toolCallId: 'c5',
    title: 'read',
    kind: 'read',
    rawInput: { file_path: 'src/app.ts' },
    content: [{ type: 'content', content: { type: 'text', text: 'one\ntwo' } }],
  }
  const presented = presentToolCall(call)
  const result = presentToolResult({ ...call, presentation: presented }, { cwd })
  check('wrapped', result?.content?.[0]?.text === '<path>src/app.ts</path>\n<type>file</type>\n<content>\none\ntwo\n</content>')
  check('lines', result?.meta?.totalLines === 2)
}

// ------------------------------------------------------------------ search
console.log('search and fetch families')
{
  const grep = presentToolCall({ title: 'Search code', kind: 'search', rawInput: { pattern: 'useState', path: 'src' } })
  check('grep family', grep.family === 'grep', grep.family)
  check('pattern arg', JSON.parse(grep.arguments).pattern === 'useState')
  const glob = presentToolCall({ title: 'Glob files', kind: 'search', rawInput: { pattern: '**/*.ts' } })
  check('glob family', glob.family === 'glob', glob.family)
  const webSearch = presentToolCall({ title: 'Web search', kind: 'search', rawInput: { query: 'agent client protocol' } })
  check('web_search family', webSearch.family === 'web_search', webSearch.family)
  check('queries arg', JSON.stringify(JSON.parse(webSearch.arguments).queries) === '["agent client protocol"]')
  const fetch = presentToolCall({ title: 'Fetch docs', kind: 'fetch', rawInput: { url: 'https://example.com' } })
  check('web_fetch family', fetch.family === 'web_fetch', fetch.family)
  check('url arg', JSON.parse(fetch.arguments).url === 'https://example.com')
}

// ------------------------------------------------------------------ fallback
console.log('unknown kinds stay on the fallback card')
{
  for (const call of [
    { title: 'Think', kind: 'think', rawInput: {} },
    { title: 'Execute', kind: 'execute', rawInput: {} },
    { title: 'Mystery', kind: 'other', rawInput: { weird: true } },
  ]) {
    const presented = presentToolCall(call)
    check(`${call.title} -> acp`, presented.name === 'acp' && presented.family === null, presented.name)
    check(`${call.title} keeps ACP args`, JSON.parse(presented.arguments).kind === call.kind)
  }
  check('no native result for the fallback', presentToolResult({ presentation: { family: null } }) === null)
}

// ------------------------------------------------------------------ classification helpers
console.log('classification')
{
  check('execute', classifyToolCall({ title: 'Run', kind: 'execute', rawInput: { command: 'ls' } }) === 'bash')
  check('read', classifyToolCall({ title: 'Read', kind: 'read', rawInput: { path: 'a' } }) === 'read')
  check('diff block alone', classifyToolCall({ title: 'Patch', kind: 'other', content: [{ type: 'diff', path: 'a', oldText: 'x', newText: 'y' }] }) === 'edit')
  check('write content', classifyToolCall({ title: 'Write', kind: 'other', rawInput: { file_path: 'a', content: 'x' } }) === 'write')
}

console.log(failures === 0 ? 'TOOL PRESENTATION OK' : `TOOL PRESENTATION FAILURES: ${failures}`)
process.exit(failures === 0 ? 0 : 1)
