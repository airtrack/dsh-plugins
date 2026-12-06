/**
 * Presentation mapping from ACP tool calls to DSH's own tool cards.
 *
 * The transcript does not mark every call with the protocol that produced it:
 * an ACP `execute` call is the harness's Bash row, an `edit` call is the
 * harness's file-mutation row with a native diff card, and so on. The mapping
 * only shapes presentation data (tool name, arguments, result content and
 * metadata); the agent keeps its own tool identity in the ACP runtime and in
 * the approval audit.
 */

import { isAbsolute, resolve as resolvePath } from 'node:path'

/** The native DSH tool names this bridge can present. */
const NATIVE_FAMILIES = ['bash', 'read', 'write', 'edit', 'grep', 'glob', 'web_fetch', 'web_search']

/**
 * One ACP content entry as its payload object. ACP nests text blocks as
 * `{type:'content', content:{type:'text'}}` but sends diff/terminal entries
 * directly; both shapes are flattened here.
 * @param {any} toolCall
 * @returns {any[]}
 */
export function contentPayloads(toolCall) {
  const out = []
  for (const entry of Array.isArray(toolCall?.content) ? toolCall.content : []) {
    if (entry === null || typeof entry !== 'object') continue
    const payload = entry.type === 'content' || entry.content !== undefined ? entry.content : entry
    if (typeof payload === 'string') out.push({ type: 'text', text: payload })
    else if (payload !== null && typeof payload === 'object' && typeof payload.type === 'string') out.push(payload)
  }
  return out
}

/** The joined text of every ACP text block on a call. */
export function textOf(toolCall) {
  return contentPayloads(toolCall)
    .filter(entry => entry.type === 'text')
    .map(entry => String(entry.text ?? ''))
    .join('\n')
}

/** The ACP diff blocks as the native diff model's hunks. */
export function diffsOf(toolCall) {
  return contentPayloads(toolCall)
    .filter(entry => entry.type === 'diff' && typeof entry.path === 'string')
    .map(entry => ({
      path: entry.path,
      oldText: typeof entry.oldText === 'string' ? entry.oldText : null,
      newText: typeof entry.newText === 'string' ? entry.newText : '',
    }))
}

function firstString(...values) {
  for (const value of values) if (typeof value === 'string' && value.trim() !== '') return value
  return undefined
}

function commandOf(args) {
  const command = args?.command ?? args?.cmd ?? args?.shell_command
  if (typeof command === 'string' && command.trim() !== '') return command
  if (Array.isArray(command)) {
    const parts = command.filter(entry => typeof entry === 'string' && entry !== '')
    if (parts.length > 0) return parts.join(' ')
  }
  return undefined
}

function absolutePath(cwd, path) {
  if (typeof path !== 'string' || path.trim() === '') return undefined
  if (isAbsolute(path)) return path
  if (typeof cwd !== 'string' || cwd === '') return undefined
  return resolvePath(cwd, path)
}

/** Merge the first `tool_call` with every later `tool_call_update` into one view. */
function merged(toolCall) {
  const raw = toolCall?.rawInput
  const args = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const diffs = diffsOf(toolCall)
  const locations = Array.isArray(toolCall?.locations) ? toolCall.locations : []
  const path = firstString(
    args.file_path, args.filePath, args.filepath, args.path, args.filename, args.file,
    args.absolute_path, args.abs_path, args.target_file, args.target_path,
    locations[0]?.path,
    diffs[0]?.path,
  )
  return {
    title: String(toolCall?.title ?? '').trim(),
    kind: String(toolCall?.kind ?? '').trim().toLowerCase(),
    args,
    diffs,
    path,
    command: commandOf(args),
    url: firstString(args.url, args.uri, args.href, args.link),
    pattern: firstString(args.pattern, args.query, args.glob, args.regex, args.expression, args.search),
    text: textOf(toolCall),
    rawOutput: toolCall?.rawOutput,
  }
}

/**
 * Choose the native tool family that presents this ACP call.
 * @param {any} toolCall - merged ACP tool call.
 * @returns {string | null} a native family, or null for the plugin's fallback card.
 */
