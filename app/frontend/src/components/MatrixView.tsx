import { useEffect, useMemo, useRef, useState } from 'react'
import * as d3 from 'd3'
import type { MatrixData } from '@/types'
import { Button } from '@/components/ui/button'
import { blockColor, MASTER_COLOR } from '@/lib/utils'

interface MatrixViewProps {
  data: MatrixData
}

type Ordering = 'original' | 'block'

interface Tooltip {
  x: number
  y: number
  constraint: string
  variable: string
  block: string
}

/**
 * Build a permutation of indices for constraints/variables.
 * - "original": natural order (y vars first then x by facility; constraints by kind).
 * - "block": subproblem blocks grouped together first, master last.
 */
function orderIndices(
  items: { role: 'master' | 'sub'; block: number | null; kind: string }[],
  ordering: Ordering
): number[] {
  const idx = items.map((_, i) => i)
  if (ordering === 'original') {
    // Natural order: for variables, y before x; for constraints, keep given order.
    return idx.slice().sort((a, b) => {
      const ia = items[a]
      const ib = items[b]
      const rank = (k: string) => (k === 'y' || k === 'assignment' ? 0 : 1)
      const r = rank(ia.kind) - rank(ib.kind)
      if (r !== 0) return r
      return a - b
    })
  }
  // Block-angular: sub blocks grouped (by block index), then master.
  return idx.slice().sort((a, b) => {
    const ia = items[a]
    const ib = items[b]
    const roleRank = (role: string) => (role === 'sub' ? 0 : 1)
    const rr = roleRank(ia.role) - roleRank(ib.role)
    if (rr !== 0) return rr
    const ba = ia.block ?? Number.MAX_SAFE_INTEGER
    const bb = ib.block ?? Number.MAX_SAFE_INTEGER
    if (ba !== bb) return ba - bb
    return a - b
  })
}

