/**
 * Tool-presentation tests: ACP tool calls must land on the native harness card
 * families (bash/read/edit/write/grep/glob/web) with arguments and result shapes
 * those cards parse, and stay on the plugin's fallback card when no native
 * family fits.
 *
 * Run: node test/tool-presentation-test.mjs
 */

import { classifyToolCall, presentToolCall, presentToolResult, stripToolContentImageData } from '../lib/tool-presentation.js'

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
  check('edit with "add" in title stays edit', classifyToolCall({
    title: 'Add helper export to app.ts',
    kind: 'edit',
    rawInput: { file_path: 'app.ts', old_string: 'a', new_string: 'a\nb' },
  }) === 'edit')
}

// ------------------------------------------------------------------ Batch 1 card alignment
console.log('Batch 1 native card alignment (bash workdir, read offset, search & web meta)')
{
  const bashSub = presentToolCall({
    title: 'Run tests in sub',
    kind: 'execute',
    rawInput: { command: 'pnpm test', workdir: 'packages/sub' },
  })
  const bashSubRes = presentToolResult({
    title: 'Run tests in sub',
    kind: 'execute',
    rawInput: { command: 'pnpm test', workdir: 'packages/sub' },
    presentation: bashSub,
    content: [{ type: 'content', content: { type: 'text', text: 'ok' } }],
    rawOutput: { exitCode: 0 },
  }, { cwd, status: 'completed' })
  check('bash relative workdir resolves under cwd',
    bashSubRes?.meta?.cwd === '/work/project/packages/sub',
    bashSubRes?.meta?.cwd)

  const readOffsetCall = {
    title: 'Read slice',
    kind: 'read',
    rawInput: { file_path: 'src/app.ts', offset: 120, limit: 2 },
    content: [{ type: 'content', content: { type: 'text', text: 'line 120\nline 121' } }],
  }
  const readOffsetPres = presentToolCall(readOffsetCall)
  const readOffsetRes = presentToolResult({ ...readOffsetCall, presentation: readOffsetPres }, { cwd })
  check('read preserves offset', readOffsetRes?.meta?.offset === 120, readOffsetRes?.meta?.offset)
  check('read numbers lines from offset',
    readOffsetRes?.meta?.lines?.[0]?.number === 120 && readOffsetRes?.meta?.lines?.[1]?.number === 121,
    JSON.stringify(readOffsetRes?.meta?.lines))
  check('read totalLines covers offset range', readOffsetRes?.meta?.totalLines === 121, readOffsetRes?.meta?.totalLines)

  const grepComma = presentToolCall({
    title: 'Grep',
    kind: 'search',
    rawInput: { pattern: 'foo', include: '*.ts,*.js' },
  })
  check('grep drops invalid unbraced comma include', JSON.parse(grepComma.arguments).include === undefined)
  const grepTextCall = {
    title: 'Grep',
    kind: 'search',
    rawInput: { pattern: 'foo', path: 'src' },
    content: [{ type: 'content', content: { type: 'text', text: 'src/a.ts:42:const foo = 1\nsrc/a.ts:50:return foo' } }],
  }
  const grepRes = presentToolResult({ ...grepTextCall, presentation: presentToolCall(grepTextCall) }, { cwd, status: 'completed' })
  check('grep shape matches', grepRes?.meta?.shape === 'matches' && grepRes?.meta?.total === 2 && grepRes?.meta?.truncated === false,
    JSON.stringify(grepRes?.meta))
  check('grep groups file matches',
    grepRes?.meta?.files?.[0]?.path === 'src/a.ts' && grepRes.meta.files[0].matches[0].lineNumber === 42)

  const globCall = {
    title: 'Glob files',
    kind: 'search',
    rawInput: { pattern: '**/*.ts' },
    content: [{ type: 'content', content: { type: 'text', text: 'src/a.ts\nsrc/b.ts' } }],
  }
  const globRes = presentToolResult({ ...globCall, presentation: presentToolCall(globCall) }, { cwd, status: 'completed' })
  check('glob shape paths',
    globRes?.meta?.shape === 'paths' && globRes?.meta?.total === 2 && globRes?.meta?.paths?.[1] === 'src/b.ts',
    JSON.stringify(globRes?.meta))

  const wsCall = {
    title: 'Web search',
    kind: 'search',
    rawInput: { query: 'acp protocol' },
    rawOutput: {
      answer: 'Summary here',
      sources: [{ url: 'https://agentclientprotocol.com', title: 'ACP Docs', snippet: 'Spec' }],
      truncated: false,
    },
  }
  const wsRes = presentToolResult({ ...wsCall, presentation: presentToolCall(wsCall) }, { cwd, status: 'completed' })
  check('web_search structured sources meta',
    Array.isArray(wsRes?.meta?.sources) && wsRes.meta.sources[0].url === 'https://agentclientprotocol.com' && wsRes.meta.truncated === false,
    JSON.stringify(wsRes?.meta))

  const wfCall = {
    title: 'Fetch docs',
    kind: 'fetch',
    rawInput: { url: 'https://example.com/spec' },
    rawOutput: { statusCode: 200, truncated: false },
    content: [{ type: 'content', content: { type: 'text', text: 'Spec body' } }],
  }
  const wfRes = presentToolResult({ ...wfCall, presentation: presentToolCall(wfCall) }, { cwd, status: 'completed' })
  check('web_fetch statusCode and url meta',
    wfRes?.meta?.url === 'https://example.com/spec' && wfRes?.meta?.statusCode === 200 && wfRes?.meta?.truncated === false,
    JSON.stringify(wfRes?.meta))
}

