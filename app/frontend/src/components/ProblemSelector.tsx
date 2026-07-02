import { useMemo } from 'react'
import { Building2, Users, Link2, BookOpen } from 'lucide-react'
import type { InstanceInfo } from '@/types'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

interface ProblemSelectorProps {
  instances: InstanceInfo[]
  selected: InstanceInfo | null
  selectedProblem: string | null
  onSelect: (inst: InstanceInfo) => void
  onProblemSelect: (problem: string) => void
}

export default function ProblemSelector({
  instances,
  selected,
  selectedProblem,
  onSelect,
  onProblemSelect,
}: ProblemSelectorProps) {
  // Group by problem type (e.g. "CFLP", "GAP"), preserving order of first appearance
  const grouped = useMemo(() => {
    const map = new Map<string, InstanceInfo[]>()
    for (const inst of instances) {
      const arr = map.get(inst.problem) ?? []
      arr.push(inst)
      map.set(inst.problem, arr)
    }
    return Array.from(map.entries())
  }, [instances])

  return (
    <Card>
      <CardHeader>
        <CardTitle>Problem &amp; Instance</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {instances.length === 0 ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-md bg-gray-100" />
            ))}
            <p className="text-center text-xs text-gray-400">Loading instances…</p>
          </div>
        ) : (
          grouped.map(([problem, items]) => {
            const isProblemSelected = selectedProblem === problem
            return (
              <div key={problem} className="space-y-2">
                {/* Clickable problem group header */}
                <button
                  onClick={() => onProblemSelect(problem)}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors',
                    isProblemSelected
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-gray-500 hover:bg-gray-50 hover:text-gray-700',
                  )}
                >
                  <BookOpen className="h-3.5 w-3.5 shrink-0" />
                  <span className="text-xs font-bold uppercase tracking-wide">{problem}</span>
                  {isProblemSelected && (
                    <span className="ml-auto text-[10px] font-medium text-blue-500">
                      view formulation →
                    </span>
                  )}
                </button>

                {/* Instance list */}
                <div className="space-y-1.5 pl-2">
                  {items.map((inst) => {
                    const isSel = selected?.path === inst.path
                    return (
                      <button
                        key={inst.path}
                        onClick={() => onSelect(inst)}
                        className={cn(
                          'w-full rounded-md border p-2 text-left transition-all',
                          isSel
                            ? 'border-blue-500 bg-blue-50 ring-1 ring-blue-500'
                            : 'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50',
                        )}
                      >
                        <div className="mb-1 text-sm font-medium text-gray-800">{inst.label}</div>
                        <div className="flex flex-wrap gap-1">
                          <Badge variant="secondary" className="gap-1">
                            <Building2 className="h-3 w-3" /> {inst.num_agents}
                          </Badge>
                          <Badge variant="secondary" className="gap-1">
                            <Users className="h-3 w-3" /> {inst.num_tasks}
                          </Badge>
                          <Badge variant="secondary" className="gap-1">
                            <Link2 className="h-3 w-3" /> {inst.num_pairs}
                          </Badge>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })
        )}

        {selected && (
          <div className="rounded-md border border-blue-100 bg-blue-50/50 p-3">
            <div className="mb-2 text-xs font-semibold text-blue-900">Selected instance</div>
            <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-xs">
              <dt className="text-gray-500">Problem</dt>
              <dd className="text-right font-medium text-gray-800">{selected.problem}</dd>
              <dt className="text-gray-500">Agents</dt>
              <dd className="text-right font-medium text-gray-800">{selected.num_agents}</dd>
              <dt className="text-gray-500">Tasks</dt>
              <dd className="text-right font-medium text-gray-800">{selected.num_tasks}</dd>
              <dt className="text-gray-500">Pairs</dt>
              <dd className="text-right font-medium text-gray-800">{selected.num_pairs}</dd>
              <dt className="text-gray-500">Group</dt>
              <dd className="text-right font-medium text-gray-800">{selected.group}</dd>
            </dl>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
