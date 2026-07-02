
import { useEffect } from 'react'
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  useReactFlow,
  type Node,
  type Edge,
  type NodeProps,
  Handle,
  Position,
  MarkerType,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import Dagre from '@dagrejs/dagre'
import type { BbOpenEvent, BbCloseEvent } from '@/types'
import { fmt } from '@/lib/utils'

// ── Types ─────────────────────────────────────────────────────────────────────

type BbNode = BbOpenEvent & { closeInfo?: BbCloseEvent }

export interface BranchTreeProps {
  nodes: BbNode[]
}

interface NodeData {
  nodeId: number
  depth: number
  db: number | null
  pb: number | null
  iters: number
  cols: number
  status: 'active' | 'optimal' | 'pruned' | 'infeasible'
  [key: string]: unknown
}

// ── Colors ────────────────────────────────────────────────────────────────────

const STATUS_STYLE: Record<string, { bg: string; border: string; text: string }> = {
  active:     { bg: '#eff6ff', border: '#3b82f6', text: '#1d4ed8' },
  optimal:    { bg: '#f0fdf4', border: '#22c55e', text: '#15803d' },
  pruned:     { bg: '#fffbeb', border: '#f59e0b', text: '#b45309' },
  infeasible: { bg: '#fef2f2', border: '#ef4444', text: '#b91c1c' },
  branched:   { bg: '#f9fafb', border: '#9ca3af', text: '#6b7280' },
}

// ── Custom node ───────────────────────────────────────────────────────────────