// ------------------------------------------------------------------ PascalCase & multi-edit inputs
console.log('PascalCase and multi-edit tool arguments (deliverables compatibility)')
{
  const agyWrite = presentToolCall({
    title: 'File src/new.ts',
    kind: 'edit',
    rawInput: { Path: '/work/project/src/new.ts', Content: 'export const ok = true\n', Overwrite: true },
  })
  const agyWriteArgs = JSON.parse(agyWrite.arguments)
  check('PascalCase Content -> write family', agyWrite.family === 'write', agyWrite.family)
  check('PascalCase write extracts file_path and content',
    agyWriteArgs.file_path === '/work/project/src/new.ts' && agyWriteArgs.content === 'export const ok = true\n',
    agyWrite.arguments)

  const agyEmptyWrite = presentToolCall({
    title: 'File src/empty.ts',
    kind: 'edit',
    rawInput: { Path: '/work/project/src/empty.ts', Content: '' },
  })
  check('empty string Content still classifies as write with content=""',
    agyEmptyWrite.family === 'write' && JSON.parse(agyEmptyWrite.arguments).content === '',
    agyEmptyWrite.arguments)

  const agyEdit = presentToolCall({
    title: 'File src/app.ts',
    kind: 'edit',
    rawInput: { Path: '/work/project/src/app.ts', Target: 'oldLine()', Replacement: 'newLine()' },
  })
  const agyEditArgs = JSON.parse(agyEdit.arguments)
  check('PascalCase Target/Replacement -> edit family', agyEdit.family === 'edit', agyEdit.family)
  check('PascalCase edit extracts old_string and new_string',
    agyEditArgs.file_path === '/work/project/src/app.ts'
      && agyEditArgs.old_string === 'oldLine()'
      && agyEditArgs.new_string === 'newLine()',
    agyEdit.arguments)

  const agyDeleteEdit = presentToolCall({
    title: 'File src/app.ts',
    kind: 'edit',
    rawInput: { Path: '/work/project/src/app.ts', Target: 'removeMe()\n', Replacement: '' },
  })
  const agyDeleteArgs = JSON.parse(agyDeleteEdit.arguments)
  check('edit deletion with empty Replacement keeps new_string=""',
    agyDeleteEdit.family === 'edit' && agyDeleteArgs.old_string === 'removeMe()\n' && agyDeleteArgs.new_string === '',
    agyDeleteEdit.arguments)

  const agyMultiEdit = presentToolCall({
    title: 'File src/app.ts',
    kind: 'edit',
    rawInput: {
      Path: '/work/project/src/app.ts',
      Edits: [
        { Target: 'const x = 1', Replacement: 'const x = 2' },
        { Target: 'const y = 3', Replacement: 'const y = 4' },
      ],
    },
  })
  const agyMultiArgs = JSON.parse(agyMultiEdit.arguments)
  check('multi-edit Edits -> edit family with non-equal old_string/new_string',
    agyMultiEdit.family === 'edit'
      && agyMultiArgs.file_path === '/work/project/src/app.ts'
      && agyMultiArgs.old_string === 'const x = 1\nconst y = 3'
      && agyMultiArgs.new_string === 'const x = 2\nconst y = 4',
    agyMultiEdit.arguments)

  const oldNewCamel = presentToolCall({
    title: 'Edit src/app.ts',
    kind: 'other',
    rawInput: { filePath: 'src/app.ts', oldText: 'before', newText: 'after' },
  })
  check('camelCase oldText/newText stays edit (not write)',
    oldNewCamel.family === 'edit'
      && JSON.parse(oldNewCamel.arguments).old_string === 'before'
      && JSON.parse(oldNewCamel.arguments).new_string === 'after',
    JSON.stringify(oldNewCamel))

  const diffOnlyEdit = presentToolCall({
    title: 'Edit src/app.ts',
    kind: 'edit',
    rawInput: { file_path: 'src/app.ts' },
    content: [{ type: 'diff', path: 'src/app.ts', oldText: 'a\n', newText: 'b\n' }],
  })
  check('edit with diff block on tool_call populates old_string/new_string',
    diffOnlyEdit.family === 'edit'
      && JSON.parse(diffOnlyEdit.arguments).old_string === 'a\n'
      && JSON.parse(diffOnlyEdit.arguments).new_string === 'b\n',
    diffOnlyEdit.arguments)

  const agyRead = {
    title: 'File src/app.ts',
    kind: 'read',
    rawInput: { Path: '/work/project/src/app.ts', StartLine: 50, EndLine: 70 },
    content: [{ type: 'content', content: { type: 'text', text: 'line 50\nline 51' } }],
  }
  const agyReadPres = presentToolCall(agyRead)
  const agyReadArgs = JSON.parse(agyReadPres.arguments)
  const agyReadRes = presentToolResult({ ...agyRead, presentation: agyReadPres }, { cwd })
  check('PascalCase read extracts file_path, offset, limit',
    agyReadPres.family === 'read'
      && agyReadArgs.file_path === '/work/project/src/app.ts'
      && agyReadArgs.offset === 50
      && agyReadArgs.limit === 21,
    agyReadPres.arguments)
  check('PascalCase read result preserves StartLine offset',
    agyReadRes?.meta?.offset === 50 && agyReadRes?.meta?.lines?.[0]?.number === 50,
    JSON.stringify(agyReadRes?.meta))
}

