import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { computeGraphLayout, UNCOMMITTED_COLOR_INDEX } from '../lib/graph-layout.js'

/**
 * Verify the fundamental row-boundary continuity invariant:
 * every column that exits row `i` (via passThrough or bottomEdges) must enter
 * row `i + 1` (via passThrough or topEdges) at the exact same column index.
 */
function assertContinuity(rows) {
  for (let i = 0; i < rows.length - 1; i += 1) {
    const cur = rows[i]
    const next = rows[i + 1]
    const exitCols = new Set([
      ...cur.passThrough.map(r => r.col),
      ...cur.bottomEdges.map(e => e.toCol),
    ])
    const enterCols = new Set([
      ...next.passThrough.map(r => r.col),
      ...next.topEdges.map(e => e.fromCol),
    ])
    assert.deepEqual(
      [...exitCols].sort((a, b) => a - b),
      [...enterCols].sort((a, b) => a - b),
      `Continuity break between row ${i} (${cur.hash}) and row ${i + 1} (${next.hash})`,
    )
  }
}

describe('computeGraphLayout', () => {
  it('lays out linear history in a single straight column', () => {
    const commits = [
      { hash: 'c3', parents: ['c2'] },
      { hash: 'c2', parents: ['c1'] },
      { hash: 'c1', parents: [] },
    ]
    const { rows, maxCols } = computeGraphLayout(commits, { headHash: 'c3' })
    assert.equal(maxCols, 1)
    assert.equal(rows.length, 3)
    assert.equal(rows[0].isHead, true)
    assert.equal(rows[0].col, 0)
    assert.equal(rows[1].col, 0)
    assert.equal(rows[2].col, 0)
    assert.equal(rows[0].colorIndex, rows[1].colorIndex)
    assert.equal(rows[1].colorIndex, rows[2].colorIndex)
    assert.equal(rows[2].bottomEdges.length, 0)
    assertContinuity(rows)
  })

  it('lays out a classic branch-and-merge diamond with seamless continuity', () => {
    // m1 merges feat2 into c2; feat2 -> feat1 -> c1; c2 -> c1
    const commits = [
      { hash: 'm1', parents: ['c2', 'feat2'] },
      { hash: 'feat2', parents: ['feat1'] },
      { hash: 'c2', parents: ['c1'] },
      { hash: 'feat1', parents: ['c1'] },
      { hash: 'c1', parents: [] },
    ]
    const { rows, maxCols } = computeGraphLayout(commits, { headHash: 'm1' })
    assert.equal(maxCols, 2)
    assert.equal(rows[0].isMerge, true)
    assert.equal(rows[0].col, 0)
    assert.equal(rows[0].bottomEdges.length, 2)
    // Main rail stays at col 0; feature branch takes col 1
    assert.equal(rows[1].col, 1)
    assert.equal(rows[2].col, 0)
    assert.equal(rows[3].col, 1)
    // feat1 curves back into col 0 (already waiting for c1)
    assert.equal(rows[3].bottomEdges[0].toCol, 0)
    assert.equal(rows[4].col, 0)
    assertContinuity(rows)
  })

  it('handles octopus merges (3+ parents) and parallel branches', () => {
    const commits = [
      { hash: 'oct', parents: ['p1', 'p2', 'p3'] },
      { hash: 'p3', parents: ['root'] },
      { hash: 'p2', parents: ['root'] },
      { hash: 'p1', parents: ['root'] },
      { hash: 'root', parents: [] },
    ]
    const { rows, maxCols } = computeGraphLayout(commits, { headHash: 'oct' })
    assert.equal(maxCols, 3)
    assert.equal(rows[0].isMerge, true)
    assert.equal(rows[0].bottomEdges.length, 3)
    assert.equal(rows[4].col, 0)
    assertContinuity(rows)
  })

  it('connects Uncommitted Changes to HEAD with dashed line without letting newer branches hijack it', () => {
    // Another branch `other` has a commit newer than HEAD, also parented by HEAD!
    const commits = [
      { hash: '__UNCOMMITTED__', parents: ['head'], isUncommitted: true },
      { hash: 'other', parents: ['head'] },
      { hash: 'head', parents: ['base'] },
      { hash: 'base', parents: [] },
    ]
    const { rows } = computeGraphLayout(commits, { headHash: 'head' })
    assert.equal(rows[0].isUncommitted, true)
    assert.equal(rows[0].colorIndex, UNCOMMITTED_COLOR_INDEX)
    assert.equal(rows[0].bottomEdges[0].dashed, true)

    // `other` must stay on col 1 rather than merging into the dashed uncommitted rail
    assert.equal(rows[1].col, 1)
    assert.equal(rows[1].passThrough.length, 1)
    assert.equal(rows[1].passThrough[0].dashed, true)

    // `head` sits on col 0 with incoming edges from both col 0 (dashed) and col 1 (solid)
    assert.equal(rows[2].isHead, true)
    assert.equal(rows[2].col, 0)
    assert.equal(rows[2].topEdges.length, 2)
    assert.notEqual(rows[2].colorIndex, UNCOMMITTED_COLOR_INDEX)
    assert.equal(rows[2].bottomEdges[0].dashed, false)
    assertContinuity(rows)
  })

  it('renders stash nodes cleanly above their base commit', () => {
    const commits = [
      { hash: 'stash0', parents: ['c2'], isStash: true },
      { hash: 'c2', parents: ['c1'] },
      { hash: 'c1', parents: [] },
    ]
    const { rows } = computeGraphLayout(commits, { headHash: 'c2' })
    assert.equal(rows[0].isStash, true)
    assert.equal(rows[0].isHead, false)
    assert.equal(rows[1].isHead, true)
    assertContinuity(rows)
  })

  it('handles orphan branches and multiple root commits', () => {
    const commits = [
      { hash: 'b2', parents: ['b1'] },
      { hash: 'b1', parents: [] },
      { hash: 'a2', parents: ['a1'] },
      { hash: 'a1', parents: [] },
    ]
    const { rows, maxCols } = computeGraphLayout(commits, { headHash: 'a2' })
    assert.equal(maxCols, 1)
    assert.equal(rows[1].bottomEdges.length, 0)
    assert.equal(rows[2].topEdges.length, 0)
    assertContinuity(rows)
  })
})