function BbNodeComponent({ data }: NodeProps) {
  const d = data as NodeData
  const s = STATUS_STYLE[d.status] ?? STATUS_STYLE.active

  return (
    <>
      <Handle type="target" position={Position.Top} style={{ opacity: 0 }} />
      <div
        style={{
          background: s.bg,
          border: `2px solid ${s.border}`,
          borderRadius: 8,
          minWidth: 110,
          padding: '6px 10px',
          boxShadow: d.status === 'active' ? `0 0 0 3px ${s.border}44` : undefined,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
          <span style={{
            background: s.border, color: '#fff',
            borderRadius: 4, padding: '1px 6px',
            fontSize: 11, fontWeight: 700,
          }}>
            #{d.nodeId}
          </span>
          <span style={{ fontSize: 10, fontWeight: 600, color: s.text, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {d.status}
          </span>
        </div>
        <div style={{ fontFamily: 'monospace', fontSize: 10, color: '#374151', lineHeight: 1.6 }}>
          <div><span style={{ color: '#6b7280' }}>DB </span>{d.db != null ? fmt(d.db, 2) : '—'}</div>
          <div><span style={{ color: '#6b7280' }}>PB </span>{d.pb != null ? fmt(d.pb, 2) : 'Inf'}</div>
        </div>
        {(d.iters > 0 || d.cols > 0) && (
          <div style={{ fontSize: 9, color: '#9ca3af', marginTop: 2 }}>
            {d.iters > 0 && <span>{d.iters} iters</span>}
            {d.cols  > 0 && <span>  {d.cols} cols</span>}
          </div>
        )}
      </div>
      <Handle type="source" position={Position.Bottom} style={{ opacity: 0 }} />
    </>
  )
}

const nodeTypes = { bbNode: BbNodeComponent }

// ── Dagre layout ──────────────────────────────────────────────────────────────

function buildLayout(bbNodes: BbNode[]): { nodes: Node[]; edges: Edge[] } {
  if (bbNodes.length === 0) return { nodes: [], edges: [] }

  const rfNodes: Node[] = bbNodes.map((n) => ({
    id:       String(n.id),
    type:     'bbNode',
    position: { x: 0, y: 0 },
    data: {
      nodeId: n.id,
      depth:  n.depth,
      db:     n.closeInfo?.db ?? null,
      pb:     n.closeInfo?.pb ?? null,
      iters:  n.closeInfo?.iters ?? 0,
      cols:   n.closeInfo?.cols ?? 0,
      status: (!n.closeInfo ? 'active' : n.closeInfo.status) as NodeData['status'],
    } satisfies NodeData,
  }))

  const rfEdges: Edge[] = bbNodes
    .filter((n) => n.parent != null)
    .map((n) => ({
      id:       `e${n.parent}-${n.id}`,
      source:   String(n.parent!),
      target:   String(n.id),
      type:     'smoothstep',
      animated: !n.closeInfo,
      style:    { stroke: '#94a3b8', strokeWidth: 1.5 },
      markerEnd: { type: MarkerType.ArrowClosed, color: '#94a3b8', width: 12, height: 12 },
    }))

  // Dagre layout
  const g = new Dagre.graphlib.Graph()
  g.setDefaultEdgeLabel(() => ({}))
  g.setGraph({ rankdir: 'TB', ranksep: 70, nodesep: 30 })
  rfNodes.forEach((n) => g.setNode(n.id, { width: 130, height: 95 }))
  rfEdges.forEach((e) => g.setEdge(e.source, e.target))
  Dagre.layout(g)

  return {
    nodes: rfNodes.map((n) => {
      const pos = g.node(n.id)
      return { ...n, position: { x: pos.x - 65, y: pos.y - 47 } }
    }),
    edges: rfEdges,
  }
}

// ── Inner component (needs ReactFlowProvider context) ─────────────────────────

function BranchTreeInner({ nodes: bbNodes }: BranchTreeProps) {
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<Node>([])
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<Edge>([])
  const { fitView } = useReactFlow()

  useEffect(() => {
    const { nodes, edges } = buildLayout(bbNodes)
    setRfNodes(nodes)
    setRfEdges(edges)
    if (nodes.length > 0) {
      // Two rAF: first lets React commit the state, second lets RF measure nodes
      requestAnimationFrame(() =>
        requestAnimationFrame(() => fitView({ padding: 0.25, duration: 300 }))
      )
    }
  }, [bbNodes, setRfNodes, setRfEdges, fitView])

  return (
    <ReactFlow
      nodes={rfNodes}
      edges={rfEdges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      nodeTypes={nodeTypes}
      minZoom={0.15}
      maxZoom={3}
      proOptions={{ hideAttribution: true }}
    >
      <Background color="#e5e7eb" gap={16} size={1} />
      <Controls showInteractive={false} />
      <MiniMap
        nodeColor={(n) => STATUS_STYLE[(n.data?.status as string) ?? 'active']?.border ?? '#94a3b8'}
        maskColor="rgba(243,244,246,0.7)"
        style={{ border: '1px solid #e5e7eb' }}
      />
    </ReactFlow>
  )
}

// ── Public component ──────────────────────────────────────────────────────────

export default function BranchTree({ nodes }: BranchTreeProps) {
  if (nodes.length === 0) {
    return (
      <div className="flex h-full min-h-[400px] flex-col">
        <Legend />
        <div className="flex flex-1 items-center justify-center rounded-md border border-gray-100 bg-gray-50 text-sm text-gray-400">
          <div className="text-center">
            B&amp;B tree will appear as the solver explores nodes.
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-[500px] flex-col">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-semibold text-gray-800">
          Branch &amp; Bound Tree
          <span className="ml-2 text-xs font-normal text-gray-400">{nodes.length} nodes</span>
        </div>
        <Legend />
      </div>
      <div className="flex-1 overflow-hidden rounded-md border border-gray-100">
        <ReactFlowProvider>
          <BranchTreeInner nodes={nodes} />
        </ReactFlowProvider>
      </div>
    </div>
  )
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {Object.entries(STATUS_STYLE).map(([status, s]) => (
        <span key={status} className="flex items-center gap-1.5 text-xs font-medium" style={{ color: s.text }}>
          <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: s.bg, border: `2px solid ${s.border}` }} />
          {status}
        </span>
      ))}
    </div>
  )
}
