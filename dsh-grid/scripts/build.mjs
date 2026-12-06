#!/usr/bin/env node
/**
 * Builds the two artifacts a DSH bundle serves:
 *
 *   index.js   Host half: the Grid BFF (Hono app) mounted on the DSH webServer.
 *   client.js  Client half: the Grid React app wrapped in the DSH module-loader
 *              factory and rendered in the `main` slot.
 *
 * The Client bundle keeps React external so it runs on the page's single React
 * runtime; react-router and react-query are bundled. The vendored stylesheet is
 * prefixed with `.grid-root` so Grid's generic class names (.card, .btn, .rail)
 * cannot leak into the DSH shell.
 */

import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const pluginRoot = path.resolve(scriptDir, '..')
const gridRoot = path.join(pluginRoot, 'vendor', 'grid')

const dependencyRoots = [
  path.join(os.homedir(), 'workspace', 'grid', 'node_modules'),
  path.join(pluginRoot, 'node_modules'),
].filter((dir) => existsSync(dir))

/** Resolves esbuild from the plugin, then from the Grid checkout it vendors. */
function loadEsbuild() {
  const bases = [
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
  throw new Error('esbuild is not installed; run `npm install` in dsh-grid or keep the Grid checkout')
}

const { build } = loadEsbuild()

const nodePaths = dependencyRoots.flatMap((dir) => [dir, path.join(dir, '.pnpm', 'node_modules')])

/* ------------------------------------------------------------------ */
/* CSS scoping                                                         */
/* ------------------------------------------------------------------ */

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

/** Maps one selector into the plugin's `.grid-root` scope. */
function scopeSelector(selector) {
  let value = selector.trim()
  if (value.startsWith('.grid-root')) {
    // Theme rules already anchored at the root still mention html/body in the
    // vendored stylesheet; fold those onto the root element.
    value = value.replace(/^\.grid-root(\[[^\]]*\])?\s+body(::before|::after)?/, (match, attr = '', pseudo = '') =>
      `.grid-root${attr}${pseudo}`,
    )
    value = value.replace(/^\.grid-root(\[[^\]]*\])?\s+html\b/, (_match, attr = '') => `.grid-root${attr}`)
    return value
  }
  if (/^html\[data-theme=/.test(value)) {
    value = value.replace(/^html/, '.grid-root')
    value = value.replace(/\.grid-root(\[[^\]]*\])?\s+body(::before|::after)?/, (match, attr = '', pseudo = '') =>
      `.grid-root${attr}${pseudo}`,
    )
    value = value.replace(/\.grid-root(\[[^\]]*\])?\s+html\b/, (_match, attr = '') => `.grid-root${attr}`)
    return value
  }
  if (/^:root\b/.test(value)) return value.replace(/^:root/, '.grid-root')
  if (/^html\b/.test(value)) return value.replace(/^html/, '.grid-root')
  if (/^body\b/.test(value)) return value.replace(/^body/, '.grid-root')
  if (value === '*') return '.grid-root, .grid-root *'
  if (/^::?(selection|-webkit-scrollbar)/.test(value)) return `.grid-root ${value}`
  return `.grid-root ${value}`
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
      `@$1 grid-${name}`,
    )
    output = output.replace(
      new RegExp(`((?<![\\w-])(?:-webkit-)?animation(?:-name)?\\s*:[^;{}]*?)\\b${escaped}\\b`, 'g'),
      `$1grid-${name}`,
    )
  }
  return output
}

/** Panel-width media rules use container queries so the DSH shell can shrink the panel. */
function containerQueryPrelude(prelude) {
  return /^@media\s*\(/.test(prelude) && /(?:max|min)-width/.test(prelude) && !/prefers-|orientation|print|hover|pointer/.test(prelude)
    ? prelude.replace(/^@media/, '@container')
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

/** Teaches the scoped sheet that its own box is the responsive container. */
function containerQueryRoot(css) {
  return css.replace(
    /^\.grid-root \{/m,
    '.grid-root {\n  container-type: inline-size;\n  container-name: grid;',
  )
}

/* ------------------------------------------------------------------ */
/* Sprite extraction                                                   */
/* ------------------------------------------------------------------ */

/** Pulls the symbol sprite out of index.html and namespaces its ids. */
function extractSprite(html) {
  const match = html.match(/<svg[^>]*class="sprite"[^>]*>([\s\S]*?)<\/svg>/)
  if (!match) throw new Error('index.html has no .sprite svg')
  return match[1]
    .replace(/\sid="i-/g, ' id="grid-i-')
    .replace(/\shref="#i-/g, ' href="#grid-i-')
    .trim()
}

/* ------------------------------------------------------------------ */
/* Client bundle                                                       */
/* ------------------------------------------------------------------ */

async function buildClient() {
  const vendoredCss = prefixKeyframes(await readFile(path.join(gridRoot, 'src', 'styles.css'), 'utf8'))
  const pluginCss = await readFile(path.join(pluginRoot, 'web', 'plugin.css'), 'utf8')
  const scopedCss = `${containerQueryRoot(scopeCssBlock(vendoredCss))}\n\n${pluginCss}`
  const spriteExtra = await readFile(path.join(pluginRoot, 'web', 'sprite-extra.svg'), 'utf8')
  const sprite = `${extractSprite(await readFile(path.join(gridRoot, 'index.html'), 'utf8'))}\n${spriteExtra.trim()}`

  if (process.env.GRID_DEBUG_CSS) {
    await writeFile(path.join(pluginRoot, '.scoped.css'), scopedCss)
  }

  const result = await build({
    entryPoints: [path.join(pluginRoot, 'web', 'entry.tsx')],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'DshGrid',
    platform: 'browser',
    target: 'es2022',
    external: ['react'],
    // Grid imports the DOM-flavoured router package; the core package carries
    // the same components for a memory router without pulling in react-dom.
    alias: {
      'react-router-dom': 'react-router',
      'react/jsx-runtime': path.join(pluginRoot, 'web', 'react-jsx-runtime.ts'),
    },
    jsx: 'transform',
    inject: [path.join(pluginRoot, 'web', 'jsx-react.ts')],
    define: {
      __GRID_CSS__: JSON.stringify(scopedCss),
      __GRID_SPRITE__: JSON.stringify(sprite),
    },
    minify: true,
    nodePaths: [...nodePaths, path.join(dependencyRoots[0] ?? '', '..', 'node_modules')],
    absWorkingDir: pluginRoot,
    logLevel: 'warning',
  })

  const bundle = result.outputFiles[0].text
  const wrapped = `/* Generated by scripts/build.mjs. Do not edit by hand. */
window.__ModuleLoader__.load({
  id: '@local/dsh-grid',
  factory(require) {
${bundle
  .split('\n')
  .map((line) => (line === '' ? '' : `    ${line}`))
  .join('\n')}
    return DshGrid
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
    banner: { js: '/* Generated by scripts/build.mjs. Do not edit by hand. */' },
    logLevel: 'warning',
  })
}

await buildClient()
await buildHost()
console.log('dsh-grid: built client.js and index.js')