export default function MatrixView({ data }: MatrixViewProps) {
  const [ordering, setOrdering] = useState<Ordering>('block')
  const svgRef = useRef<SVGSVGElement | null>(null)
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const [tooltip, setTooltip] = useState<Tooltip | null>(null)

  const nRows = data.constraints.length
  const nCols = data.variables.length

  // Compute orderings and inverse maps.
  const { rowOrder, colOrder, rowPos, colPos } = useMemo(() => {
    const rOrder = orderIndices(data.constraints, ordering)
    const cOrder = orderIndices(data.variables, ordering)
    const rPos = new Array<number>(nRows)
    const cPos = new Array<number>(nCols)
    rOrder.forEach((orig, pos) => (rPos[orig] = pos))
    cOrder.forEach((orig, pos) => (cPos[orig] = pos))
    return { rowOrder: rOrder, colOrder: cOrder, rowPos: rPos, colPos: cPos }
  }, [data, ordering, nRows, nCols])

  // Block boundaries (positions where block index changes) for the block view.
  const blockBoundaries = useMemo(() => {
    const rowBands: { block: number; start: number; end: number }[] = []
    const colBands: { block: number; start: number; end: number }[] = []
    const compute = (
      order: number[],
      items: { role: 'master' | 'sub'; block: number | null }[]
    ) => {
      const bands: { block: number; start: number; end: number }[] = []
      let curBlock: number | null = null
      let start = 0
      order.forEach((orig, pos) => {
        const it = items[orig]
        const b = it.role === 'sub' ? it.block ?? -1 : -99
        if (b !== curBlock) {
          if (curBlock != null && curBlock >= 0) {
            bands.push({ block: curBlock, start, end: pos })
          }
          curBlock = b
          start = pos
        }
      })
      if (curBlock != null && curBlock >= 0) {
        bands.push({ block: curBlock, start, end: order.length })
      }
      return bands
    }
    if (ordering === 'block') {
      rowBands.push(...compute(rowOrder, data.constraints))
      colBands.push(...compute(colOrder, data.variables))
    }
    return { rowBands, colBands }
  }, [ordering, rowOrder, colOrder, data])

  useEffect(() => {
    if (!svgRef.current) return

    const cell = Math.max(4, Math.min(14, Math.floor(700 / Math.max(nRows, nCols))))
    const margin = { top: 90, right: 20, bottom: 40, left: 120 }
    const gridW = nCols * cell
    const gridH = nRows * cell
    const width = margin.left + gridW + margin.right
    const height = margin.top + gridH + margin.bottom

    const svg = d3.select(svgRef.current)
    svg.selectAll('*').remove()
    svg.attr('width', width).attr('height', height).attr('viewBox', `0 0 ${width} ${height}`)

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`)

    // Background block bands (block view only).
    if (ordering === 'block') {
      for (const rb of blockBoundaries.rowBands) {
        g.append('rect')
          .attr('x', -6)
          .attr('y', rb.start * cell)
          .attr('width', gridW + 12)
          .attr('height', (rb.end - rb.start) * cell)
          .attr('fill', blockColor(rb.block))
          .attr('opacity', 0.04)
      }
    }

    // Grid cells (nonzeros).
    const showLabels = cell >= 9
    g.selectAll('rect.cell')
      .data(data.nonzeros)
      .join('rect')
      .attr('class', 'cell')
      .attr('x', (d) => colPos[d[1]] * cell)
      .attr('y', (d) => rowPos[d[0]] * cell)
      .attr('width', cell - (cell > 6 ? 1 : 0.3))
      .attr('height', cell - (cell > 6 ? 1 : 0.3))
      .attr('rx', cell > 8 ? 1.5 : 0)
      .attr('fill', (d) => {
        const con = data.constraints[d[0]]
        if (con.role === 'master') return MASTER_COLOR
        return blockColor(con.block)
      })
      .attr('fill-opacity', (d) => (data.constraints[d[0]].role === 'master' ? 0.6 : 0.85))
      .style('cursor', 'pointer')
      .on('mouseenter', function (event: MouseEvent, d) {
        d3.select(this).attr('stroke', '#111827').attr('stroke-width', 1)
        const con = data.constraints[d[0]]
        const v = data.variables[d[1]]
        const rect = wrapRef.current?.getBoundingClientRect()
        setTooltip({
          x: event.clientX - (rect?.left ?? 0) + 12,
          y: event.clientY - (rect?.top ?? 0) + 12,
          constraint: con.name,
          variable: v.name,
          block:
            con.role === 'master'
              ? 'master'
              : `block ${(con.block ?? 0) + 1} (${con.kind})`,
        })
      })
      .on('mouseleave', function () {
        d3.select(this).attr('stroke', 'none')
        setTooltip(null)
      })

    // Thin grid separators between blocks (block view).
    if (ordering === 'block') {
      const sep = g.append('g')
      const drawH = (pos: number) =>
        sep
          .append('line')
          .attr('x1', -6)
          .attr('x2', gridW + 6)
          .attr('y1', pos * cell)
          .attr('y2', pos * cell)
          .attr('stroke', '#94a3b8')
          .attr('stroke-width', 0.5)
          .attr('stroke-dasharray', '2,2')
      const drawV = (pos: number) =>
        sep
          .append('line')
          .attr('y1', -6)
          .attr('y2', gridH + 6)
          .attr('x1', pos * cell)
          .attr('x2', pos * cell)
          .attr('stroke', '#94a3b8')
          .attr('stroke-width', 0.5)
          .attr('stroke-dasharray', '2,2')
      const rowBreaks = new Set(blockBoundaries.rowBands.flatMap((b) => [b.start, b.end]))
      const colBreaks = new Set(blockBoundaries.colBands.flatMap((b) => [b.start, b.end]))
      rowBreaks.forEach((p) => drawH(p))
      colBreaks.forEach((p) => drawV(p))

      // Thick borders around the diagonal blocks (row-band ∩ col-band with same block).
      for (const rb of blockBoundaries.rowBands) {
        const cb = blockBoundaries.colBands.find((c) => c.block === rb.block)
        if (!cb) continue
        g.append('rect')
          .attr('x', cb.start * cell)
          .attr('y', rb.start * cell)
          .attr('width', (cb.end - cb.start) * cell)
          .attr('height', (rb.end - rb.start) * cell)
          .attr('fill', 'none')
          .attr('stroke', blockColor(rb.block))
          .attr('stroke-width', 2)
          .attr('rx', 2)
      }
    }

    // Axis labels.
    if (showLabels) {
      // Constraint names (y axis).
      g.append('g')
        .selectAll('text.rowlab')
        .data(rowOrder)
        .join('text')
        .attr('class', 'rowlab')
        .attr('x', -6)
        .attr('y', (_, pos) => pos * cell + cell / 2)
        .attr('text-anchor', 'end')
        .attr('dominant-baseline', 'middle')
        .attr('font-size', Math.min(10, cell))
        .attr('fill', (orig) =>
          data.constraints[orig].role === 'master' ? MASTER_COLOR : '#475569'
        )
        .attr('font-family', 'JetBrains Mono, monospace')
        .text((orig) => data.constraints[orig].name)

      // Variable names (x axis, rotated 45°).
      g.append('g')
        .selectAll('text.collab')
        .data(colOrder)
        .join('text')
        .attr('class', 'collab')
        .attr('transform', (_, pos) => `translate(${pos * cell + cell / 2},-6) rotate(-45)`)
        .attr('text-anchor', 'start')
        .attr('font-size', Math.min(10, cell))
        .attr('fill', (orig) =>
          data.variables[orig].role === 'master' ? MASTER_COLOR : '#475569'
        )
        .attr('font-family', 'JetBrains Mono, monospace')
        .text((orig) => data.variables[orig].name)
    }
  }, [data, ordering, rowOrder, colOrder, rowPos, colPos, blockBoundaries, nRows, nCols])

  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <div className="text-sm font-semibold text-gray-800">Constraint–Variable Matrix</div>
          <div className="text-xs text-gray-500">
            {nRows} constraints × {nCols} variables · {data.nonzeros.length} nonzeros
          </div>
        </div>
        <div className="flex gap-1 rounded-md border border-gray-200 bg-gray-50 p-0.5">
          <Button
            variant={ordering === 'original' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setOrdering('original')}
          >
            Original
          </Button>
          <Button
            variant={ordering === 'block' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setOrdering('block')}
          >
            Block-Angular
          </Button>
        </div>
      </div>

      <div
        ref={wrapRef}
        className="thin-scroll relative flex-1 overflow-auto rounded-md border border-gray-100 bg-white p-4"
      >
        <svg ref={svgRef} />
        {tooltip && (
          <div
            className="pointer-events-none absolute z-10 rounded-md bg-gray-900 px-2.5 py-1.5 text-xs text-white shadow-lg"
            style={{ left: tooltip.x, top: tooltip.y }}
          >
            <div className="font-mono text-gray-300">
              row: <span className="text-white">{tooltip.constraint}</span>
            </div>
            <div className="font-mono text-gray-300">
              col: <span className="text-white">{tooltip.variable}</span>
            </div>
            <div className="mt-0.5 text-gray-400">{tooltip.block}</div>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">Legend</span>
        <div className="flex items-center gap-1.5">
          <span
            className="inline-block h-3 w-3 rounded-sm"
            style={{ backgroundColor: MASTER_COLOR, opacity: 0.6 }}
          />
          <span className="text-xs text-gray-600">master (linking)</span>
        </div>
        {Array.from(new Set(data.constraints.filter((c) => c.block != null).map((c) => c.block)))
          .sort((a, b) => (a! - b!))
          .slice(0, 8)
          .map((b) => (
            <div key={b} className="flex items-center gap-1.5">
              <span
                className="inline-block h-3 w-3 rounded-sm"
                style={{ backgroundColor: blockColor(b) }}
              />
              <span className="text-xs text-gray-600">block {(b ?? 0) + 1}</span>
            </div>
          ))}
      </div>
    </div>
  )
}
