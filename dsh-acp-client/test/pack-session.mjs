/**
 * Pack a repaired session JSONL into the JSONL provider's physical format:
 * a header-only first Zstandard frame followed by one events frame. A single
 * whole-file frame makes the list scanner reject the header, which hides the
 * session from the sidebar.
 *
 * Usage:
 *   ELECTRON_RUN_AS_NODE=1 "<Electron>" test/pack-session.mjs <input.jsonl> <output.zst>
 */

import fs from 'node:fs'
import { execFileSync } from 'node:child_process'

const [input, output] = process.argv.slice(2)
if (!input || !output) throw new Error('usage: pack-session.mjs <input.jsonl> <output.zst>')

const lines = fs.readFileSync(input, 'utf8').split('\n').filter(line => line.trim() !== '')
if (lines.length === 0) throw new Error('empty session log')
const header = `${lines[0]}\n`
const events = lines.length > 1 ? `${lines.slice(1).join('\n')}\n` : ''
const compress = text => execFileSync('zstd', ['-q', '-c'], { input: text, maxBuffer: 64 * 1024 * 1024 })
const headerFrame = compress(header)
const eventFrame = events === '' ? Buffer.alloc(0) : compress(events)
fs.writeFileSync(output, Buffer.concat([headerFrame, eventFrame]))
console.log(`wrote ${output}: header frame + ${eventFrame.length === 0 ? 'no' : 'one'} events frame`)
