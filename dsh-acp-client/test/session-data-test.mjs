/**
 * Session-data normalization tests for the ACP surfaces the composer renders
 * (modes, plan, available commands).
 *
 * Run: node test/session-data-test.mjs
 */

import { normalizeCommands, normalizeModes, normalizePlanEntries } from '../lib/manager.js'

let failures = 0
function check(label, condition, detail) {
  if (condition) {
    console.log(`  ok   ${label}`)
    return
  }
  failures += 1
  console.log(`  FAIL ${label}${detail === undefined ? '' : ` — ${detail}`}`)
}

console.log('modes')
{
  const modes = normalizeModes({
    currentModeId: 'plan',
    availableModes: [{ id: 'default', name: 'Default' }, { id: 'plan', name: 'Plan', description: 'Read only' }, {}],
  })
  check('current mode kept', modes?.currentModeId === 'plan')
  check('invalid modes dropped', modes?.availableModes?.length === 2)
  check('description kept', modes?.availableModes?.[1]?.description === 'Read only')
  check('empty modes null', normalizeModes({ availableModes: [] }) === null)
  check('missing modes null', normalizeModes(undefined) === null)
  check('missing current falls back', normalizeModes({ availableModes: [{ id: 'a', name: 'A' }] })?.currentModeId === 'a')
}

console.log('plan')
{
  const plan = normalizePlanEntries([
    { content: 'One', priority: 'high', status: 'completed' },
    { content: 'Two', status: 'in_progress' },
    { priority: 'high' },
    { content: 'Three', priority: 'weird', status: 'weird' },
  ])
  check('entries kept', plan?.length === 3)
  check('default priority', plan?.[1]?.priority === 'medium')
  check('default status', plan?.[2]?.status === 'pending')
  check('empty plan null', normalizePlanEntries([]) === null)
  check('absent plan null', normalizePlanEntries(undefined) === null)
}

console.log('commands')
{
  const commands = normalizeCommands([
    { name: 'compact', description: 'Compact the conversation', input: { hint: 'text' } },
    { name: 'review' },
    { description: 'no name' },
  ])
  check('named commands kept', commands.length === 2)
  check('missing description empty', commands[1].description === '')
  check('input kept', commands[0].input?.hint === 'text')
  check('absent commands empty', normalizeCommands(undefined).length === 0)
}

console.log(failures === 0 ? 'SESSION DATA OK' : `SESSION DATA FAILURES: ${failures}`)
process.exit(failures === 0 ? 0 : 1)
