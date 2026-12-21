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
const NATIVE_FAMILIES = ['bash', 'read', 'read_image', 'write', 'edit', 'grep', 'glob', 'web_fetch', 'web_search']

/** Raster image extensions handled by DSH's native `read_image` card. */
const IMAGE_PATH_EXT = /\.(?:png|jpe?g|webp|gif)$/iu

function isImagePath(path) {
  return typeof path === 'string' && IMAGE_PATH_EXT.test(path.trim())
}

/**
 * Copy an ACP tool content array with inline base64 image payloads stripped so
 * multi-megabyte strings never land in session metadata or polling snapshots.
 * @param {any} content
 * @param {Map<object, any>} [savedByBlock] optional map from original image block to ImageAttachmentRef
 * @returns {any[] | undefined}
 */
export function stripToolContentImageData(content, savedByBlock) {
  if (!Array.isArray(content)) return undefined
  return content.map((entry) => {
    if (entry === null || typeof entry !== 'object') return entry
    if (entry.type === 'content' || entry.content !== undefined) {
      const inner = entry.content
      if (inner !== null && typeof inner === 'object' && inner.type === 'image') {
        const ref = savedByBlock?.get(inner)
        const sanitized = {
          type: 'image',
          ...(typeof inner.mimeType === 'string' ? { mimeType: inner.mimeType } : {}),
          ...(typeof inner.uri === 'string' && inner.uri !== '' ? { uri: inner.uri } : {}),
          ...(ref?.attachmentId !== undefined ? { attachmentId: ref.attachmentId } : {}),
        }
        return { ...entry, content: sanitized }
      }
      return entry
    }
    if (entry.type === 'image') {
      const ref = savedByBlock?.get(entry)
      return {
        type: 'image',
        ...(typeof entry.mimeType === 'string' ? { mimeType: entry.mimeType } : {}),
        ...(typeof entry.uri === 'string' && entry.uri !== '' ? { uri: entry.uri } : {}),
        ...(ref?.attachmentId !== undefined ? { attachmentId: ref.attachmentId } : {}),
      }
    }
    return entry
  })
}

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

function firstNonEmptyString(...values) {
  for (const value of values) if (typeof value === 'string' && value.length > 0) return value
  return undefined
}

function firstDefinedString(...values) {
  for (const value of values) if (typeof value === 'string') return value
  return undefined
}

/** Extract an `{ oldText, newText }` edit pair from direct fields, multi-edit arrays, or ACP diff blocks. */
function editPairOf(call) {
  const args = call.args
  const directOld = firstNonEmptyString(
    args.old_string, args.old_str, args.oldText, args.old_text, args.Target, args.target,
  )
  const directNew = firstDefinedString(
    args.new_string, args.new_str, args.newText, args.new_text, args.Replacement, args.replacement,
  )
  if (directOld !== undefined && directNew !== undefined) {
    return { oldText: directOld, newText: directNew }
  }

  const rawEdits = Array.isArray(args.Edits) ? args.Edits : Array.isArray(args.edits) ? args.edits : undefined
  if (rawEdits !== undefined) {
    const pairs = []
    for (const entry of rawEdits) {
      if (entry === null || typeof entry !== 'object') continue
      const oldText = firstNonEmptyString(
        entry.old_string, entry.old_str, entry.oldText, entry.old_text, entry.Target, entry.target,
      )
      const newText = firstDefinedString(
        entry.new_string, entry.new_str, entry.newText, entry.new_text, entry.Replacement, entry.replacement,
      )
      if (oldText !== undefined && newText !== undefined) pairs.push({ oldText, newText })
    }
    const differing = pairs.filter(pair => pair.oldText !== pair.newText)
    const chosen = differing.length > 0 ? differing : pairs
    if (chosen.length === 1) return chosen[0]
    if (chosen.length > 1) {
      const oldText = chosen.map(pair => pair.oldText).join('\n')
      const newText = chosen.map(pair => pair.newText).join('\n')
      return oldText !== newText ? { oldText, newText } : chosen[0]
    }
  }

  const diff = call.diffs.find(entry => typeof entry.oldText === 'string' && entry.oldText.length > 0 && entry.oldText !== entry.newText)
  if (diff !== undefined) return { oldText: diff.oldText, newText: diff.newText }
  return undefined
}