console.log('read_image presentation & base64 stripping')
{
  const readImg = {
    title: 'Read diagram.png',
    kind: 'read',
    rawInput: { Path: '/work/project/docs/diagram.png' },
    content: [{
      type: 'content',
      content: { type: 'image', data: 'QUFBQUFB', mimeType: 'image/png' },
    }],
  }
  const pres = presentToolCall(readImg)
  check('image read classifies as read_image', pres.family === 'read_image' && pres.name === 'read_image', JSON.stringify(pres))
  check('read_image arguments contain file_path', JSON.parse(pres.arguments).file_path === '/work/project/docs/diagram.png', pres.arguments)

  const ref = { attachmentId: 'att-img-1', mediaType: 'image/png', bytes: 6, width: 100, height: 80 }
  const savedByBlock = new Map([[readImg.content[0].content, ref]])
  const stripped = stripToolContentImageData(readImg.content, savedByBlock)
  check('stripToolContentImageData removes raw base64 and keeps attachmentId',
    stripped?.[0]?.content?.data === undefined
      && stripped?.[0]?.content?.mimeType === 'image/png'
      && stripped?.[0]?.content?.attachmentId === 'att-img-1',
    JSON.stringify(stripped))

  const res = presentToolResult({ ...readImg, content: stripped, presentation: pres }, { cwd, images: [ref] })
  check('read_image result emits IMAGE_ENVELOPE text and image block',
    res?.content?.[0]?.type === 'text'
      && /^<path>\/work\/project\/docs\/diagram\.png<\/path>\n<type>image<\/type>\n<content>\n[\s\S]*\n<\/content>$/u.test(res.content[0].text)
      && res?.content?.[1]?.type === 'image'
      && res?.content?.[1]?.attachment?.attachmentId === 'att-img-1',
    JSON.stringify(res?.content))
  check('read_image meta sets path and omits raw base64',
    res?.meta?.path === '/work/project/docs/diagram.png'
      && !JSON.stringify(res?.meta).includes('QUFBQUFB'),
    JSON.stringify(res?.meta))
}

console.log(failures === 0 ? 'TOOL PRESENTATION OK' : `TOOL PRESENTATION FAILURES: ${failures}`)
process.exit(failures === 0 ? 0 : 1)
