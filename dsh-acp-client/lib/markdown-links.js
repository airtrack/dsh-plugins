/**
 * Normalize `file://` Markdown link and image destinations to bare local paths
 * that DSH's `MarkdownText` (`parseFileLink`) opens in the right sidebar.
 *
 * DSH's `parseFileLink` rejects destinations with URL schemes (including
 * `file://`), so links emitted by external ACP agents such as
 * `[notes.md](file:///path/to/notes.md#L10-L20)` fall back to inert `<a href="file://...">`
 * anchors that Electron/browsers block. Rewriting only Markdown link/image
 * destinations and reference definitions — outside fenced code blocks and
 * inline code spans — turns them into native DSH file links while preserving
 * code snippets, prose mentions, line fragments (`#L10-L20`), `:line` suffixes,
 * percent escapes, and titles.
 */

const FILE_SCHEME = /^file:\/\//i
const WINDOWS_DRIVE_PREFIX = /^\/([A-Za-z])(?::|%3[Aa])(\/|\\|%5[Cc])(.*)$/
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/

/**
 * Convert a single `file://` URI destination into a DSH-compatible local path
 * destination, preserving `#L...` fragments, `:line` suffixes, and percent
 * escapes. Returns `undefined` when the input is not a rewritable local/UNC
 * `file://` URI.
 * @param {string} raw
 * @returns {string | undefined}
 */
