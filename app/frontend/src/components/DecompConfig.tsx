import { useMemo } from 'react'
import type { MatrixData } from '@/types'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'
import { MASTER_COLOR, blockColor } from '@/lib/utils'

// ── Role helpers (mirrors FormulationView logic) ──────────────────────────────

type ConKind = 'assignment' | 'capacity'

function getRole(problem: string, decomp: string, kind: ConKind): 'master' | 'sub' {
  const assignmentIsMaster =
    (problem === 'CFLP' && decomp === 'facility') ||
    (problem === 'GAP' && decomp === 'machine')
  return kind === 'assignment'
    ? assignmentIsMaster ? 'master' : 'sub'
    : assignmentIsMaster ? 'sub' : 'master'
}

function decompForSubproblem(problem: string, subKind: ConKind): string {
  if (problem === 'CFLP') return subKind === 'capacity' ? 'facility' : 'client'
  return subKind === 'capacity' ? 'machine' : 'job'
}

function subLabel(problem: string, kind: ConKind): string {
  if (problem === 'CFLP')
    return kind === 'capacity' ? 'per facility · knapsack' : 'per client · trivial'
  return kind === 'capacity' ? 'per machine · knapsack' : 'per job · trivial'
}

function masterLabel(problem: string, kind: ConKind): string {
  if (problem === 'CFLP')
    return kind === 'assignment' ? 'linking over clients' : 'linking over facilities'
  return kind === 'assignment' ? 'linking over jobs' : 'linking over machines'
}

// ── Component ─────────────────────────────────────────────────────────────────

interface DecompConfigProps {
  problem: string | null     // "CFLP" | "GAP" | null
  decomp: string             // "facility"|"client"|"machine"|"job"
  onDecompChange: (d: string) => void
  matrixData: MatrixData | null
}

const CON_KINDS: ConKind[] = ['capacity', 'assignment']

const CON_LABELS: Record<ConKind, { short: string; desc: string }> = {
  capacity:   { short: 'Capacity',   desc: 'Resource / capacity constraint' },
  assignment: { short: 'Assignment', desc: 'Each task assigned exactly once' },
}

export default function DecompConfig({ problem, decomp, onDecompChange, matrixData }: DecompConfigProps) {
  const summary = useMemo(() => {
    if (!matrixData || !problem) return null
    const masterCons = matrixData.constraints.filter((c) => c.role === 'master').length
    const subCons    = matrixData.constraints.filter((c) => c.role === 'sub').length
    const blocks     = new Set(matrixData.constraints.filter((c) => c.block != null).map((c) => c.block))
    return { masterCons, subCons, numSub: blocks.size }
  }, [matrixData, problem])

  return (
    <Card>
      <CardHeader>
        <CardTitle>Decomposition</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {!problem ? (
          <p className="text-xs text-gray-400">Select a problem to configure decomposition.</p>
        ) : (
          <>
            {/* Constraint-role selector */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                Subproblem constraints
              </p>
              {CON_KINDS.map((kind) => {
                const role = getRole(problem, decomp, kind)
                const isSub = role === 'sub'
                const targetDecomp = decompForSubproblem(problem, kind)

                return (
                  <button
                    key={kind}
                    onClick={() => onDecompChange(targetDecomp)}
                    className={cn(
                      'w-full rounded-md border px-3 py-2.5 text-left transition-all',
                      isSub
                        ? 'border-blue-300 bg-blue-50 ring-1 ring-blue-300'
                        : 'border-gray-200 bg-white hover:border-gray-300',
                    )}
                  >
                    <div className="flex items-center gap-2">
                      {/* Radio dot */}
                      <span
                        className={cn(
                          'h-3.5 w-3.5 shrink-0 rounded-full border-2 transition-colors',
                          isSub ? 'border-blue-500 bg-blue-500' : 'border-gray-300 bg-white',
                        )}
                      />
                      <span className="flex-1 text-xs font-semibold text-gray-700">
                        {CON_LABELS[kind].short}
                      </span>
                      {/* Role badge */}
                      {isSub ? (
                        <span
                          className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide"
                          style={{ background: blockColor(0) + '22', color: blockColor(0) }}
                        >
                          Subproblem · {subLabel(problem, kind)}
                        </span>
                      ) : (
                        <span
                          className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide"
                          style={{ background: MASTER_COLOR + '22', color: MASTER_COLOR }}
                        >
                          Master · {masterLabel(problem, kind)}
                        </span>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Stats (only when matrix loaded) */}
            {summary && (
              <>
                <Separator />
                <table className="w-full text-xs">
                  <tbody>
                    <tr className="border-b border-gray-100">
                      <td className="py-1.5 text-gray-500"># subproblems</td>
                      <td className="py-1.5 text-right font-medium text-gray-800">{summary.numSub}</td>
                    </tr>
                    <tr className="border-b border-gray-100">
                      <td className="py-1.5 text-gray-500">Master constraints</td>
                      <td className="py-1.5 text-right font-medium text-gray-800">{summary.masterCons}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 text-gray-500">Sub constraints</td>
                      <td className="py-1.5 text-right font-medium text-gray-800">{summary.subCons}</td>
                    </tr>
                  </tbody>
                </table>
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