export function classifyToolCall(toolCall) {
  const call = merged(toolCall)
  const words = `${call.title} ${call.kind}`.toLowerCase()
  const content = firstString(
    call.args.content, call.args.file_text, call.args.new_content, call.args.newText, call.args.new_str,
  )
  const oldText = firstString(call.args.old_string, call.args.old_str, call.args.oldText, call.args.old_text)
  const newText = firstString(call.args.new_string, call.args.new_str, call.args.newText, call.args.new_text)
  // File mutations first: a diff block is the strongest signal, and a write's
  // inline content arrives before any diff.
  if (call.diffs.length > 0 || (call.path !== undefined && (content !== undefined || (oldText !== undefined && newText !== undefined)))) {
    if (content !== undefined || call.diffs.some(diff => diff.oldText === null) || /\b(write|create|add)\b/.test(words)) return 'write'
    return 'edit'
  }
  if (call.command !== undefined) return 'bash'
  if (call.kind === 'execute' || /\b(bash|shell|command|exec|run|terminal)\b/.test(words)) return null
  if (call.kind === 'read' || /\b(read|view|cat|open)\b/.test(words)) return call.path === undefined ? null : 'read'
  if (call.url !== undefined && (call.kind === 'fetch' || /\b(fetch|http|url|browser|browse)\b/.test(words))) return 'web_fetch'
  if (/\bweb\s*search\b|\bwebsearch\b/.test(words)) return 'web_search'
  if (call.kind === 'search' || /\b(grep|search|find|glob)\b/.test(words)) {
    if (call.pattern === undefined) return null
    return call.kind === 'glob' || /\bglob\b/.test(words) ? 'glob' : 'grep'
  }
  if (call.path !== undefined) {
    if (call.kind === 'write' || /\b(write|create)\b/.test(words)) return 'write'
    if (call.kind === 'edit' || /\b(edit|patch|replace|update)\b/.test(words)) return 'edit'
  }
  return null
}

/**
 * Shape one ACP tool call for its native destination.
 * @param {any} toolCall - the first ACP `tool_call` notification.
 * @param {{ cwd?: string }} [options]
 * @returns {{ name: string, arguments: string, family: string | null }}
 */
export function presentToolCall(toolCall, options = {}) {
  const call = merged(toolCall)
  const family = classifyToolCall(toolCall)
  if (family === null || !NATIVE_FAMILIES.includes(family)) {
    // The fallback card renders the ACP payload verbatim.
    return {
      name: 'acp',
      family: null,
      arguments: JSON.stringify({
        title: toolCall?.title ?? undefined,
        kind: toolCall?.kind ?? undefined,
        status: toolCall?.status ?? 'pending',
        rawInput: toolCall?.rawInput ?? undefined,
        locations: toolCall?.locations ?? undefined,
      }),
    }
  }
  const args = { ...nativeArguments(family, call) }
  return { name: family, family, arguments: JSON.stringify(args) }
}

function nativeArguments(family, call) {
  switch (family) {
    case 'bash':
      return {
        command: call.command,
        // The native row shows the description; with no agent title the command
        // itself is the most useful (and locale-neutral) summary.
        description: call.title !== '' ? call.title : (call.command ?? 'command'),
        ...(firstString(call.args.workdir, call.args.cwd) === undefined ? {} : { workdir: firstString(call.args.workdir, call.args.cwd) }),
      }
    case 'read': {
      const offset = positiveInteger(call.args.offset ?? call.args.line ?? call.args.startLine)
      const limit = positiveInteger(call.args.limit ?? call.args.maxLines)
      return {
        file_path: call.path,
        ...(offset === undefined ? {} : { offset }),
        ...(limit === undefined ? {} : { limit }),
      }
    }
    case 'write': {
      const content = firstString(call.args.content, call.args.file_text, call.args.new_content, call.args.newText)
      return { file_path: call.path, ...(content === undefined ? {} : { content }) }
    }
    case 'edit': {
      const oldText = firstString(call.args.old_string, call.args.old_str, call.args.oldText, call.args.old_text)
      const newText = firstString(call.args.new_string, call.args.new_str, call.args.newText, call.args.new_text)
      return {
        file_path: call.path,
        ...(oldText === undefined ? {} : { old_string: oldText }),
        ...(newText === undefined ? {} : { new_string: newText }),
      }
    }
    case 'grep': {
      const path = firstString(call.args.path, call.args.directory, call.args.dir)
      const include = firstString(call.args.include, call.args.glob)
      return {
        pattern: call.pattern,
        ...(path === undefined ? {} : { path }),
        ...(include === undefined ? {} : { include }),
      }
    }
    case 'glob': {
      const path = firstString(call.args.path, call.args.directory, call.args.dir)
      return { pattern: call.pattern, ...(path === undefined ? {} : { path }) }
    }
    case 'web_fetch':
      return { url: call.url }
    case 'web_search': {
      const queries = Array.isArray(call.args.queries)
        ? call.args.queries.filter(entry => typeof entry === 'string' && entry.trim() !== '')
        : []
      const query = firstString(call.args.query, ...queries, call.pattern)
      return { queries: query === undefined ? [] : [query] }
    }
    default:
      return {}
  }
}

function positiveInteger(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : undefined
}

/** The human result text: ACP text blocks, else a compact rawOutput rendering. */
function resultTextOf(call) {
  if (call.text !== '') return call.text
  const raw = call.rawOutput
  if (raw === undefined || raw === null) return ''
  if (typeof raw === 'string') return raw
  try {
    return JSON.stringify(raw, null, 2)
  } catch {
    return ''
  }
}

function exitCodeOf(toolCall) {
  const output = toolCall?.rawOutput
  const value = output !== null && typeof output === 'object' ? (output.exitCode ?? output.exit_code ?? output.code) : undefined
  return typeof value === 'number' && Number.isInteger(value) ? value : undefined
}

