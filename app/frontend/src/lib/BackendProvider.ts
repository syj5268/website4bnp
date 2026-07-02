import type { InstanceInfo, MatrixData, WsEvent, SolverParams } from '@/types'
import type { DataProvider } from './provider'

const BASE = '/api'

export class BackendProvider implements DataProvider {
  async fetchInstances(): Promise<InstanceInfo[]> {
    const res = await fetch(`${BASE}/instances`)
    if (!res.ok) throw new Error('Failed to fetch instances')
    return res.json()
  }

  async fetchMatrix(instancePath: string, problem: string, decomp: string): Promise<MatrixData> {
    const res = await fetch(`${BASE}/matrix`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ instance_path: instancePath, problem, decomp }),
    })
    if (!res.ok) throw new Error('Failed to fetch matrix')
    return res.json()
  }

  async createExperiment(
    instancePath: string,
    problem: string,
    decomp: string | null,
    params: SolverParams,
    solverType: 'bnc' | 'bnp'
  ): Promise<string> {
    const res = await fetch(`${BASE}/experiments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ instance_path: instancePath, problem, decomp, params, solver_type: solverType }),
    })
    if (!res.ok) throw new Error('Failed to create experiment')
    const data = await res.json()
    return data.id
  }

  connectEvents(experimentId: string, onEvent: (ev: WsEvent) => void): () => void {
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
    const ws = new WebSocket(`${proto}://${window.location.host}/ws/${experimentId}`)
    ws.onmessage = (msg) => {
      try {
        onEvent(JSON.parse(msg.data) as WsEvent)
      } catch {
        onEvent({ type: 'log', text: String(msg.data) })
      }
    }
    ws.onerror = () => onEvent({ type: 'error', message: 'WebSocket connection error.' })
    ws.onclose  = () => onEvent({ type: 'done' })
    return () => ws.close()
  }
}
