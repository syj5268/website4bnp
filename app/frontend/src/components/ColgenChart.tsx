import { useEffect, useRef, useState } from 'react'
import * as d3 from 'd3'
import type { ColgenEvent } from '@/types'
import { useResize } from '@/lib/useResize'
import { fmt } from '@/lib/utils'

interface ColgenChartProps {
  events: ColgenEvent[]
}

const NODE_PALETTE = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#f97316',
  '#6366f1',
]

interface Pt {
  cum: number
  node: number
  db: number | null
  mlp: number | null
  cols: number
  pb: number | null
}

interface HoverInfo {
  x: number
  y: number
  pt: Pt
}

export default function ColgenChart({ events }: ColgenChartProps) {
  const { ref: wrapRef, width } = useResize<HTMLDivElement>()
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [hover, setHover] = useState<HoverInfo | null>(null)

  useEffect(() => {
    if (!svgRef.current || events.length === 0 || width === 0) return

    const height = 340
    const margin = { top: 20, right: 60, bottom: 40, left: 60 }
    const innerW = width - margin.left - margin.right
    const innerH = height - margin.top - margin.bottom

    const pts: Pt[] = events.map((e, i) => ({
      cum: i + 1,
      node: e.node,
      db: e.db,
      mlp: e.mlp,
      cols: e.cols,
      pb: e.pb,
    }))

    const svg = d3.select(svgRef.current)
    svg.selectAll('*').remove()
    svg.attr('width', width).attr('height', height)
    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`)

    const x = d3.scaleLinear().domain([1, Math.max(1, pts.length)]).range([0, innerW])

    const boundVals = pts.flatMap((p) => [p.db, p.mlp, p.pb]).filter((v): v is number =>
      v != null && Number.isFinite(v)
    )
    const yMin = boundVals.length ? d3.min(boundVals)! : 0
    const yMax = boundVals.length ? d3.max(boundVals)! : 1
    const pad = (yMax - yMin) * 0.1 || 1
    const y = d3.scaleLinear().domain([yMin - pad, yMax + pad]).range([innerH, 0]).nice()

    const maxCols = d3.max(pts, (p) => p.cols) ?? 1
    const yCols = d3.scaleLinear().domain([0, Math.max(1, maxCols)]).range([innerH, innerH * 0.55])

    // Grid.
    g.append('g')
      .attr('class', 'grid')
      .call(d3.axisLeft(y).ticks(6).tickSize(-innerW).tickFormat(() => ''))
      .call((sel) => sel.select('.domain').remove())
      .call((sel) => sel.selectAll('line').attr('stroke', '#e5e7eb'))

    // Column bars (secondary).
    const barW = Math.max(1, (innerW / pts.length) * 0.5)
    g.selectAll('rect.colbar')
      .data(pts)
      .join('rect')
      .attr('class', 'colbar')
      .attr('x', (p) => x(p.cum) - barW / 2)
      .attr('y', (p) => yCols(p.cols))
      .attr('width', barW)
      .attr('height', (p) => innerH - yCols(p.cols))
      .attr('fill', '#cbd5e1')
      .attr('opacity', 0.5)

    // Group points by node.
    const byNode = d3.group(pts, (p) => p.node)
    const nodeColor = (node: number) => NODE_PALETTE[node % NODE_PALETTE.length]

    const dbLine = d3
      .line<Pt>()
      .defined((p) => p.db != null && Number.isFinite(p.db))
      .x((p) => x(p.cum))
      .y((p) => y(p.db as number))

    const mlpLine = d3
      .line<Pt>()
      .defined((p) => p.mlp != null && Number.isFinite(p.mlp))
      .x((p) => x(p.cum))
      .y((p) => y(p.mlp as number))

    for (const [node, arr] of byNode) {
      g.append('path')
        .datum(arr)
        .attr('fill', 'none')
        .attr('stroke', nodeColor(node))
        .attr('stroke-width', 2)
        .attr('d', dbLine)
      g.append('path')
        .datum(arr)
        .attr('fill', 'none')
        .attr('stroke', nodeColor(node))
        .attr('stroke-width', 1.5)
        .attr('stroke-dasharray', '4,3')
        .attr('opacity', 0.7)
        .attr('d', mlpLine)
    }

    // Node boundary vertical dashed lines.
    let prevNode = pts[0]?.node
    pts.forEach((p) => {
      if (p.node !== prevNode) {
        g.append('line')
          .attr('x1', x(p.cum))
          .attr('x2', x(p.cum))
          .attr('y1', 0)
          .attr('y2', innerH)
          .attr('stroke', '#9ca3af')
          .attr('stroke-width', 1)
          .attr('stroke-dasharray', '3,3')
        prevNode = p.node
      }
    })

    // PB horizontal line (last finite pb).
    const lastPb = [...pts].reverse().find((p) => p.pb != null && Number.isFinite(p.pb))?.pb
    if (lastPb != null && Number.isFinite(lastPb)) {
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerW)
        .attr('y1', y(lastPb))
        .attr('y2', y(lastPb))
        .attr('stroke', '#ef4444')
        .attr('stroke-width', 1.5)
        .attr('stroke-dasharray', '6,3')
      g.append('text')
        .attr('x', innerW)
        .attr('y', y(lastPb) - 4)
        .attr('text-anchor', 'end')
        .attr('font-size', 10)
        .attr('fill', '#ef4444')
        .text(`PB ${fmt(lastPb)}`)
    }

    // Axes.
    g.append('g')
      .attr('transform', `translate(0,${innerH})`)
      .call(d3.axisBottom(x).ticks(Math.min(10, pts.length)).tickFormat(d3.format('d')))
      .call((sel) => sel.selectAll('text').attr('font-size', 10).attr('fill', '#6b7280'))
    g.append('g')
      .call(d3.axisLeft(y).ticks(6))
      .call((sel) => sel.selectAll('text').attr('font-size', 10).attr('fill', '#6b7280'))

    g.append('text')
      .attr('x', innerW / 2)
      .attr('y', innerH + 34)
      .attr('text-anchor', 'middle')
      .attr('font-size', 11)
      .attr('fill', '#374151')
      .text('Iteration')
    g.append('text')
      .attr('transform', 'rotate(-90)')
      .attr('x', -innerH / 2)
      .attr('y', -44)
      .attr('text-anchor', 'middle')
      .attr('font-size', 11)
      .attr('fill', '#374151')
      .text('Bound Value')

    // Hover overlay.
    g.append('rect')
      .attr('width', innerW)
      .attr('height', innerH)
      .attr('fill', 'transparent')
      .on('mousemove', function (event: MouseEvent) {
        const [mx] = d3.pointer(event)
        const cum = Math.round(x.invert(mx))
        const pt = pts[Math.max(0, Math.min(pts.length - 1, cum))]
        if (!pt) return
        const rect = wrapRef.current?.getBoundingClientRect()
        setHover({
          x: event.clientX - (rect?.left ?? 0) + 12,
          y: event.clientY - (rect?.top ?? 0) + 12,
          pt,
        })
      })
      .on('mouseleave', () => setHover(null))
  }, [events, width, wrapRef])

  return (
    <div className="flex h-full flex-col">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-sm font-semibold text-gray-800">Column Generation Convergence</div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
          <span className="flex items-center gap-1">
            <span className="inline-block h-0.5 w-4 bg-blue-500" /> DB
          </span>
          <span className="flex items-center gap-1">
            <span
              className="inline-block h-0.5 w-4"
              style={{ borderTop: '1.5px dashed #3b82f6' }}
            />{' '}
            master LP
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 bg-slate-300" /> columns
          </span>
        </div>
      </div>
      <div ref={wrapRef} className="relative flex-1 rounded-md border border-gray-100 bg-white">
        {events.length === 0 ? (
          <div className="flex h-full min-h-[300px] items-center justify-center px-6 text-center text-sm text-gray-400">
            Run an experiment to see column generation convergence.
          </div>
        ) : (
          <>
            <svg ref={svgRef} />
            {hover && (
              <div
                className="pointer-events-none absolute z-10 rounded-md bg-gray-900 px-2.5 py-1.5 text-xs text-white shadow-lg"
                style={{ left: hover.x, top: hover.y }}
              >
                <div className="mb-0.5 font-semibold">
                  Node {hover.pt.node} · it {hover.pt.cum}
                </div>
                <div className="font-mono text-gray-300">DB: {fmt(hover.pt.db)}</div>
                <div className="font-mono text-gray-300">mLP: {fmt(hover.pt.mlp)}</div>
                <div className="font-mono text-gray-300">PB: {fmt(hover.pt.pb)}</div>
                <div className="font-mono text-gray-300">cols: {hover.pt.cols}</div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
