import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Network, AlertTriangle } from 'lucide-react'
import type {
  InstanceInfo,
  MatrixData,
  ColgenEvent,
  BbOpenEvent,
  BbCloseEvent,
  ResultEvent,
  ProblemType,
  WsEvent,
  SolverParams,
} from '@/types'
import { getProvider } from '@/lib/provider'
import { cn } from '@/lib/utils'
import ProblemSelector from '@/components/ProblemSelector'
import DecompConfig from '@/components/DecompConfig'
import ExperimentControls, {
  type RunStatus,
} from '@/components/ExperimentControls'
import FormulationView from '@/components/FormulationView'
import MatrixView from '@/components/MatrixView'
import LogStream from '@/components/LogStream'
import ColumnGenerationPanel from '@/components/ColumnGenerationPanel'
import BranchTree from '@/components/BranchTree'
import ResultsPanel from '@/components/ResultsPanel'

type TabKey = 'formulation' | 'matrix' | 'log' | 'colgen' | 'bbtree' | 'results'
type BbNode = BbOpenEvent & { closeInfo?: BbCloseEvent }

// Default decomp per problem
const DEFAULT_DECOMP: Record<string, string> = {
  CFLP: 'facility',
  GAP:  'machine',
}

function isProblemType(problem: string | null): problem is ProblemType {
  return problem === 'GAP' || problem === 'CFLP'
}

const TABS: { key: TabKey; label: string }[] = [
  { key: 'formulation', label: 'Formulation' },
  { key: 'matrix',      label: 'Matrix' },
  { key: 'log',         label: 'Log' },
  { key: 'colgen',      label: 'ColGen' },
  { key: 'bbtree',      label: 'B&B Tree' },
  { key: 'results',     label: 'Results' },
]

