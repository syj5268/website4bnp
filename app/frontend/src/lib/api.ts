import type { InstanceInfo, MatrixData } from '@/types'

const BASE = '/api'

export async function fetchInstances(): Promise<InstanceInfo[]> {
  const res = await fetch(`${BASE}/instances`)
  if (!res.ok) throw new Error('Failed to fetch instances')
  return res.json()
}

export async function fetchMatrix(instancePath: string, problem: string, decomp: string): Promise<MatrixData> {
  const res = await fetch(`${BASE}/matrix`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ instance_path: instancePath, problem, decomp })
  })
  if (!res.ok) throw new Error('Failed to fetch matrix')
  return res.json()
}

export async function createExperiment(
  instancePath: string,
  problem: string,
  decomp: string | null,
  params: { maxnumnodes: number; restmastipheur_timelimit: number },
  solverType: 'bnc' | 'bnp' = 'bnp'
): Promise<string> {
  const res = await fetch(`${BASE}/experiments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ instance_path: instancePath, problem, decomp, params, solver_type: solverType })
  })
  if (!res.ok) throw new Error('Failed to create experiment')
  const data = await res.json()
  return data.id
}
