import { useEffect, useMemo, useState } from 'react'
import ColgenChart from '@/components/ColgenChart'
import ColumnPatternCard from '@/components/ColumnPatternCard'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { CGIterationEvent, ColumnAddedEvent, ProblemType } from '@/types'
import { fmt } from '@/lib/utils'

interface ColumnGenerationPanelProps {
  problem: ProblemType
  iterations: CGIterationEvent[]
  shape: DemoColumnShape | null
  selectedIteration?: number
}

interface DemoColumnShape {
  numAgents: number
  numTasks: number
}

const EXPLANATION = {
  GAP: {
    english:
      'In the GAP machine-wise decomposition, each column represents one feasible job subset for a machine. A column is added when the pricing problem finds a job subset with negative reduced cost.',
    korean:
      'GAP의 machine-wise decomposition에서 column은 하나의 machine이 capacity 안에서 선택할 수 있는 job subset을 의미한다. Pricing problem이 reduced cost가 음수인 subset을 찾으면, 그 subset이 restricted master problem에 새로운 column으로 추가된다.',
    exampleTitle: 'Machine 1 pattern',
    exampleItems: 'Jobs: {2, 4, 6}',
    exampleCapacity: 'Resource: 8 / 10',
    exampleText:
      'This column means that Machine 1 serves jobs 2, 4, and 6. It is feasible because its total resource consumption does not exceed the machine capacity.',
  },
  CFLP: {
    english:
      'In the CFLP facility-wise decomposition, each column represents one feasible service pattern for a facility. A column specifies whether the facility is opened and which clients are served by that facility. A column is added when the pricing problem finds a client subset with negative reduced cost.',
    korean:
      'CFLP의 facility-wise decomposition에서 column은 하나의 facility가 선택할 수 있는 service pattern을 의미한다. 즉, facility를 열고 어떤 client subset을 담당할지 나타내는 pattern이다. Pricing problem이 reduced cost가 음수인 client subset을 찾으면, 그 subset이 restricted master problem에 새로운 column으로 추가된다.',
    exampleTitle: 'Facility 1 service pattern',
    exampleItems: 'Clients: {2, 4, 6}',
    exampleCapacity: 'Demand: 16 / 18',
    exampleText:
      'This column means that Facility 1 is opened and serves clients 2, 4, and 6. It is feasible because the total served demand does not exceed the facility capacity.',
  },
} as const

function itemsUpTo(count: number): number[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => i + 1)
}

function pickPatternItems(allItems: number[], seed: number): number[] {
  const picked = allItems.filter((item, index) => (index + seed) % 2 === 0).slice(0, 4)
  return picked.length > 0 ? picked : allItems.slice(0, 1)
}

export function buildDemoColumnEvents(
  problem: ProblemType,
  iterations: CGIterationEvent[],
  shape: DemoColumnShape | null,
): ColumnAddedEvent[] {
  if (!shape) return []
  const allItems = itemsUpTo(shape.numTasks)
  const maxBlocks = Math.max(1, shape.numAgents)

  return iterations.flatMap((iteration, iterationIndex) => {
    const count = Math.max(0, iteration.cols)
    return Array.from({ length: count }, (_, columnIndex): ColumnAddedEvent => {
      const block = ((iterationIndex + columnIndex) % maxBlocks) + 1
      const selectedItems = pickPatternItems(allItems, iterationIndex + columnIndex)
      const used = selectedItems.length * (problem === 'GAP' ? 2 : 4)
      const capacity = Math.max(used + 2, problem === 'GAP' ? 10 : 18)
      const assignmentCost = selectedItems.reduce((sum, item) => sum + item + block, 0)
      const fixedCost = 30 + block
      const reducedCost = -0.1 * (columnIndex + 1)

      if (problem === 'GAP') {
        return {
          type: 'column_added',
          problem,
          iteration: iterationIndex + 1,
          block_id: `machine_${block}`,
          block_label: `Machine ${block}`,
          column_id: `machine_${block}_it_${iterationIndex + 1}_col_${columnIndex + 1}`,
          selected_items: selectedItems,
          all_items: allItems,
          resource_used: used,
          resource_capacity: capacity,
          cost: assignmentCost,
          reduced_cost: reducedCost,
        }
      }

      return {
        type: 'column_added',
        problem,
        iteration: iterationIndex + 1,
        block_id: `facility_${block}`,
        block_label: `Facility ${block}`,
        column_id: `facility_${block}_it_${iterationIndex + 1}_col_${columnIndex + 1}`,
        facility_open: true,
        selected_items: selectedItems,
        all_items: allItems,
        demand_used: used,
        facility_capacity: capacity,
        fixed_cost: fixedCost,
        assignment_cost: assignmentCost,
        cost: fixedCost + assignmentCost,
        reduced_cost: reducedCost,
      }
    })
  })
}

