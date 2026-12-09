#!/usr/bin/env node
/**
 * Builds the two artifacts a DSH bundle serves:
 *
 *   index.js   Host half: mplayer's Express app mounted on the DSH webServer.
 *   client.js  Client half: the mplayer React app wrapped in the DSH
 *              module-loader factory and rendered in the `main` slot.
 *
 * The Client bundle keeps React external so it runs on the page's single React
 * runtime. mplayer's stylesheet is scoped to `.mplayer-root` so its generic
 * class names (.card, .icon-btn, .modal-backdrop) cannot leak into the DSH
 * shell, and width media queries become container queries so the panel reacts
 * to its own width instead of the host viewport.
 */

import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const pluginRoot = path.resolve(scriptDir, '..')
const mplayerRoot = path.join(pluginRoot, 'vendor', 'mplayer')

/** Resolves esbuild from the mplayer checkout, then the plugin, then Grid. */
function loadEsbuild() {
  const bases = [
    path.join(os.homedir(), 'workspace', 'mplayer', 'package.json'),
    path.join(pluginRoot, 'package.json'),
    path.join(os.homedir(), 'workspace', 'grid', 'package.json'),
    import.meta.url,
  ]
  for (const base of bases) {
    try {
      return createRequire(base)('esbuild')
    } catch {
      // Try the next location.
    }
  }
  throw new Error(
    'esbuild is not installed; run `npm install` in ~/workspace/mplayer or keep the mplayer checkout',
  )
}

const { build } = loadEsbuild()

const nodePaths = [
  path.join(mplayerRoot, 'node_modules'),
  path.join(os.homedir(), 'workspace', 'mplayer', 'node_modules'),
  path.join(pluginRoot, 'node_modules'),
].filter((dir) => existsSync(dir))

/* ------------------------------------------------------------------ */
/* CSS scoping                                                         */
/* ------------------------------------------------------------------ */

const ROOT = '.mplayer-root'
const CONTAINER_NAME = 'mplayer'
const KEYFRAME_PREFIX = 'mplayer-'

/** Splits a selector list on top-level commas only. */
function splitSelectors(selectorList) {
  const parts = []
  let depth = 0
  let current = ''
  for (const char of selectorList) {
    if (char === '(' || char === '[') depth += 1
    else if (char === ')' || char === ']') depth -= 1
    if (char === ',' && depth === 0) {
      parts.push(current)
      current = ''
      continue
    }
    current += char
  }
  parts.push(current)
  return parts.map((part) => part.trim()).filter(Boolean)
}

const PSEUDO_FULLSCREEN_STATE = '.pseudo-fullscreen-active'

/** Maps one selector into the plugin's `.mplayer-root` scope. */
function scopeSelector(selector) {
  const value = selector.trim()
  if (value.startsWith(ROOT)) return value
  // The vendored player marks <html> during CSS pseudo-fullscreen. Inside DSH
  // that state may restyle the panel only, never the host shell, so the
  // selectors are re-anchored on the panel root instead of copied globally.
  if (value.startsWith(PSEUDO_FULLSCREEN_STATE)) {
    let rest = value.slice(PSEUDO_FULLSCREEN_STATE.length).trim()
    if (rest === 'body' || rest === '#root') rest = ''
    else rest = rest.replace(/^(?:body|#root)\s+/, '')
    return rest === ''
      ? `html${PSEUDO_FULLSCREEN_STATE} ${ROOT}`
      : `html${PSEUDO_FULLSCREEN_STATE} ${ROOT} ${rest}`
  }
  if (/^\[data-theme=/.test(value)) return `${ROOT}${value}`
  if (/^:root\b/.test(value)) return value.replace(/^:root/, ROOT)
  if (/^html\b/.test(value)) return value.replace(/^html/, ROOT)
  if (/^body\b/.test(value)) return value.replace(/^body/, ROOT)
  if (/^#root\b/.test(value)) return value.replace(/^#root/, ROOT)
  if (value === '*') return `${ROOT}, ${ROOT} *`
  if (/^::?(selection|-webkit-scrollbar)/.test(value)) return `${ROOT} ${value}`
  return `${ROOT} ${value}`
}

/** Finds the next structural character, skipping strings and comments. */
function findChar(css, from, targets) {
  for (let index = from; index < css.length; index += 1) {
    const char = css[index]
    if (char === '\\') {
      index += 1
      continue
    }
    if (char === '/' && css[index + 1] === '*') {
      const end = css.indexOf('*/', index + 2)
      index = end === -1 ? css.length : end + 1
      continue
    }
    if (char === '"' || char === "'") {
      const quote = char
      index += 1
      while (index < css.length) {
        if (css[index] === '\\') index += 1
        else if (css[index] === quote) break
        index += 1
      }
      continue
    }
    if (targets.includes(char)) return index
  }
  return -1
}

/** Finds the matching closing brace for the opening brace at `open`. */
function findClosingBrace(css, open) {
  let depth = 0
  for (let index = open; index < css.length; index += 1) {
    const char = css[index]
    if (char === '\\') {
      index += 1
      continue
    }
    if (char === '/' && css[index + 1] === '*') {
      const end = css.indexOf('*/', index + 2)
      index = end === -1 ? css.length : end + 1
      continue
    }
    if (char === '"' || char === "'") {
      const quote = char
      index += 1
      while (index < css.length) {
        if (css[index] === '\\') index += 1
        else if (css[index] === quote) break
        index += 1
      }
      continue
    }
    if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) return index
    }
  }
  throw new Error('Unbalanced CSS braces')
}

/** Prefixes every keyframe name so the plugin cannot redefine a host animation. */
function prefixKeyframes(css) {
  const names = [...css.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)/g)].map((match) => match[1])
  let output = css
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    output = output.replace(
      new RegExp(`@((?:-webkit-)?keyframes)\\s+${escaped}\\b`, 'g'),
      `@$1 ${KEYFRAME_PREFIX}${name}`,
    )
    output = output.replace(
      new RegExp(`((?<![\\w-])(?:-webkit-)?animation(?:-name)?\\s*:[^;{}]*?)\\b${escaped}\\b`, 'g'),
      `$1${KEYFRAME_PREFIX}${name}`,
    )
  }
  return output
}