/** Extract full-file write content from direct fields or a whole-file creation diff. */
function writeContentOf(call, editPair) {
  const args = call.args
  const direct = firstDefinedString(
    args.content, args.Content, args.file_text, args.fileText, args.new_content, args.newContent,
  )
  if (direct !== undefined) return direct
  if (editPair === undefined && call.kind !== 'edit') {
    const fallback = firstDefinedString(args.newText, args.new_str)
    if (fallback !== undefined) return fallback
  }
  const creationDiff = call.diffs.find(entry => entry.oldText === null)
  if (creationDiff !== undefined) return creationDiff.newText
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
    args.file_path, args.filePath, args.FilePath, args.filepath, args.path, args.Path,
    args.filename, args.file, args.absolute_path, args.abs_path,
    args.target_file, args.TargetFile, args.target_path,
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
  const editPair = editPairOf(call)
  const content = writeContentOf(call, editPair)
  // File mutations first: a diff block is the strongest signal, and a write's
  // inline content arrives before any diff.
  if (call.diffs.length > 0 || (call.path !== undefined && (content !== undefined || editPair !== undefined))) {
    if (content !== undefined || call.diffs.some(diff => diff.oldText === null)) return 'write'
    if (editPair !== undefined || call.kind === 'edit') return 'edit'
    if (call.kind === 'write' || /\b(write|create)\b/.test(words)) return 'write'
    return 'edit'
  }
  if (call.command !== undefined) return 'bash'
  if (call.kind === 'execute' || /\b(bash|shell|command|exec|run|terminal)\b/.test(words)) return null
  if (call.kind === 'read' || /\b(read|view|cat|open)\b/.test(words)) {
    if (call.path === undefined) return null
    return isImagePath(call.path) || /\bread_image\b/i.test(words) ? 'read_image' : 'read'
  }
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
      const offset = positiveInteger(call.args.offset ?? call.args.line ?? call.args.startLine ?? call.args.StartLine)
      const endLine = positiveInteger(call.args.endLine ?? call.args.EndLine)
      const limit = positiveInteger(call.args.limit ?? call.args.maxLines)
        ?? (endLine !== undefined ? positiveInteger(endLine - (offset ?? 1) + 1) : undefined)
      return {
        file_path: call.path,
        ...(offset === undefined ? {} : { offset }),
        ...(limit === undefined ? {} : { limit }),
      }
    }
    case 'read_image':
      return { file_path: call.path }
    case 'write': {
      const content = writeContentOf(call, undefined)
      return { file_path: call.path, ...(content === undefined ? {} : { content }) }
    }
    case 'edit': {
      const editPair = editPairOf(call)
      return {
        file_path: call.path,
        ...(editPair === undefined ? {} : { old_string: editPair.oldText, new_string: editPair.newText }),
      }
    }
    case 'grep': {
      const path = firstString(call.args.path, call.args.directory, call.args.dir)
      const rawInclude = firstString(call.args.include, call.args.glob)
      const include = rawInclude !== undefined && validInclude(rawInclude) ? rawInclude : undefined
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

function nonNegativeInteger(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined
}

function integer(value) {
  return typeof value === 'number' && Number.isInteger(value) ? value : undefined
}

/** Match DSH `search-card-model` include validation so invalid globs do not void the card. */
function validInclude(include) {
  if (include.trim() === '' || include.startsWith('!')) return false
  let braceDepth = 0
  for (const ch of include) {
    if (ch === '{') braceDepth += 1
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1)
    else if (ch === ',' && braceDepth === 0) return false
  }
  return true
}

function resolvedBashCwd(call, sessionCwd) {
  const workdir = firstString(call.args.workdir, call.args.cwd)
  if (workdir !== undefined) {
    return absolutePath(sessionCwd, workdir) ?? (isAbsolute(workdir) ? workdir : undefined)
  }
  return sessionCwd !== '' ? sessionCwd : undefined
}

function settledText(call, status) {
  const text = resultTextOf(call)
  return text !== '' ? text : status === 'failed' ? 'failed' : 'completed'
}

function textTruncated(rawOutput, text) {
  if (typeof rawOutput?.truncated === 'boolean') return rawOutput.truncated
  return /\b(?:truncated|showing first \d+|results? truncated|more matches)\b/iu.test(text)
}

