import type { InstanceInfo, MatrixData, WsEvent, SolverParams } from '@/types'
import type { DataProvider } from './provider'

// Vite sets BASE_URL from the `base` config option (e.g. '/aiscientist-coluna/' on GitHub Pages).
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')

/** "benchmark/CFLP/toy-example/toy_4f_10c_s42.txt" → "toy_4f_10c_s42" */
function demoKey(instancePath: string): string {
  const filename = instancePath.split('/').pop() ?? instancePath
  return filename.replace(/\.[^.]+$/, '')
}

/**
 * Demo data layout under public/demos/:
 *
 *   public/demos/
 *     index.json                       ← InstanceInfo[] with path = demo key (e.g. "gap_tiny")
 *     <demo-key>/
 *       matrix_<decomp>.json           ← MatrixData
 *       events_<decomp>_<solver>.jsonl ← one WsEvent JSON per line
 */
export class StaticDemoProvider implements DataProvider {
  async fetchInstances(): Promise<InstanceInfo[]> {
    const res = await fetch(`${BASE}/demos/index.json`)
    if (!res.ok) throw new Error('Demo index not found. Add public/demos/index.json to enable demo mode.')
    return res.json()
  }

  async fetchMatrix(instancePath: string, _problem: string, decomp: string): Promise<MatrixData> {
    const key = demoKey(instancePath)
    const res = await fetch(`${BASE}/demos/${key}/matrix_${decomp}.json`)
    if (!res.ok) throw new Error(`Demo matrix not found: demos/${key}/matrix_${decomp}.json`)
    return res.json()
  }

  async createExperiment(
    instancePath: string,
    _problem: string,
    decomp: string | null,
    _params: SolverParams,
    solverType: 'bnc' | 'bnp'
  ): Promise<string> {
    return `${demoKey(instancePath)}__${decomp ?? 'compact'}__${solverType}`
  }

  connectEvents(experimentId: string, onEvent: (ev: WsEvent) => void): () => void {
    const [key, decomp, solverType] = experimentId.split('__')
    const url = `${BASE}/demos/${key}/events_${decomp}_${solverType}.jsonl`

    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | null = null

    fetch(url)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Demo events not found: ${url}`)
        const text = await res.text()
        const lines = text.split('\n').filter((l) => l.trim())

        let i = 0
        const emit = () => {
          if (cancelled) return
          if (i >= lines.length) {
            onEvent({ type: 'done' })
            return
          }
          try {
            onEvent(JSON.parse(lines[i]) as WsEvent)
          } catch {
            // skip malformed lines
          }
          i++
          timer = setTimeout(emit, 50)
        }
        emit()
      })
      .catch((e: unknown) => {
        if (!cancelled) onEvent({ type: 'error', message: String(e) })
      })

    return () => {
      cancelled = true
      if (timer !== null) clearTimeout(timer)
    }
  }
}