export default function ColumnGenerationPanel({
  problem,
  iterations,
  shape,
  selectedIteration,
}: ColumnGenerationPanelProps) {
  const nodeValues = useMemo(
    () => Array.from(new Set(iterations.map((event) => event.node))),
    [iterations],
  )
  const defaultNode = nodeValues.includes(1) ? 1 : nodeValues[0]
  const [activeNode, setActiveNode] = useState(String(defaultNode ?? 1))
  useEffect(() => {
    const nextNode = nodeValues.includes(1) ? 1 : nodeValues[0]
    if (nextNode != null && !nodeValues.includes(Number(activeNode))) {
      setActiveNode(String(nextNode))
    }
  }, [activeNode, nodeValues])

  const activeNodeNumber = Number(activeNode)
  const nodeIterations = useMemo(
    () => iterations.filter((event) => event.node === activeNodeNumber),
    [activeNodeNumber, iterations],
  )
  const columns = useMemo(
    () => buildDemoColumnEvents(problem, nodeIterations, shape),
    [nodeIterations, problem, shape],
  )
  const latest = nodeIterations[nodeIterations.length - 1]
  const iterationValues = useMemo(
    () => nodeIterations.map((_, index) => index + 1),
    [nodeIterations],
  )
  const initialIteration = selectedIteration ?? iterationValues[iterationValues.length - 1] ?? 0
  const [activeIteration, setActiveIteration] = useState(String(initialIteration))
  useEffect(() => {
    const nextIteration = selectedIteration ?? iterationValues[iterationValues.length - 1]
    if (nextIteration != null && !iterationValues.includes(Number(activeIteration))) {
      setActiveIteration(String(nextIteration))
    }
  }, [activeIteration, iterationValues, selectedIteration])
  const activeIterationNumber = Number(activeIteration)
  const columnsForIteration = columns.filter((column) => column.iteration === activeIterationNumber)
  const explanation = EXPLANATION[problem]
  const incumbent = latest?.pb != null && Number.isFinite(latest.pb)
  const status = latest == null
    ? 'Waiting for run'
    : latest.cols > 0
      ? 'Generating columns'
      : 'Root CG converged'

  return (
    <div className="flex h-full flex-col gap-4">
      <section>
        <div className="mb-2 text-sm font-semibold text-gray-800">Current iteration summary</div>
        <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-7">
          <MetricCard label="Selected node" value={nodeIterations.length > 0 ? `Node ${activeNodeNumber}` : '—'} />
          <MetricCard label="Current iteration" value={latest ? String(nodeIterations.length) : '—'} />
          <MetricCard label="Columns added" value={latest ? String(latest.cols) : '—'} />
          <MetricCard label="DB" value={fmt(latest?.db)} sub="dual bound" />
          <MetricCard label="MLP" value={fmt(latest?.mlp)} sub="master LP value" />
          <MetricCard label="PB" value={incumbent ? fmt(latest?.pb) : 'No incumbent yet'} sub="primal bound / incumbent" />
          <MetricCard label="Status" value={incumbent ? `${status} · Incumbent found` : status} />
        </div>
      </section>

      <section className="rounded-md border border-blue-100 bg-blue-50/50 p-4">
        <div className="mb-2 text-sm font-semibold text-blue-950">What is a column?</div>
        <p className="text-sm leading-6 text-blue-950">{explanation.english}</p>
        <p className="mt-1 text-sm leading-6 text-blue-900">{explanation.korean}</p>
        <div className="mt-3 grid gap-3 lg:grid-cols-[16rem_1fr]">
          <div className="rounded-md border border-blue-100 bg-white p-3 text-sm">
            <div className="font-semibold text-gray-900">{explanation.exampleTitle}</div>
            <div className="mt-1 text-xs text-gray-600">{explanation.exampleItems}</div>
            <div className="text-xs text-gray-600">{explanation.exampleCapacity}</div>
            <div className="mt-2 flex gap-1">
              {[1, 2, 3, 4, 5, 6].map((item) => (
                <span
                  key={item}
                  className={`h-5 w-5 rounded border ${[2, 4, 6].includes(item) ? 'border-blue-600 bg-blue-600' : 'border-gray-200 bg-gray-50'}`}
                />
              ))}
            </div>
          </div>
          <p className="self-center text-sm leading-6 text-gray-700">{explanation.exampleText}</p>
        </div>
      </section>

      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-gray-800">Newly added columns</div>
            <div className="text-xs text-gray-500">
              Demo patterns are generated from instance dimensions until exact column contents are emitted by the solver.
            </div>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <div className="w-full sm:w-44">
              <Select value={activeNode} onValueChange={setActiveNode}>
                <SelectTrigger>
                  <SelectValue placeholder="B&B node" />
                </SelectTrigger>
                <SelectContent>
                  {nodeValues.map((node) => (
                    <SelectItem key={node} value={String(node)}>
                      {node === 1 ? 'Root node' : `Node ${node}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-full sm:w-44">
            <Select value={activeIteration} onValueChange={setActiveIteration}>
              <SelectTrigger>
                <SelectValue placeholder="Iteration" />
              </SelectTrigger>
              <SelectContent>
                {iterationValues.map((iteration) => (
                  <SelectItem key={iteration} value={String(iteration)}>
                    Iteration {iteration}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            </div>
          </div>
        </div>
        {columnsForIteration.length === 0 ? (
          <div className="rounded-md border border-gray-100 bg-gray-50 p-6 text-center text-sm text-gray-400">
            No generated columns recorded for this iteration.
          </div>
        ) : (
          <div className="grid gap-3 xl:grid-cols-2">
            {columnsForIteration.map((column) => (
              <ColumnPatternCard
                key={column.column_id}
                problem={column.problem}
                blockLabel={column.block_label}
                selectedItems={column.selected_items}
                allItems={column.all_items}
                usedCapacity={column.problem === 'GAP' ? column.resource_used : column.demand_used}
                totalCapacity={column.problem === 'GAP' ? column.resource_capacity : column.facility_capacity}
                cost={column.cost}
                reducedCost={column.reduced_cost}
                fixedCost={column.problem === 'CFLP' ? column.fixed_cost : undefined}
                assignmentCost={column.problem === 'CFLP' ? column.assignment_cost : undefined}
                facilityOpen={column.problem === 'CFLP' ? column.facility_open : undefined}
              />
            ))}
          </div>
        )}
      </section>

      <section className="min-h-[380px]">
        <ColgenChart events={nodeIterations} />
      </section>

      <section className="rounded-md border border-gray-100 bg-gray-50 p-4">
        <div className="mb-1 text-sm font-semibold text-gray-800">Convergence explanation</div>
        <p className="text-sm leading-6 text-gray-600">
          DB tracks the dual bound produced by column generation, MLP is the restricted master LP value, and PB is the incumbent primal bound when one exists. In Branch-and-Price this convergence happens separately at each B&B node, so this panel shows one selected node at a time and defaults to the root node.
        </p>
      </section>
    </div>
  )
}

function MetricCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-md border border-gray-200 bg-white p-3 shadow-sm">
      <div className="text-xs font-medium text-gray-500">{label}</div>
      <div className="mt-1 min-h-6 text-sm font-semibold text-gray-900">{value}</div>
      {sub && <div className="mt-1 text-[11px] text-gray-400">{sub}</div>}
    </div>
  )
}