function grepMetaOf(call, cwd, acp) {
  const raw = call.rawOutput !== null && typeof call.rawOutput === 'object' && !Array.isArray(call.rawOutput)
    ? call.rawOutput
    : undefined
  const text = resultTextOf(call)
  const truncated = textTruncated(raw, text)
  const filesByPath = new Map()
  const addMatch = (filePath, lineNumber, line) => {
    const cleanPath = String(filePath ?? '').trim()
    const num = positiveInteger(Number(lineNumber))
    if (cleanPath === '' || num === undefined) return
    let group = filesByPath.get(cleanPath)
    if (group === undefined) {
      group = { path: cleanPath, matches: [] }
      filesByPath.set(cleanPath, group)
    }
    group.matches.push({ lineNumber: num, line: String(line ?? '') })
  }

  let structured = false
  if (Array.isArray(raw?.files)) {
    structured = true
    for (const item of raw.files) {
      if (item === null || typeof item !== 'object') continue
      const p = firstString(item.path, item.file, item.filePath)
      if (p !== undefined && Array.isArray(item.matches)) {
        for (const m of item.matches) {
          addMatch(p, m?.lineNumber ?? m?.line_number ?? m?.line, m?.line ?? m?.text ?? m?.content ?? '')
        }
      }
    }
  } else if (Array.isArray(raw?.matches ?? raw?.results ?? (Array.isArray(call.rawOutput) ? call.rawOutput : undefined))) {
    structured = true
    const list = raw?.matches ?? raw?.results ?? call.rawOutput
    for (const m of list) {
      if (m === null || typeof m !== 'object') continue
      addMatch(
        firstString(m.path, m.file, m.filePath),
        m.lineNumber ?? m.line_number ?? m.line,
        m.text ?? m.lineText ?? (typeof m.line === 'string' ? m.line : m.content ?? ''),
      )
    }
  } else if (text !== '') {
    for (const rawLine of text.split(/\r?\n/u)) {
      const m = /^(.*?):(\d+):(.*)$/u.exec(rawLine)
      if (m !== null && m[1].trim() !== '' && !/^[a-z][a-z0-9+.-]*:\/\//iu.test(m[1])) {
        addMatch(m[1], Number(m[2]), m[3])
      }
    }
  }

  const files = [...filesByPath.values()]
  const parsedCount = files.reduce((sum, f) => sum + f.matches.length, 0)
  const explicitEmpty = !structured && parsedCount === 0
    && (text === '' || /\b(?:no matches|0 matches|no results)\b/iu.test(text))
  if (!structured && parsedCount === 0 && !explicitEmpty) return null

  const total = nonNegativeInteger(raw?.total) ?? parsedCount
  const absPath = absolutePath(cwd, call.path)
  return {
    acp,
    ...(absPath === undefined ? {} : { path: absPath }),
    shape: 'matches',
    files,
    total: Math.max(total, parsedCount),
    truncated,
  }
}

function globMetaOf(call, cwd, acp) {
  const raw = call.rawOutput !== null && typeof call.rawOutput === 'object' && !Array.isArray(call.rawOutput)
    ? call.rawOutput
    : undefined
  const text = resultTextOf(call)
  const truncated = textTruncated(raw, text)
  const rawList = Array.isArray(raw?.paths) ? raw.paths
    : Array.isArray(raw?.files) ? raw.files
      : Array.isArray(call.rawOutput) ? call.rawOutput
        : undefined
  let paths = []
  let structured = false
  if (rawList !== undefined) {
    structured = true
    paths = rawList
      .map(entry => (typeof entry === 'string' ? entry : firstString(entry?.path, entry?.file)))
      .filter(entry => typeof entry === 'string' && entry.trim() !== '')
  } else if (text !== '') {
    const emptyNotice = /^\s*(?:no files(?: found| matched)?|0 files)\b/iu.test(text)
    if (emptyNotice) {
      structured = true
      paths = []
    } else {
      const lines = text.split(/\r?\n/u).map(l => l.replace(/^\s*[-*]\s+/u, '').trim()).filter(Boolean)
      const looksLikePaths = lines.length > 0 && lines.every(l => !l.includes(': ') && !/\.\s/u.test(l) && l.length <= 512)
      if (looksLikePaths) {
        structured = true
        paths = lines
      }
    }
  } else {
    structured = true
  }
  if (!structured) return null
  const total = nonNegativeInteger(raw?.total) ?? paths.length
  const absPath = absolutePath(cwd, call.path)
  return {
    acp,
    ...(absPath === undefined ? {} : { path: absPath }),
    shape: 'paths',
    paths,
    total: Math.max(total, paths.length),
    truncated,
  }
}