export function rewriteFileUri(raw) {
  if (typeof raw !== 'string' || !FILE_SCHEME.test(raw)) return undefined
  const hash = raw.indexOf('#')
  const beforeHash = hash < 0 ? raw : raw.slice(0, hash)
  const fragment = hash < 0 ? '' : raw.slice(hash)
  if (beforeHash.includes('?')) return undefined

  const rest = beforeHash.slice(7) // strip `file://`
  let pathPart
  if (rest.startsWith('/')) {
    pathPart = extractLocalPath(rest)
  } else if (/^localhost\//i.test(rest)) {
    pathPart = extractLocalPath(rest.slice('localhost'.length))
  } else {
    const slash = rest.indexOf('/')
    // Non-empty host with a path segment (`file://server/share/file`) -> UNC `//server/share/file`.
    if (slash > 0 && slash + 1 < rest.length && !/[\s/?#\\]/.test(rest.slice(0, slash))) {
      pathPart = `//${rest}`
    }
  }
  if (pathPart === undefined || pathPart.length === 0) return undefined

  let decoded
  try {
    decoded = decodeURIComponent(pathPart)
  } catch {
    return undefined
  }
  if (decoded.length === 0 || CONTROL_CHARS.test(decoded)) return undefined
  return `${pathPart}${fragment}`
}

/** Extract a POSIX or Windows drive path from the `/...` tail of a `file://` URI. */
function extractLocalPath(slashPrefixed) {
  const win = WINDOWS_DRIVE_PREFIX.exec(slashPrefixed)
  if (win !== null) {
    return `${win[1]}:${win[2]}${win[3]}`
  }
  // Leave bare root `file:///` untouched.
  return slashPrefixed.length > 1 ? slashPrefixed : undefined
}

/**
 * Check whether a line opens or closes a fenced code block (allowing optional
 * blockquote `>` markers and list-item indentation).
 */
function parseFenceLine(line, currentFence) {
  let pos = 0
  while (pos < line.length) {
    while (pos < line.length && (line[pos] === ' ' || line[pos] === '\t')) pos += 1
    if (line[pos] === '>') {
      pos += 1
      continue
    }
    break
  }
  const ch = line[pos]
  if (ch !== '`' && ch !== '~') return currentFence
  let run = 0
  while (pos + run < line.length && line[pos + run] === ch) run += 1
  if (run < 3) return currentFence
  const after = line.slice(pos + run)
  if (currentFence === null) {
    // CommonMark forbids backticks in the info string of a backtick fence.
    if (ch === '`' && after.includes('`')) return null
    return { char: ch, length: run }
  }
  if (ch === currentFence.char && run >= currentFence.length && /^[ \t]*\r?$/.test(after)) {
    return null
  }
  return currentFence
}

/** Skip spaces/tabs and at most one line break (no blank line). */
function skipOptionalSpaceAndOneNewline(text, start) {
  let pos = start
  while (pos < text.length && (text[pos] === ' ' || text[pos] === '\t')) pos += 1
  if (pos < text.length && (text[pos] === '\n' || (text[pos] === '\r' && text[pos + 1] === '\n'))) {
    pos += text[pos] === '\r' ? 2 : 1
    while (pos < text.length && (text[pos] === ' ' || text[pos] === '\t')) pos += 1
  }
  return pos
}

/** Skip a CommonMark link title (`"..."`, `'...'`, or `(...)`), returning end index or -1. */
function skipLinkTitle(text, start) {
  const open = text[start]
  const close = open === '"' ? '"' : open === '\'' ? '\'' : open === '(' ? ')' : undefined
  if (close === undefined) return -1
  let pos = start + 1
  while (pos < text.length) {
    const ch = text[pos]
    if (ch === '\\' && pos + 1 < text.length && text[pos + 1] !== '\n') {
      pos += 2
      continue
    }
    if (ch === '\n') {
      // A title cannot contain a blank line.
      let probe = pos + 1
      while (probe < text.length && (text[probe] === ' ' || text[probe] === '\t')) probe += 1
      if (probe < text.length && (text[probe] === '\n' || text[probe] === '\r')) return -1
    }
    if (open === '(' && ch === '(') return -1
    if (ch === close) return pos + 1
    pos += 1
  }
  return -1
}

/**
 * Parse a Markdown link destination at `destStart` (`<...>` or bare) and verify
 * the tail up to its closing `)`. Returns `{ start, end, closeParen, raw }`
 * where `[start, end)` is the URI substring (inside `<...>` if bracketed).
 */
function parseInlineLinkDestination(text, afterOpenParen) {
  const pos = skipOptionalSpaceAndOneNewline(text, afterOpenParen)
  if (pos >= text.length) return undefined

  let start
  let end
  let afterDest
  if (text[pos] === '<') {
    start = pos + 1
    let p = start
    while (p < text.length) {
      const ch = text[p]
      if (ch === '\\' && p + 1 < text.length && text[p + 1] !== '\n') {
        p += 2
        continue
      }
      if (ch === '\n' || ch === '\r' || ch === '<') return undefined
      if (ch === '>') break
      p += 1
    }
    if (p >= text.length || text[p] !== '>') return undefined
    end = p
    afterDest = p + 1
  } else {
    start = pos
    let p = start
    let parenDepth = 0
    while (p < text.length) {
      const ch = text[p]
      const code = text.charCodeAt(p)
      if (ch === '\\' && p + 1 < text.length && text[p + 1] !== '\n') {
        p += 2
        continue
      }
      if (code <= 0x20 || code === 0x7f) break
      if (ch === '(') {
        parenDepth += 1
        p += 1
        continue
      }
      if (ch === ')') {
        if (parenDepth === 0) break
        parenDepth -= 1
        p += 1
        continue
      }
      p += 1
    }
    if (parenDepth !== 0 || p === start) return undefined
    end = p
    afterDest = p
  }

  let tail = skipOptionalSpaceAndOneNewline(text, afterDest)
  if (tail > afterDest && tail < text.length && (text[tail] === '"' || text[tail] === '\'' || text[tail] === '(')) {
    const afterTitle = skipLinkTitle(text, tail)
    if (afterTitle < 0) return undefined
    tail = skipOptionalSpaceAndOneNewline(text, afterTitle)
  }
  if (tail >= text.length || text[tail] !== ')') return undefined
  return { start, end, closeParen: tail, raw: text.slice(start, end) }
}

/**
 * Parse a CommonMark reference link definition at `lineStart`, e.g.
 * `[id]: file:///path/to/file#L10 "title"` or `[id]: <file:///path/with spaces>`.
 */
function parseReferenceDefinition(text, lineStart, lineEnd) {
  let pos = lineStart
  while (pos < lineEnd) {
    while (pos < lineEnd && (text[pos] === ' ' || text[pos] === '\t')) pos += 1
    if (text[pos] === '>') {
      pos += 1
      continue
    }
    break
  }
  if (pos >= lineEnd || text[pos] !== '[') return undefined
  let p = pos + 1
  let hasLabelChar = false
  while (p < lineEnd) {
    const ch = text[p]
    if (ch === '\\' && p + 1 < lineEnd) {
      hasLabelChar = true
      p += 2
      continue
    }
    if (ch === '[') return undefined
    if (ch === ']') break
    if (ch !== ' ' && ch !== '\t') hasLabelChar = true
    p += 1
  }
  if (!hasLabelChar || p >= lineEnd || text[p] !== ']' || text[p + 1] !== ':') return undefined
  const destPos = skipOptionalSpaceAndOneNewline(text, p + 2)
  if (destPos >= text.length) return undefined

  let start
  let end
  let afterDest
  if (text[destPos] === '<') {
    start = destPos + 1
    let q = start
    while (q < text.length) {
      const ch = text[q]
      if (ch === '\\' && q + 1 < text.length && text[q + 1] !== '\n') {
        q += 2
        continue
      }
      if (ch === '\n' || ch === '\r' || ch === '<') return undefined
      if (ch === '>') break
      q += 1
    }
    if (q >= text.length || text[q] !== '>') return undefined
    end = q
    afterDest = q + 1
  } else {
    start = destPos
    let q = start
    while (q < text.length) {
      const ch = text[q]
      const code = text.charCodeAt(q)
      if (ch === '\\' && q + 1 < text.length && text[q + 1] !== '\n') {
        q += 2
        continue
      }
      if (code <= 0x20 || code === 0x7f) break
      q += 1
    }
    if (q === start) return undefined
    end = q
    afterDest = q
  }

  // After destination on the same line: only optional spaces/tabs, or whitespace + title + spaces/tabs before EOL.
  let tail = afterDest
  while (tail < text.length && (text[tail] === ' ' || text[tail] === '\t')) tail += 1
  if (tail < text.length && text[tail] !== '\n' && text[tail] !== '\r') {
    if (tail === afterDest) return undefined
    const afterTitle = skipLinkTitle(text, tail)
    if (afterTitle < 0) return undefined
    tail = afterTitle
    while (tail < text.length && (text[tail] === ' ' || text[tail] === '\t')) tail += 1
    if (tail < text.length && text[tail] !== '\n' && text[tail] !== '\r') return undefined
  }
  return { start, end, tail, raw: text.slice(start, end) }
}

/**
 * Find the matching closing backtick run for an inline code span starting at
 * `start` with length `tickLen`, without crossing a blank line.
 */
function findInlineCodeClose(text, start, tickLen) {
  let pos = start + tickLen
  while (pos < text.length) {
    const ch = text[pos]
    if (ch === '\n') {
      let probe = pos + 1
      while (probe < text.length && (text[probe] === ' ' || text[probe] === '\t')) probe += 1
      if (probe < text.length && (text[probe] === '\n' || text[probe] === '\r')) return -1
      pos += 1
      continue
    }
    if (ch === '`') {
      let run = 0
      while (pos + run < text.length && text[pos + run] === '`') run += 1
      if (run === tickLen) return pos + run
      pos += run
      continue
    }
    pos += 1
  }
  return -1
}

/**
 * Collect non-overlapping `{ start, end, replacement }` edits that rewrite
 * `file://` Markdown link/image destinations and reference definitions to bare
 * local paths, ignoring fenced code blocks and inline code spans.
 * @param {string} text
 * @returns {{ text: string, edits: { start: number, end: number, replacement: string }[] }}
 */
export function normalizeMarkdownFileLinksWithEdits(text) {
  if (typeof text !== 'string' || !/file:\/\//i.test(text)) {
    return { text: String(text ?? ''), edits: [] }
  }
  const edits = []
  let fence = null
  let i = 0

  while (i < text.length) {
    const atLineStart = i === 0 || text[i - 1] === '\n'
    if (atLineStart) {
      const nl = text.indexOf('\n', i)
      const lineEnd = nl < 0 ? text.length : nl
      const line = text.slice(i, lineEnd)
      const nextFence = parseFenceLine(line, fence)
      if (fence !== null || nextFence !== null) {
        fence = nextFence
        i = nl < 0 ? text.length : nl + 1
        continue
      }
      const ref = parseReferenceDefinition(text, i, lineEnd)
      if (ref !== undefined) {
        const rewritten = rewriteFileUri(ref.raw)
        if (rewritten !== undefined && rewritten !== ref.raw) {
          edits.push({ start: ref.start, end: ref.end, replacement: rewritten })
          i = ref.tail
          continue
        }
      }
    }

    const ch = text[i]
    if (ch === '\\' && i + 1 < text.length && text[i + 1] !== '\n') {
      i += 2
      continue
    }
    if (ch === '`') {
      let tickLen = 0
      while (i + tickLen < text.length && text[i + tickLen] === '`') tickLen += 1
      const closeEnd = findInlineCodeClose(text, i, tickLen)
      i = closeEnd >= 0 ? closeEnd : i + tickLen
      continue
    }
    if (ch === ']' && text[i + 1] === '(') {
      const dest = parseInlineLinkDestination(text, i + 2)
      if (dest !== undefined) {
        const rewritten = rewriteFileUri(dest.raw)
        if (rewritten !== undefined && rewritten !== dest.raw) {
          edits.push({ start: dest.start, end: dest.end, replacement: rewritten })
          i = dest.closeParen + 1
          continue
        }
      }
    }
    i += 1
  }

  if (edits.length === 0) return { text, edits }
  let out = ''
  let cursor = 0
  for (const edit of edits) {
    out += text.slice(cursor, edit.start) + edit.replacement
    cursor = edit.end
  }
  out += text.slice(cursor)
  return { text: out, edits }
}

/**
 * Rewrite `file://` Markdown links/images in `text` to DSH-compatible bare paths.
 * @param {string} text
 * @returns {string}
 */
export function normalizeMarkdownFileLinks(text) {
  return normalizeMarkdownFileLinksWithEdits(text).text
}

/**
 * Apply sorted non-overlapping character edits onto a list of `{ time, text }`
 * stream chunks so the resulting stream record keeps chunk timestamps while
 * joining to the exact normalized text.
 * @param {{ time: number, text: string }[]} chunks
 * @param {{ start: number, end: number, replacement: string }[]} edits
 * @returns {{ time: number, text: string }[]}
 */
export function applyEditsToChunks(chunks, edits) {
  if (!Array.isArray(chunks) || chunks.length === 0 || !Array.isArray(edits) || edits.length === 0) {
    return chunks
  }
  const out = []
  let offset = 0
  let editIdx = 0
  for (const chunk of chunks) {
    const chunkStart = offset
    const chunkEnd = chunkStart + chunk.text.length
    offset = chunkEnd

    while (editIdx < edits.length && edits[editIdx].end <= chunkStart) editIdx += 1
    if (editIdx >= edits.length || edits[editIdx].start >= chunkEnd) {
      if (chunk.text !== '') out.push(chunk)
      continue
    }

    let rebuilt = ''
    let pos = chunkStart
    let idx = editIdx
    while (idx < edits.length && edits[idx].start < chunkEnd) {
      const edit = edits[idx]
      if (edit.start > pos) {
        rebuilt += chunk.text.slice(pos - chunkStart, edit.start - chunkStart)
      }
      if (edit.start >= chunkStart && edit.start < chunkEnd) {
        rebuilt += edit.replacement
      }
      pos = Math.min(chunkEnd, edit.end)
      if (edit.end <= chunkEnd) idx += 1
      else break
    }
    if (pos < chunkEnd) {
      rebuilt += chunk.text.slice(pos - chunkStart)
    }
    editIdx = idx
    if (rebuilt !== '') out.push({ time: chunk.time, text: rebuilt })
  }
  if (out.length === 0) return [{ time: chunks[0].time, text: '' }]
  return out
}