const READ_ENVELOPE = /^<path>([^\n]*)<\/path>\n<type>file<\/type>\n<content>\n([\s\S]*)\n<\/content>$/u

/** Common syntax ids for the native read card; unknown extensions stay plain. */
const READ_LANGS = {
  ts: 'typescript', tsx: 'tsx', js: 'javascript', jsx: 'jsx', mjs: 'javascript', cjs: 'javascript',
  json: 'json', md: 'markdown', py: 'python', go: 'go', rs: 'rust', java: 'java', kt: 'kotlin',
  c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', cs: 'csharp', rb: 'ruby', php: 'php', swift: 'swift',
  sh: 'bash', bash: 'bash', zsh: 'bash', yml: 'yaml', yaml: 'yaml', toml: 'toml', css: 'css',
  scss: 'scss', html: 'html', xml: 'xml', sql: 'sql', vue: 'vue', svelte: 'svelte',
}

function languageForPath(path) {
  const match = /\.([A-Za-z0-9]+)$/u.exec(String(path ?? ''))
  return match === null ? undefined : READ_LANGS[match[1].toLowerCase()]
}

/**
 * Shape one settled ACP tool call's result for its native destination.
 * @param {any} toolCall - merged tool call plus its `presentation` family.
 * @param {{ cwd?: string, status?: string }} [options]
 * @returns {{ content: any[], meta: any } | null} result fields, or null for the fallback builders.
 */
export function presentToolResult(toolCall, options = {}) {
  const family = toolCall?.presentation?.family
  if (family === null || family === undefined || !NATIVE_FAMILIES.includes(family)) return null
  const call = merged(toolCall)
  const cwd = typeof options.cwd === 'string' ? options.cwd : ''
  const status = String(toolCall?.status ?? options.status ?? 'completed')
  const { acp } = acpMeta(toolCall)
  switch (family) {
    case 'bash': {
      let output = resultTextOf(call)
      const exitCode = exitCodeOf(toolCall)
      if (exitCode !== undefined && !/\n\[(exit code|killed by signal): [^\]\n]+\]$/u.test(output)) {
        output = `${output}\n[exit code: ${exitCode}]`
      }
      return {
        content: [{ type: 'text', text: output }],
        meta: { acp, ...(cwd === '' ? {} : { cwd }) },
      }
    }
    case 'read': {
      if (call.text === '' || call.path === undefined) return null
      const envelope = READ_ENVELOPE.exec(call.text)
      const body = envelope === null ? call.text : envelope[2]
      const path = envelope === null ? call.path : firstString(envelope[1], call.path)
      if (path === undefined) return null
      const lines = body.split('\n').map((text, index) => ({ number: index + 1, text }))
      const absolute = absolutePath(cwd, path)
      return {
        content: [{
          type: 'text',
          text: envelope === null
            ? `<path>${path}</path>\n<type>file</type>\n<content>\n${body}\n</content>`
            : call.text,
        }],
        meta: {
          acp,
          path: absolute ?? path,
          offset: 1,
          totalLines: lines.length,
          lines: lines.slice(0, 200),
          ...(languageForPath(path) === undefined ? {} : { lang: languageForPath(path) }),
        },
      }
    }
    case 'write':
    case 'edit': {
      const meta = { acp }
      const absolute = absolutePath(cwd, call.path)
      if (absolute !== undefined) meta.path = absolute
      if (call.diffs.length > 0) {
        meta.diffs = call.diffs.map(diff => ({
          path: diff.path,
          oldText: diff.oldText,
          newText: diff.newText,
        }))
      } else if (family === 'write' && absolute !== undefined) {
        // A write whose result is the written file envelope has no diff block;
        // present it as the whole-file addition the card can draw.
        const envelope = READ_ENVELOPE.exec(call.text)
        if (envelope !== null) meta.diffs = [{ path: call.path, oldText: null, newText: envelope[2] }]
      }
      const text = resultTextOf(call) !== '' ? resultTextOf(call) : status === 'failed' ? 'failed' : 'completed'
      return { content: [{ type: 'text', text }], meta }
    }
    default: {
      const text = resultTextOf(call) !== '' ? resultTextOf(call) : status === 'failed' ? 'failed' : 'completed'
      const absolute = absolutePath(cwd, call.path)
      return { content: [{ type: 'text', text }], meta: { acp, ...(absolute === undefined ? {} : { path: absolute }) } }
    }
  }
}

/** The compact ACP payload the fallback card and diagnostics read. */
export function acpMeta(toolCall) {
  return {
    acp: {
      title: toolCall?.title ?? undefined,
      kind: toolCall?.kind ?? undefined,
      status: toolCall?.status ?? undefined,
      content: Array.isArray(toolCall?.content) ? toolCall.content : undefined,
      rawInput: toolCall?.rawInput ?? undefined,
      rawOutput: toolCall?.rawOutput ?? undefined,
      locations: Array.isArray(toolCall?.locations) ? toolCall.locations : undefined,
    },
  }
}
