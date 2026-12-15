/**
 * Pure DAG commit-graph lane layout engine.
 *
 * Computes per-row node positions, branch lane colors, and top/bottom SVG
 * connector edges with a strict row-boundary continuity invariant:
 * every rail exiting row `i` at column `c` enters row `i + 1` at the exact
 * same column `c`, so per-row SVG cells stitch together seamlessly.
 *
 * Supports:
 * - Linear history & parallel branches (preserving straight primary lanes)
 * - Two-parent & octopus merges
 * - Branch convergence / multiple children sharing a parent
 * - Uncommitted Changes synthetic head row (dashed edge into HEAD)
 * - Stash diamond nodes branching off their base commit
 * - Root commits, orphan branches, and paginated history tails
 *
 * @module @local/dsh-git-graph/lib/graph-layout
 */

export const GRAPH_PALETTE = [
  '#0085d9', // Ocean Blue
  '#d9008f', // Magenta
  '#00a86b', // Emerald
  '#e07b00', // Amber Orange
  '#8f3ce8', // Violet
  '#00a3b8', // Teal Cyan
  '#d9383a', // Crimson
  '#7aa800', // Lime
  '#c458c4', // Orchid
  '#3b6de8', // Cobalt
]

export const UNCOMMITTED_COLOR_INDEX = -1
export const UNCOMMITTED_COLOR = '#888e99'

/**
 * Resolve a palette index to its hex color string.
 * @param {number} colorIndex
 * @returns {string}
 */
export function laneColor(colorIndex) {
  if (colorIndex === UNCOMMITTED_COLOR_INDEX || typeof colorIndex !== 'number' || colorIndex < 0) {
    return UNCOMMITTED_COLOR
  }
  return GRAPH_PALETTE[colorIndex % GRAPH_PALETTE.length]
}

/**
 * Find the first free (`null`) slot in `lanes`, or `lanes.length` to append.
 * @param {Array<object | null>} lanes
 * @param {number} [minIndex]
 * @returns {number}
 */
function firstFreeLane(lanes, minIndex = 0) {
  for (let i = minIndex; i < lanes.length; i += 1) {
    if (lanes[i] === null) return i
  }
  return lanes.length
}

/**
 * Compute graph layout rows for an ordered list of commits (newest first).
 *
 * @param {Array<{
 *   hash: string,
 *   parents?: string[],
 *   isUncommitted?: boolean,
 *   isStash?: boolean,
 * }>} commits
 * @param {{ headHash?: string | null }} [options]
 * @returns {{
 *   rows: Array<{
 *     hash: string,
 *     col: number,
 *     colorIndex: number,
 *     isHead: boolean,
 *     isMerge: boolean,
 *     isStash: boolean,
 *     isUncommitted: boolean,
 *     passThrough: Array<{ col: number, colorIndex: number, dashed: boolean }>,
 *     topEdges: Array<{ fromCol: number, toCol: number, colorIndex: number, dashed: boolean }>,
 *     bottomEdges: Array<{ fromCol: number, toCol: number, colorIndex: number, dashed: boolean }>,
 *     inLanesCount: number,
 *     outLanesCount: number,
 *   }>,
 *   maxCols: number,
 * }}
 */