/** Width media queries describe the panel, so they become container queries. */
function containerQueryPrelude(prelude) {
  return /^@media\s*\(/.test(prelude) &&
    /(?:max|min)-(?:width|inline-size)/.test(prelude) &&
    !/prefers-|orientation|print|hover|pointer/.test(prelude)
    ? prelude.replace(/^@media/, `@container ${CONTAINER_NAME}`)
    : prelude
}

const RAW_AT_RULES = /^@(?:keyframes|-webkit-keyframes|font-face|page|property)\b/
const NESTED_AT_RULES = /^@(?:media|supports|layer|container|starting-style)\b/

/** Recursively scopes every style rule and leaves at-rule payloads intact. */
function scopeCssBlock(css) {
  let output = ''
  let cursor = 0
  while (cursor < css.length) {
    const open = findChar(css, cursor, ['{', '}'])
    if (open === -1) {
      output += css.slice(cursor)
      break
    }
    if (css[open] === '}') {
      output += css.slice(cursor, open + 1)
      cursor = open + 1
      continue
    }
    const close = findClosingBrace(css, open)
    const prelude = css.slice(cursor, open)
    const body = css.slice(open + 1, close)
    // Comments between rules are formatting only; dropping them keeps the
    // selector prelude parseable without tracking comment offsets.
    const trimmed = prelude.replace(/\/\*[\s\S]*?\*\//g, ' ').trim()

    if (RAW_AT_RULES.test(trimmed)) {
      output += `${prelude}{${body}}`
    } else if (NESTED_AT_RULES.test(trimmed)) {
      const opening = containerQueryPrelude(trimmed)
      output += `${opening}{${scopeCssBlock(body)}}`
    } else if (trimmed.startsWith('@')) {
      output += `${prelude}{${body}}`
    } else if (trimmed === '') {
      output += prelude + body
    } else {
      const selectors = splitSelectors(trimmed).map(scopeSelector).join(',\n')
      output += `\n${selectors} {${body}}`
    }
    cursor = close + 1
  }
  return output
}

/* ------------------------------------------------------------------ */
/* Client bundle                                                       */
/* ------------------------------------------------------------------ */

async function buildClient() {
  const vendoredCss = prefixKeyframes(
    await readFile(path.join(mplayerRoot, 'src', 'index.css'), 'utf8'),
  )
  const pluginCss = await readFile(path.join(pluginRoot, 'web', 'plugin.css'), 'utf8')
  const scopedCss = `${scopeCssBlock(vendoredCss)}\n\n${pluginCss}`

  if (process.env.MPLAYER_DEBUG_CSS) {
    await writeFile(path.join(pluginRoot, '.scoped.css'), scopedCss)
  }

  const result = await build({
    entryPoints: [path.join(pluginRoot, 'web', 'entry.tsx')],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'DshMplayer',
    platform: 'browser',
    target: 'es2022',
    external: ['react'],
    alias: {
      'react/jsx-runtime': path.join(pluginRoot, 'web', 'react-jsx-runtime.ts'),
    },
    jsx: 'transform',
    inject: [path.join(pluginRoot, 'web', 'jsx-react.ts')],
    define: {
      __MPLAYER_CSS__: JSON.stringify(scopedCss),
    },
    minify: true,
    absWorkingDir: pluginRoot,
    logLevel: 'warning',
  })

  const bundle = result.outputFiles[0].text
  const wrapped = `/* Generated by scripts/build.mjs. Do not edit by hand. */
window.__ModuleLoader__.load({
  id: '@local/dsh-mplayer',
  factory(require) {
${bundle
  .split('\n')
  .map((line) => (line === '' ? '' : `    ${line}`))
  .join('\n')}
    return DshMplayer
  },
})
`
  await writeFile(path.join(pluginRoot, 'client.js'), wrapped)
  return wrapped.length
}

/* ------------------------------------------------------------------ */
/* Host bundle                                                         */
/* ------------------------------------------------------------------ */

async function buildHost() {
  await build({
    entryPoints: [path.join(pluginRoot, 'host', 'index.ts')],
    outfile: path.join(pluginRoot, 'index.js'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    nodePaths,
    absWorkingDir: pluginRoot,
    // Express and its CJS dependencies reach for Node builtins through
    // `require`. This ESM bundle has no `require` binding of its own, so give
    // esbuild's dynamic-require shim a real one resolved from this module.
    banner: {
      js: `/* Generated by scripts/build.mjs. Do not edit by hand. */
import { createRequire as __dshCreateRequire } from 'node:module'
const require = __dshCreateRequire(import.meta.url)`,
    },
    logLevel: 'warning',
  })
}

await buildClient()
await buildHost()
console.log('dsh-mplayer: built client.js and index.js')
