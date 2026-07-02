import { Loader2, Play, Layers, CheckCircle2, XCircle, Circle } from 'lucide-react'
import type { InstanceInfo, SolverParams } from '@/types'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'

const IS_DEMO = import.meta.env.VITE_DEMO_MODE === 'true'

export type RunStatus = 'ready' | 'running' | 'done' | 'error'

interface ExperimentControlsProps {
  onRun: () => void
  onRunCompact: () => void
  running: boolean
  selected: InstanceInfo | null
  decomp: string
  params: SolverParams
  onParamsChange: (p: SolverParams) => void
  status: RunStatus
}

export default function ExperimentControls({
  onRun,
  onRunCompact,
  running,
  selected,
  decomp,
  params,
  onParamsChange,
  status,
}: ExperimentControlsProps) {
  const disabled = !selected || running

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          Solver Parameters
          {IS_DEMO && (
            <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
              Demo — fixed
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <div className="space-y-1">
            <Label htmlFor="maxnodes">Max B&amp;B Nodes</Label>
            <Input
              id="maxnodes"
              type="number"
              min={1}
              value={params.maxnumnodes}
              onChange={(e) =>
                onParamsChange({ ...params, maxnumnodes: Number(e.target.value) || 0 })
              }
              disabled={running || IS_DEMO}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="heurtl">Heuristic Time Limit (s)</Label>
            <Input
              id="heurtl"
              type="number"
              min={0}
              value={params.restmastipheur_timelimit}
              onChange={(e) =>
                onParamsChange({
                  ...params,
                  restmastipheur_timelimit: Number(e.target.value) || 0,
                })
              }
              disabled={running || IS_DEMO}
            />
          </div>
        </div>

        <Separator />

        <div className="space-y-2">
          <Button variant="outline" className="w-full" onClick={onRunCompact} disabled={disabled}>
            <Layers className="h-4 w-4" /> Run BnC (Gurobi)
          </Button>
          <Button className="w-full" onClick={onRun} disabled={disabled}>
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Run BnP
          </Button>
        </div>

        <div className="flex items-center justify-between rounded-md border border-gray-100 bg-gray-50 px-3 py-2">
          <span className="text-xs font-medium text-gray-500">Status</span>
          <StatusIndicator status={status} />
        </div>

        {selected && (
          <p className="text-center text-[11px] text-gray-400">
            {selected.label} · decomp: {decomp}
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function StatusIndicator({ status }: { status: RunStatus }) {
  const map = {
    ready: { icon: Circle, text: 'Ready', className: 'text-gray-500' },
    running: { icon: Loader2, text: 'Running…', className: 'text-blue-600' },
    done: { icon: CheckCircle2, text: 'Done', className: 'text-green-600' },
    error: { icon: XCircle, text: 'Error', className: 'text-red-600' },
  } as const
  const { icon: Icon, text, className } = map[status]
  return (
    <span className={cn('flex items-center gap-1.5 text-xs font-semibold', className)}>
      <Icon className={cn('h-3.5 w-3.5', status === 'running' && 'animate-spin')} />
      {text}
    </span>
  )
}