export function computeGraphLayout(commits, options = {}) {
  const headHash = options.headHash ?? null
  /** @type {Array<{ hash: string, colorIndex: number, dashed: boolean } | null>} */
  let lanes = []
  let colorCursor = 0
  let maxCols = 1
  const rows = []

  const nextColor = (avoidColor = -99) => {
    let idx = colorCursor % GRAPH_PALETTE.length
    colorCursor += 1
    if (idx === avoidColor) {
      idx = colorCursor % GRAPH_PALETTE.length
      colorCursor += 1
    }
    return idx
  }

  for (let rowIndex = 0; rowIndex < commits.length; rowIndex += 1) {
    const commit = commits[rowIndex]
    const isUncommitted = commit.isUncommitted === true
    const isStash = commit.isStash === true
    const isHead = !isUncommitted && !isStash && headHash !== null && commit.hash === headHash

    // Deduplicate parents while preserving first-parent order.
    const rawParents = Array.isArray(commit.parents) ? commit.parents : []
    const parents = []
    for (const p of rawParents) {
      if (typeof p === 'string' && p !== '' && !parents.includes(p)) parents.push(p)
    }
    const isMerge = !isUncommitted && !isStash && parents.length > 1

    const inLanes = lanes
    const inLanesCount = inLanes.length

    // Step 1: Identify all incoming lanes targeting this commit.
    const matchingCols = []
    for (let col = 0; col < inLanes.length; col += 1) {
      if (inLanes[col] !== null && inLanes[col].hash === commit.hash) {
        matchingCols.push(col)
      }
    }

    const passThrough = []
    const topEdges = []
    const bottomEdges = []

    let nodeCol
    let nodeColor

    if (matchingCols.length > 0) {
      nodeCol = matchingCols[0]
      const primaryIncoming = inLanes[nodeCol]
      // If the only incoming edge was a dashed uncommitted-changes line, assign
      // a solid branch color for HEAD and its history going downward.
      if (primaryIncoming.dashed && !isUncommitted) {
        const solidMatch = matchingCols.find(col => !inLanes[col].dashed)
        nodeColor = solidMatch !== undefined ? inLanes[solidMatch].colorIndex : nextColor()
      } else {
        nodeColor = primaryIncoming.colorIndex
      }

      for (const col of matchingCols) {
        const lane = inLanes[col]
        topEdges.push({
          fromCol: col,
          toCol: nodeCol,
          colorIndex: lane.colorIndex,
          dashed: lane.dashed === true,
        })
      }
    } else {
      nodeCol = firstFreeLane(inLanes, 0)
      nodeColor = isUncommitted ? UNCOMMITTED_COLOR_INDEX : nextColor()
    }

    // Build outgoing lanes from incoming lanes; non-matching lanes pass straight through.
    const matchSet = new Set(matchingCols)
    /** @type {Array<{ hash: string, colorIndex: number, dashed: boolean } | null>} */
    const outLanes = inLanes.map((lane, col) => {
      if (lane === null || matchSet.has(col)) return null
      passThrough.push({
        col,
        colorIndex: lane.colorIndex,
        dashed: lane.dashed === true,
      })
      return lane
    })

    // Ensure outLanes can index nodeCol.
    while (outLanes.length <= nodeCol) outLanes.push(null)

    // Step 2: Route outgoing edges to each parent.
    if (parents.length > 0) {
      const p0 = parents[0]
      const existingP0 = outLanes.findIndex(lane => lane !== null && !lane.dashed && lane.hash === p0)

      if (existingP0 >= 0 && existingP0 < nodeCol && !isUncommitted) {
        // Side branch returns directly to an earlier-column rail waiting for p0.
        bottomEdges.push({
          fromCol: nodeCol,
          toCol: existingP0,
          colorIndex: nodeColor,
          dashed: false,
        })
      } else {
        // Continue straight down nodeCol toward first parent p0.
        outLanes[nodeCol] = {
          hash: p0,
          colorIndex: nodeColor,
          dashed: isUncommitted,
        }
        bottomEdges.push({
          fromCol: nodeCol,
          toCol: nodeCol,
          colorIndex: nodeColor,
          dashed: isUncommitted,
        })
      }

      // Secondary parents (merge commits / octopus merges).
      for (let m = 1; m < parents.length; m += 1) {
        const pm = parents[m]
        const existingCol = outLanes.findIndex(lane => lane !== null && !lane.dashed && lane.hash === pm)
        if (existingCol >= 0) {
          bottomEdges.push({
            fromCol: nodeCol,
            toCol: existingCol,
            colorIndex: outLanes[existingCol].colorIndex,
            dashed: false,
          })
        } else {
          const newCol = firstFreeLane(outLanes, 0)
          const branchColor = nextColor(nodeColor)
          while (outLanes.length <= newCol) outLanes.push(null)
          outLanes[newCol] = {
            hash: pm,
            colorIndex: branchColor,
            dashed: false,
          }
          bottomEdges.push({
            fromCol: nodeCol,
            toCol: newCol,
            colorIndex: branchColor,
            dashed: false,
          })
        }
      }
    }

    // Step 3: Trim trailing empty slots so graph width shrinks once side branches close.
    while (outLanes.length > 0 && outLanes[outLanes.length - 1] === null) {
      outLanes.pop()
    }

    const rowWidthCols = Math.max(nodeCol + 1, inLanesCount, outLanes.length)
    if (rowWidthCols > maxCols) maxCols = rowWidthCols

    const outgoingRails = outLanes
      .map((lane, col) => (lane ? { col, colorIndex: lane.colorIndex, dashed: lane.dashed === true } : null))
      .filter(Boolean)

    rows.push({
      hash: commit.hash,
      col: nodeCol,
      colorIndex: nodeColor,
      isHead,
      isMerge,
      isStash,
      isUncommitted,
      passThrough,
      topEdges,
      bottomEdges,
      outgoingRails,
      inLanesCount,
      outLanesCount: outLanes.length,
    })

    lanes = outLanes
  }

  return { rows, maxCols }
}