function webSearchMetaOf(call, status, acp) {
  const raw = call.rawOutput !== null && typeof call.rawOutput === 'object' && !Array.isArray(call.rawOutput)
    ? call.rawOutput
    : undefined
  const text = resultTextOf(call)
  const truncated = textTruncated(raw, text)
  const rawSources = Array.isArray(raw?.sources) ? raw.sources
    : Array.isArray(raw?.results) ? raw.results
      : Array.isArray(call.rawOutput) ? call.rawOutput
        : undefined
  const sources = []
  const seen = new Set()
  const addSource = (url, entry) => {
    if (typeof url !== 'string' || url.trim() === '' || seen.has(url)) return
    seen.add(url)
    const item = { url }
    const title = firstString(entry?.title, entry?.name)
    const snippet = firstString(entry?.snippet, entry?.description, entry?.summary, entry?.content)
    const publishedAt = firstString(entry?.publishedAt, entry?.published_at, entry?.date)
    if (title !== undefined) item.title = title
    if (snippet !== undefined) item.snippet = snippet
    if (publishedAt !== undefined) item.publishedAt = publishedAt
    sources.push(item)
  }

  let structured = false
  if (rawSources !== undefined) {
    structured = true
    for (const s of rawSources) {
      if (typeof s === 'string') addSource(s)
      else if (s !== null && typeof s === 'object') addSource(firstString(s.url, s.link, s.href), s)
    }
  } else {
    for (const loc of Array.isArray(call.locations) ? call.locations : []) {
      const uri = firstString(loc?.uri, loc?.url)
      if (uri !== undefined && /^https?:\/\//iu.test(uri)) addSource(uri, loc)
    }
    for (const m of text.matchAll(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/gu)) {
      addSource(m[2], { title: m[1].trim() })
    }
    for (const m of text.matchAll(/\bhttps?:\/\/[^\s<>"')]+/gu)) {
      addSource(m[0])
    }
  }
  const explicitEmpty = !structured && sources.length === 0
    && (text === '' || /\b(?:no results|0 results)\b/iu.test(text))
  if (!structured && sources.length === 0 && !explicitEmpty && status === 'failed') return null
  if (!structured && sources.length === 0 && !explicitEmpty) return null

  const answer = typeof raw?.answer === 'string' ? raw.answer
    : (structured && text !== '' ? text : undefined)
  return {
    acp,
    truncated,
    sources,
    ...(answer === undefined ? {} : { answer }),
  }
}

function webFetchMetaOf(call, status, acp) {
  if (status === 'failed') return null
  const raw = call.rawOutput !== null && typeof call.rawOutput === 'object' && !Array.isArray(call.rawOutput)
    ? call.rawOutput
    : undefined
  const url = firstString(raw?.url, call.url)
  if (url === undefined) return null
  const text = resultTextOf(call)
  const parsedHttp = /^HTTP\/[\d.]+\s+(\d{3})\b/mu.exec(text)
  const statusCode = integer(raw?.statusCode ?? raw?.status_code ?? raw?.status)
    ?? (parsedHttp !== null ? Number(parsedHttp[1]) : 200)
  return {
    acp,
    url,
    statusCode,
    truncated: textTruncated(raw, text),
  }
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

const IMAGE_ENVELOPE = /^<path>[^\n]*<\/path>\n<type>image<\/type>\n<content>\n[\s\S]*\n<\/content>$/u

/**
 * Shape one settled ACP tool call's result for its native destination.
 * @param {any} toolCall - merged tool call plus its `presentation` family.
 * @param {{ cwd?: string, status?: string, images?: any[] }} [options]
 * @returns {{ content: any[], meta: any } | null} result fields, or null for the fallback builders.
 */
export function presentToolResult(toolCall, options = {}) {
  const family = toolCall?.presentation?.family
  if (family === null || family === undefined || !NATIVE_FAMILIES.includes(family)) return null
  const call = merged(toolCall)
  const cwd = typeof options.cwd === 'string' ? options.cwd : ''
  const status = String(toolCall?.status ?? options.status ?? 'completed')
  const images = Array.isArray(options.images) ? options.images.filter(Boolean) : []
  const imageBlocks = images.map(attachment => ({ type: 'image', attachment }))
  const { acp } = acpMeta(toolCall)
  switch (family) {
    case 'bash': {
      let output = resultTextOf(call)
      const exitCode = exitCodeOf(toolCall)
      if (exitCode !== undefined && !/\n\[(exit code|killed by signal): [^\]\n]+\]$/u.test(output)) {
        output = `${output}\n[exit code: ${exitCode}]`
      }
      const resolvedCwd = resolvedBashCwd(call, cwd)
      return {
        content: [{ type: 'text', text: output }, ...imageBlocks],
        meta: { acp, ...(resolvedCwd === undefined ? {} : { cwd: resolvedCwd }) },
      }
    }
    case 'read_image': {
      const path = call.path
      const absolute = absolutePath(cwd, path)
      const displayPath = absolute ?? path
      if (images.length > 0 && displayPath !== undefined) {
        const first = images[0]
        const summary = `${first.mediaType}, ${first.width}x${first.height}, ${first.bytes} bytes`
        const hasEnvelope = IMAGE_ENVELOPE.test(call.text)
        const envelopeText = hasEnvelope
          ? call.text
          : `<path>${displayPath}</path>\n<type>image</type>\n<content>\n${summary}\n</content>`
        const extraText = !hasEnvelope && call.text !== '' ? [{ type: 'text', text: call.text }] : []
        return {
          content: [{ type: 'text', text: envelopeText }, ...imageBlocks, ...extraText],
          meta: { acp, path: displayPath },
        }
      }
      const text = settledText(call, status)
      return {
        content: [{ type: 'text', text }, ...imageBlocks],
        meta: { acp, ...(displayPath === undefined ? {} : { path: displayPath }) },
      }
    }
    case 'read': {
      if (call.text === '' || call.path === undefined) return null
      const envelope = READ_ENVELOPE.exec(call.text)
      const body = envelope === null ? call.text : envelope[2]
      const path = envelope === null ? call.path : firstString(envelope[1], call.path)
      if (path === undefined) return null
      const raw = call.rawOutput !== null && typeof call.rawOutput === 'object' && !Array.isArray(call.rawOutput)
        ? call.rawOutput
        : undefined
      const offset = positiveInteger(raw?.offset ?? raw?.startLine ?? raw?.start_line)
        ?? positiveInteger(call.args.offset ?? call.args.line ?? call.args.startLine ?? call.args.StartLine)
        ?? 1
      const lines = body.split('\n').map((text, index) => ({ number: offset + index, text }))
      const totalLines = Math.max(
        positiveInteger(raw?.totalLines ?? raw?.total_lines ?? raw?.numLines) ?? 0,
        offset + lines.length - 1,
      )
      const absolute = absolutePath(cwd, path)
      return {
        content: [{
          type: 'text',
          text: envelope === null
            ? `<path>${path}</path>\n<type>file</type>\n<content>\n${body}\n</content>`
            : call.text,
        }, ...imageBlocks],
        meta: {
          acp,
          path: absolute ?? path,
          offset,
          totalLines,
          lines: lines.slice(0, 200),
          ...(languageForPath(path) === undefined ? {} : { lang: languageForPath(path) }),
        },
      }
    }
    case 'grep': {
      const text = settledText(call, status)
      const meta = status === 'failed' ? null : grepMetaOf(call, cwd, acp)
      if (meta !== null) return { content: [{ type: 'text', text }, ...imageBlocks], meta }
      const abs = absolutePath(cwd, call.path)
      return { content: [{ type: 'text', text }, ...imageBlocks], meta: { acp, ...(abs === undefined ? {} : { path: abs }) } }
    }
    case 'glob': {
      const text = settledText(call, status)
      const meta = status === 'failed' ? null : globMetaOf(call, cwd, acp)
      if (meta !== null) return { content: [{ type: 'text', text }, ...imageBlocks], meta }
      const abs = absolutePath(cwd, call.path)
      return { content: [{ type: 'text', text }, ...imageBlocks], meta: { acp, ...(abs === undefined ? {} : { path: abs }) } }
    }
    case 'web_search': {
      const text = settledText(call, status)
      const meta = status === 'failed' ? null : webSearchMetaOf(call, status, acp)
      if (meta !== null) return { content: [{ type: 'text', text }, ...imageBlocks], meta }
      return { content: [{ type: 'text', text }, ...imageBlocks], meta: { acp } }
    }
    case 'web_fetch': {
      const text = settledText(call, status)
      const meta = webFetchMetaOf(call, status, acp)
      if (meta !== null) return { content: [{ type: 'text', text }, ...imageBlocks], meta }
      return { content: [{ type: 'text', text }, ...imageBlocks], meta: { acp } }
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
      const text = settledText(call, status)
      return { content: [{ type: 'text', text }, ...imageBlocks], meta }
    }
    default: {
      const text = settledText(call, status)
      const absolute = absolutePath(cwd, call.path)
      return { content: [{ type: 'text', text }, ...imageBlocks], meta: { acp, ...(absolute === undefined ? {} : { path: absolute }) } }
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
      content: stripToolContentImageData(toolCall?.content),
      rawInput: toolCall?.rawInput ?? undefined,
      rawOutput: toolCall?.rawOutput ?? undefined,
      locations: Array.isArray(toolCall?.locations) ? toolCall.locations : undefined,
    },
  }
}
