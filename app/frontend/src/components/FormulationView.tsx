import { useEffect, useRef } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { cn } from '@/lib/utils'
import { MASTER_COLOR, blockColor } from '@/lib/utils'

// ── Problem definitions ──────────────────────────────────────────────────────

interface ConstraintDef {
  kind: 'capacity' | 'assignment'
  name: string
  latex: string
  indexLabel: string   // "∀ i ∈ I" etc. (plain text, shown next to math)
  subBlockLabel: string // when this is the subproblem, e.g. "block per facility · knapsack"
}

interface ProblemDef {
  name: string
  notation: string
  variables: string
  objectiveLatex: string
  constraints: ConstraintDef[]
  integralityLatex: string
}

const PROBLEMS: Record<string, ProblemDef> = {
  CFLP: {
    name: 'Capacitated Facility Location Problem',
    notation: 'I = facilities, J = clients, A ⊆ I×J = valid assignment pairs.',
    variables: 'y_i = 1 if facility i is opened.   x_{ij} = 1 if client j is served by facility i.',
    objectiveLatex:
      '\\min \\quad \\sum_{i \\in I} f_i\\, y_i \\;+\\; \\sum_{(i,j)\\in A} c_{ij}\\, x_{ij}',
    constraints: [
      {
        kind: 'capacity',
        name: 'Capacity',
        latex:
          '\\sum_{j:\\,(i,j)\\in A} d_j\\, x_{ij} \\;\\leq\\; Q_i\\, y_i',
        indexLabel: '∀ i ∈ I',
        subBlockLabel: 'block per facility · knapsack',
      },
      {
        kind: 'assignment',
        name: 'Assignment',
        latex: '\\sum_{i:\\,(i,j)\\in A} x_{ij} \\;=\\; 1',
        indexLabel: '∀ j ∈ J',
        subBlockLabel: 'block per client · trivial',
      },
    ],
    integralityLatex:
      'x_{ij} \\in \\{0,1\\}\\;\\forall(i,j)\\in A,\\quad y_i\\in\\{0,1\\}\\;\\forall i\\in I',
  },
  GAP: {
    name: 'Generalized Assignment Problem',
    notation: 'I = machines, J = jobs.',
    variables: 'x_{ij} = 1 if job j is assigned to machine i.',
    objectiveLatex:
      '\\min \\quad \\sum_{i \\in I}\\sum_{j \\in J} c_{ij}\\, x_{ij}',
    constraints: [
      {
        kind: 'assignment',
        name: 'Assignment',
        latex: '\\sum_{i \\in I} x_{ij} \\;=\\; 1',
        indexLabel: '∀ j ∈ J',
        subBlockLabel: 'block per job · trivial',
      },
      {
        kind: 'capacity',
        name: 'Capacity',
        latex: '\\sum_{j \\in J} a_{ij}\\, x_{ij} \\;\\leq\\; b_i',
        indexLabel: '∀ i ∈ I',
        subBlockLabel: 'block per machine · knapsack',
      },
    ],
    integralityLatex:
      'x_{ij} \\in \\{0,1\\}\\;\\forall i\\in I,\\, j\\in J',
  },
}

// ── Role logic ───────────────────────────────────────────────────────────────

// When assignment is master:  CFLP→facility, GAP→machine
// When capacity is master:    CFLP→client,   GAP→job
function getRole(
  problem: string,
  decomp: string,
  kind: 'assignment' | 'capacity',
): 'master' | 'sub' {
  const assignmentIsMaster =
    (problem === 'CFLP' && decomp === 'facility') ||
    (problem === 'GAP' && decomp === 'machine')
  return kind === 'assignment'
    ? assignmentIsMaster ? 'master' : 'sub'
    : assignmentIsMaster ? 'sub' : 'master'
}

function decompForMaster(problem: string, kind: 'assignment' | 'capacity'): string {
  if (problem === 'CFLP') return kind === 'assignment' ? 'facility' : 'client'
  return kind === 'assignment' ? 'machine' : 'job'
}

// ── Math rendering helper ────────────────────────────────────────────────────

function MathDisplay({ latex }: { latex: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!ref.current) return
    ref.current.innerHTML = katex.renderToString(latex, {
      displayMode: true,
      throwOnError: false,
    })
  }, [latex])
  return <div ref={ref} className="flex items-center justify-start" />
}

function MathInline({ latex }: { latex: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!ref.current) return
    ref.current.innerHTML = katex.renderToString(latex, {
      displayMode: false,
      throwOnError: false,
    })
  }, [latex])
  return <span ref={ref} />
}

// ── Role badge ───────────────────────────────────────────────────────────────

