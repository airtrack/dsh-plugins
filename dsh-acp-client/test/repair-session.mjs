/**
 * Repair a V4 session log written before the ACP driver advertised tool calls
 * and settled unfinished ones:
 *   1. append the missing `tool-call` block to the owning step's assistant
 *      message (the format's tool lifecycle advertisement);
 *   2. insert a failed `tool/result` before `step/end` when the agent never
 *      returned a result (the format rejects unresolved calls);
 *   3. renumber seq densely and validate with the harness's own V4 validator.
 *
 * Only logs whose cross-references precede the inserted events are accepted;
 * otherwise this refuses rather than corrupting a reference.
 *
 * The output is a plain JSONL; pack it for the JSONL provider with
 * `test/pack-session.mjs` (a header-only first frame plus an events frame).
 *
 * Usage (local diagnostic; reads the harness's own V4 validator):
 *   ELECTRON_RUN_AS_NODE=1 "<Electron>" test/repair-session.mjs <input.jsonl> <output.jsonl>
 */

import fs from 'node:fs'
import { randomUUID } from 'node:crypto'

const fmt = await import('file:///Applications/DeepSeek%20Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-session-format-v3-to-v4/lib/index.js')
const ses = await import('file:///Applications/DeepSeek%20Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-session/lib/index.js')
const KNOWN = ses.KNOWN_SESSION_EVENT_TYPES

const [input, output] = process.argv.slice(2)
if (!input || !output) throw new Error('usage: repair-session.mjs <input.jsonl> <output.jsonl>')

const lines = fs.readFileSync(input, 'utf8').split('\n').filter(line => line.trim() !== '')
const header = JSON.parse(lines[0])
const { type: _headerType, ...artifactHeader } = header
const sourceEvents = lines.slice(1).map(line => JSON.parse(line))
const artifact = { header: artifactHeader, events: sourceEvents, inheritedEventCount: 0 }

try {
  fmt.restoreReleasedV4Artifact(artifact, KNOWN)
  console.log('input is already valid; nothing to repair')
  process.exit(0)
} catch (error) {
  console.log('input rejected:', error.message)
}

const repaired = []
let step = null
let inserted = 0
let advertised = 0
for (const event of sourceEvents) {
  if (event.type === 'step/start') {
    step = { assistant: undefined, firstCall: undefined, calls: [], settled: new Set() }
    repaired.push(event)
    continue
  }
  if (step === null) {
    repaired.push(event)
    continue
  }
  if (event.type === 'assistant/message') {
    if (step.assistant === undefined) step.assistant = event
    repaired.push(event)
    continue
  }
  if (event.type === 'tool/call') {
    if (step.firstCall === undefined) step.firstCall = event
    step.calls.push(event)
    repaired.push(event)
    continue
  }
  if (event.type === 'tool/result') {
    step.settled.add(event.data?.message?.toolCallId)
    repaired.push(event)
    continue
  }
  if (event.type === 'step/end') {
    if (step.calls.length > 0) {
      if (step.assistant === undefined || step.assistant.seq >= step.firstCall.seq) {
        throw new Error(`step starting at seq ${step.firstCall.seq} has tool calls but no earlier assistant/message; manual repair required`)
      }
      const content = step.assistant.data.message.content
      const existing = new Set(content.filter(block => block?.type === 'tool-call').map(block => block.id))
      for (const call of step.calls) {
        if (existing.has(call.data.callId)) continue
        content.push({
          type: 'tool-call',
          id: call.data.callId,
          name: call.data.name,
          arguments: call.data.arguments,
        })
        existing.add(call.data.callId)
        advertised += 1
      }
    }
    for (const call of step.calls) {
      if (step.settled.has(call.data.callId)) continue
      repaired.push({
        type: 'tool/result',
        seq: 0,
        time: Math.max(call.time, step.assistant?.time ?? call.time),
        data: {
          turn: call.data.turn,
          step: call.data.step,
          message: {
            id: `msg-${randomUUID()}`,
            role: 'tool',
            content: [{ type: 'text', text: 'the ACP agent reported this call as failed without a result' }],
            source: { kind: 'tool', callId: call.data.callId },
            toolCallId: call.data.callId,
            isError: true,
          },
          error: { name: 'AcpToolError', code: 'ACP_TOOL_FAILED' },
        },
        surfaceOp: 'append',
      })
      inserted += 1
    }
    repaired.push(event)
    step = null
    continue
  }
  repaired.push(event)
}

// Renumber densely. Refuse if any durable cross-reference points at a shifted
// seq (the logs this repairs carry no such references before step/end).
const firstShift = repaired.findIndex((event, index) => event.seq !== index)
if (firstShift >= 0) {
  for (const event of repaired) {
    const refs = []
    if (Array.isArray(event.sourceEventSeqs)) refs.push(...event.sourceEventSeqs)
    if (typeof event.data?.headerSeq === 'number') refs.push(event.data.headerSeq)
    if (Array.isArray(event.data?.messageSeqs)) refs.push(...event.data.messageSeqs)
    if (refs.some(ref => ref >= firstShift)) {
      throw new Error(`event at seq ${event.seq} references a shifted seq; manual repair required`)
    }
  }
}
repaired.forEach((event, index) => { event.seq = index })

try {
  fmt.restoreReleasedV4Artifact({ header: artifactHeader, events: repaired, inheritedEventCount: 0 }, KNOWN)
  console.log(`repaired: advertised ${advertised} call(s), inserted ${inserted} result(s); validation passed`)
} catch (error) {
  throw new Error(`repair did not validate: ${error.message}`)
}

fs.writeFileSync(output, `${JSON.stringify(header)}\n${repaired.map(event => JSON.stringify(event)).join('\n')}\n`)
console.log('wrote', output)
