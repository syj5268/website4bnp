import type { ProblemType } from '@/types'
import { cn, fmt } from '@/lib/utils'

interface ColumnPatternCardProps {
  problem: ProblemType
  blockLabel: string
  selectedItems: number[]
  allItems: number[]
  usedCapacity: number
  totalCapacity: number
  cost: number
  reducedCost?: number | null
  fixedCost?: number
  assignmentCost?: number
  facilityOpen?: boolean
}

export default function ColumnPatternCard({
  problem,
  blockLabel,
  selectedItems,
  allItems,
  usedCapacity,
  totalCapacity,
  cost,
  reducedCost,
  fixedCost,
  assignmentCost,
  facilityOpen,
}: ColumnPatternCardProps) {
  const selected = new Set(selectedItems)
  const itemLabel = problem === 'GAP' ? 'Jobs' : 'Clients'
  const capacityLabel = problem === 'GAP' ? 'Resource' : 'Demand'
  const title = problem === 'GAP'
    ? `${blockLabel} pattern`
    : `${blockLabel} service pattern`

  return (
    <div className="rounded-md border border-gray-200 bg-white p-3 shadow-sm">
      <div className="mb-2 flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-gray-900">{title}</div>
          {problem === 'CFLP' && (
            <div className="mt-0.5 text-xs text-gray-500">
              Facility status: {facilityOpen ? 'open' : 'closed'}
            </div>
          )}
        </div>
        <span
          className={cn(
            'rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold',
            reducedCost != null && reducedCost < 0
              ? 'bg-emerald-50 text-emerald-700'
              : 'bg-gray-100 text-gray-600',
          )}
        >
          rc {fmt(reducedCost, 2)}
        </span>
      </div>

      <div className="grid gap-1.5 text-xs text-gray-600 sm:grid-cols-2">
        <div>
          <span className="font-medium text-gray-700">{itemLabel}: </span>
          {selectedItems.length ? `{${selectedItems.join(', ')}}` : 'none'}
        </div>
        <div>
          <span className="font-medium text-gray-700">{capacityLabel}: </span>
          {fmt(usedCapacity, 0)} / {fmt(totalCapacity, 0)}
        </div>
        {problem === 'CFLP' && (
          <>
            <div>
              <span className="font-medium text-gray-700">Fixed cost: </span>
              {fmt(fixedCost, 0)}
            </div>
            <div>
              <span className="font-medium text-gray-700">Assignment cost: </span>
              {fmt(assignmentCost, 0)}
            </div>
          </>
        )}
        <div>
          <span className="font-medium text-gray-700">Cost: </span>
          {fmt(cost, 0)}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1">
        {allItems.map((item) => {
          const active = selected.has(item)
          return (
            <span
              key={item}
              title={`${problem === 'GAP' ? 'Job' : 'Client'} ${item}`}
              className={cn(
                'flex h-6 w-6 items-center justify-center rounded border text-[10px] font-semibold',
                active
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-gray-200 bg-gray-50 text-gray-400',
              )}
            >
              {item}
            </span>
          )
        })}
      </div>
    </div>
  )
}