function RoleBadge({ role, subBlockLabel }: { role: 'master' | 'sub'; subBlockLabel: string }) {
  if (role === 'master') {
    return (
      <span
        className="ml-3 shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide"
        style={{ backgroundColor: MASTER_COLOR + '22', color: MASTER_COLOR }}
      >
        Master · linking
      </span>
    )
  }
  return (
    <span
      className="ml-3 shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide"
      style={{ backgroundColor: blockColor(0) + '22', color: blockColor(0) }}
    >
      Subproblem · {subBlockLabel}
    </span>
  )
}

// ── Main component ───────────────────────────────────────────────────────────

interface FormulationViewProps {
  problem: string       // "CFLP" | "GAP"
  decomp: string        // "facility"|"client"|"machine"|"job"
  onDecompChange: (d: string) => void
}

export default function FormulationView({ problem, decomp, onDecompChange }: FormulationViewProps) {
  const def = PROBLEMS[problem]
  if (!def) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-gray-400">
        Unknown problem: {problem}
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col gap-6 overflow-auto pr-2">
      {/* Header */}
      <div>
        <h2 className="text-base font-bold text-gray-900">{def.name}</h2>
        <p className="mt-1 text-xs text-gray-500">{def.notation}</p>
        <p className="text-xs text-gray-500">{def.variables}</p>
      </div>

      {/* Formulation box */}
      <div className="rounded-lg border border-gray-100 bg-gray-50 px-6 py-5 space-y-3">
        {/* Objective */}
        <div className="flex items-baseline gap-2">
          <span className="w-9 shrink-0 text-xs font-semibold text-gray-500">min</span>
          <MathInline latex={def.objectiveLatex.replace('\\min \\quad ', '')} />
        </div>

        {/* s.t. label */}
        <div className="text-xs font-semibold text-gray-500">subject to</div>

        {/* Constraint groups */}
        {def.constraints.map((con) => {
          const role = getRole(problem, decomp, con.kind)
          const targetDecomp = decompForMaster(problem, con.kind === 'assignment' ? 'capacity' : 'assignment')
          // Clicking makes the OTHER type master (i.e., this one becomes sub)
          // Actually: clicking a constraint selects it as SUBPROBLEM (what goes into blocks)
          // When you click "Capacity" it means "Capacity → Subproblem" → assignment is master
          const onSelect = () => {
            // Clicking a row marks it as the subproblem
            // → the OTHER constraint becomes master
            const newDecomp = decompForMaster(problem, con.kind === 'capacity' ? 'assignment' : 'capacity')
            onDecompChange(newDecomp)
          }

          const isSelected = role === 'sub'

          return (
            <button
              key={con.kind}
              onClick={onSelect}
              className={cn(
                'w-full rounded-md border px-4 py-3 text-left transition-all',
                'flex items-center gap-2 cursor-pointer',
                isSelected
                  ? 'border-blue-200 bg-blue-50/70 ring-1 ring-blue-300'
                  : 'border-transparent bg-white hover:border-gray-200 hover:bg-white',
              )}
            >
              {/* Constraint selector dot */}
              <span
                className={cn(
                  'mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full border-2',
                  isSelected ? 'border-blue-500 bg-blue-500' : 'border-gray-300 bg-white',
                )}
              />

              {/* Math + quantifier */}
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400 mr-1">
                  {con.name}
                </span>
                <MathInline latex={con.latex} />
                <span className="text-xs text-gray-400">{con.indexLabel}</span>
              </div>

              {/* Role badge */}
              <RoleBadge role={role} subBlockLabel={con.subBlockLabel} />
            </button>
          )
        })}

        {/* Integrality */}
        <div className="flex items-baseline gap-2 pt-1">
          <span className="w-9 shrink-0" />
          <MathInline latex={def.integralityLatex} />
        </div>
      </div>

      {/* Explanation */}
      <div className="rounded-md border border-amber-100 bg-amber-50 px-4 py-3 text-xs text-amber-800 space-y-1">
        <div className="font-semibold">Dantzig-Wolfe Decomposition</div>
        <p>
          Click a constraint group above to send it to the <strong>subproblem</strong>.
          The remaining constraints become the <strong>master</strong> (linking) problem.
          The master problem coordinates the subproblems via dual prices.
        </p>
        <p className="text-amber-600">
          Current: <strong className="text-amber-900">
            {def.constraints.find(c => getRole(problem, decomp, c.kind) === 'sub')?.name ?? '—'}
          </strong> → Subproblem ·{' '}
          <strong className="text-amber-900">
            {def.constraints.find(c => getRole(problem, decomp, c.kind) === 'master')?.name ?? '—'}
          </strong> → Master
        </p>
      </div>
    </div>
  )
}