export default function App() {
  const [instances, setInstances] = useState<InstanceInfo[]>([])
  const [selectedProblem, setSelectedProblem] = useState<string | null>(null)
  const [selected, setSelected]               = useState<InstanceInfo | null>(null)
  const [decomp, setDecomp]                   = useState<string>('facility')
  const [matrixData, setMatrixData]           = useState<MatrixData | null>(null)
  const [matrixLoading, setMatrixLoading]     = useState(false)
  const [activeTab, setActiveTab]             = useState<TabKey>('formulation')

  const [logs, setLogs]                       = useState<string[]>([])
  const [colgenEvents, setColgenEvents]       = useState<ColgenEvent[]>([])
  const [bbNodes, setBbNodes]                 = useState<BbNode[]>([])
  const [result, setResult]                   = useState<ResultEvent | null>(null)
  const [compactResult, setCompactResult]     = useState<ResultEvent | null>(null)

  const [running, setRunning]   = useState(false)
  const [status, setStatus]     = useState<RunStatus>('ready')
  const [expId, setExpId]       = useState<string | null>(null)
  const [error, setError]       = useState<string | null>(null)
  const [params, setParams]     = useState<SolverParams>(
    import.meta.env.VITE_DEMO_MODE === 'true'
      ? { maxnumnodes: 200, restmastipheur_timelimit: 60 }
      : { maxnumnodes: 100, restmastipheur_timelimit: 30 }
  )

  const provider       = useRef(getProvider())
  const cleanupRef     = useRef<(() => void) | null>(null)
  const compactModeRef = useRef(false)
  const prevProblemRef = useRef<string | null>(null)

  // Load instances on mount and auto-select the first one.
  useEffect(() => {
    provider.current.fetchInstances()
      .then((data) => {
        setInstances(data)
        if (data.length > 0) {
          const first = data[0]
          setSelectedProblem(first.problem)
          setSelected(first)
          setDecomp(DEFAULT_DECOMP[first.problem] ?? 'facility')
          setActiveTab('formulation')
        }
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }, [])

  // Handle problem selection (from group header click)
  const handleProblemSelect = useCallback((problem: string) => {
    if (problem !== selectedProblem) {
      setSelectedProblem(problem)
      setSelected(null)
      setMatrixData(null)
      setDecomp(DEFAULT_DECOMP[problem] ?? 'facility')
      prevProblemRef.current = problem
    }
    setActiveTab('formulation')
  }, [selectedProblem])

  // Handle instance selection
  const handleInstanceSelect = useCallback((inst: InstanceInfo) => {
    const problemChanged = inst.problem !== (selected?.problem ?? prevProblemRef.current)
    if (inst.problem !== selectedProblem) {
      setSelectedProblem(inst.problem)
      setDecomp(DEFAULT_DECOMP[inst.problem] ?? 'facility')
    }
    setSelected(inst)
    prevProblemRef.current = inst.problem
    setActiveTab(problemChanged ? 'formulation' : 'matrix')
  }, [selected, selectedProblem])

  // Fetch matrix whenever instance or decomp changes.
  useEffect(() => {
    if (!selected) {
      setMatrixData(null)
      return
    }
    let cancelled = false
    setMatrixLoading(true)
    provider.current.fetchMatrix(selected.path, selected.problem, decomp)
      .then((data) => { if (!cancelled) setMatrixData(data) })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)) })
      .finally(()  => { if (!cancelled) setMatrixLoading(false) })
    return () => { cancelled = true }
  }, [selected, decomp])

  // Handle decomp change (also callable from FormulationView)
  const handleDecompChange = useCallback((d: string) => {
    setDecomp(d)
    // Switch to matrix if instance already loaded
    if (selected) setActiveTab('matrix')
  }, [selected])

  // Disconnect event stream on unmount.
  useEffect(() => { return () => cleanupRef.current?.() }, [])

  const columnsGenerated = useMemo(
    () => colgenEvents.reduce((sum, e) => sum + (e.cols || 0), 0),
    [colgenEvents]
  )

  const activeProblem = isProblemType(selectedProblem) ? selectedProblem : null

  const handleEvent = useCallback((ev: WsEvent) => {
    switch (ev.type) {
      case 'log':     setLogs((p) => [...p, ev.text]); break
      case 'colgen':  setColgenEvents((p) => [...p, ev]); break
      case 'bb_open':
        setBbNodes((p) => (
          p.some((n) => n.id === ev.id)
            ? p.map((n) => (n.id === ev.id ? { ...n, ...ev } : n))
            : [...p, ev]
        ))
        break
      case 'bb_close':
        setBbNodes((p) => p.map((n) => (n.id === ev.id ? { ...n, closeInfo: ev } : n)))
        break
      case 'result':
        if (compactModeRef.current) setCompactResult(ev)
        else setResult(ev)
        break
      case 'error':
        setError(ev.message)
        setStatus('error')
        setRunning(false)
        break
      case 'done':
        setRunning(false)
        setStatus((s) => (s === 'error' ? 'error' : 'done'))
        break
    }
  }, [])

  const launch = useCallback(
    async (compact: boolean) => {
      if (!selected) return
      setError(null)
      compactModeRef.current = compact
      setLogs([])
      setColgenEvents([])
      setBbNodes([])
      if (compact) setCompactResult(null)
      else setResult(null)
      setRunning(true)
      setStatus('running')
      setActiveTab('log')
      try {
        const id = await provider.current.createExperiment(
          selected.path,
          selected.problem,
          compact ? null : decomp,
          params,
          compact ? 'bnc' : 'bnp'
        )
        setExpId(id)
        cleanupRef.current?.()
        cleanupRef.current = provider.current.connectEvents(id, handleEvent)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to start experiment.')
        setStatus('error')
        setRunning(false)
      }
    },
    [selected, decomp, params, handleEvent]
  )

  const handleRun        = useCallback(() => launch(false), [launch])
  const handleRunCompact = useCallback(() => launch(true),  [launch])

  // Determine which tabs are accessible
  const tabDisabled = (key: TabKey): boolean => {
    if (key === 'formulation') return !selectedProblem
    if (key === 'matrix')      return !selected
    return false
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-[1600px] items-center gap-3 px-6 py-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Network className="h-5 w-5" />
          </div>
          <div>
            <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight text-gray-900">
              DW Explorer — Branch-and-Price Teaching Tool
              {import.meta.env.VITE_DEMO_MODE === 'true' && (
                <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">
                  DEMO
                </span>
              )}
            </h1>
            <p className="text-xs text-gray-500">
              Interactive Dantzig-Wolfe decomposition · CFLP · GAP
            </p>
          </div>
          {expId && (
            <span className="ml-auto rounded-md bg-gray-100 px-2 py-1 font-mono text-xs text-gray-500">
              exp: {expId}
            </span>
          )}
        </div>
      </header>

      {error && (
        <div className="mx-auto max-w-[1600px] px-6 pt-4">
          <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
            <button className="ml-auto text-xs font-medium text-red-600 hover:underline" onClick={() => setError(null)}>
              dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main grid */}
      <main className="mx-auto grid max-w-[1600px] grid-cols-[20rem_1fr] gap-6 px-6 py-6">
        {/* Left column */}
        <div className="flex flex-col gap-4">
          <ProblemSelector
            instances={instances}
            selected={selected}
            selectedProblem={selectedProblem}
            onSelect={handleInstanceSelect}
            onProblemSelect={handleProblemSelect}
          />
          <DecompConfig
            problem={selectedProblem}
            decomp={decomp}
            onDecompChange={handleDecompChange}
            matrixData={matrixData}
          />
          <ExperimentControls
            onRun={handleRun}
            onRunCompact={handleRunCompact}
            running={running}
            selected={selected}
            decomp={decomp}
            params={params}
            onParamsChange={setParams}
            status={status}
          />
        </div>

        {/* Right / main content with tabs */}
        <div className="flex min-w-0 flex-col rounded-lg border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center gap-1 border-b border-gray-200 px-3 pt-2">
            {TABS.map((t) => {
              const disabled = tabDisabled(t.key)
              return (
                <button
                  key={t.key}
                  onClick={() => !disabled && setActiveTab(t.key)}
                  disabled={disabled}
                  className={cn(
                    'relative rounded-t-md px-4 py-2 text-sm font-medium transition-colors',
                    disabled
                      ? 'cursor-not-allowed text-gray-300'
                      : activeTab === t.key
                        ? 'text-blue-700'
                        : 'text-gray-500 hover:text-gray-800',
                  )}
                >
                  {t.label}
                  {activeTab === t.key && !disabled && (
                    <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-blue-600" />
                  )}
                  <TabBadge tab={t.key} colgen={colgenEvents.length} nodes={bbNodes.length} />
                </button>
              )
            })}
          </div>

          <div className="min-h-[560px] flex-1 p-4">
            {activeTab === 'formulation' && (
              selectedProblem ? (
                <FormulationView
                  problem={selectedProblem}
                  decomp={decomp}
                  onDecompChange={handleDecompChange}
                />
              ) : (
                <Placeholder text="Select a problem to view its formulation." />
              )
            )}
            {activeTab === 'matrix' && (
              matrixLoading ? <MatrixSkeleton /> :
              matrixData    ? <MatrixView data={matrixData} /> :
              <Placeholder text="Select an instance to view its constraint matrix." />
            )}
            {activeTab === 'log' && (
              <LogStream logs={logs} running={running} onClear={() => setLogs([])} />
            )}
            {activeTab === 'colgen' && (
              activeProblem ? (
                <ColumnGenerationPanel
                  problem={activeProblem}
                  iterations={colgenEvents}
                  shape={selected ? { numAgents: selected.num_agents, numTasks: selected.num_tasks } : null}
                />
              ) : (
                <Placeholder text="Select a GAP or CFLP instance to view column generation." />
              )
            )}
            {activeTab === 'bbtree' && <BranchTree nodes={bbNodes} />}
            {activeTab === 'results' && (
              <ResultsPanel
                result={result}
                compact_result={compactResult}
                columnsGenerated={columnsGenerated}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  )
}

function TabBadge({ tab, colgen, nodes }: { tab: TabKey; colgen: number; nodes: number }) {
  let count = 0
  if (tab === 'colgen') count = colgen
  if (tab === 'bbtree') count = nodes
  if (count === 0) return null
  return (
    <span className="ml-1.5 inline-flex items-center rounded-full bg-gray-100 px-1.5 text-[10px] font-semibold text-gray-600">
      {count}
    </span>
  )
}

function Placeholder({ text }: { text: string }) {
  return (
    <div className="flex h-full min-h-[400px] items-center justify-center text-center text-sm text-gray-400">
      {text}
    </div>
  )
}

function MatrixSkeleton() {
  return (
    <div className="space-y-3">
      <div className="h-6 w-64 animate-pulse rounded bg-gray-100" />
      <div className="grid grid-cols-8 gap-1">
        {Array.from({ length: 64 }).map((_, i) => (
          <div key={i} className="aspect-square animate-pulse rounded-sm bg-gray-100"
            style={{ animationDelay: `${(i % 8) * 40}ms` }} />
        ))}
      </div>
    </div>
  )
}
