import type { InstanceInfo, MatrixData, WsEvent, SolverParams } from '@/types'
import { BackendProvider } from './BackendProvider'
import { StaticDemoProvider } from './StaticDemoProvider'

export interface DataProvider {
  fetchInstances(): Promise<InstanceInfo[]>
  fetchMatrix(instancePath: string, problem: string, decomp: string): Promise<MatrixData>
  createExperiment(
    instancePath: string,
    problem: string,
    decomp: string | null,
    params: SolverParams,
    solverType: 'bnc' | 'bnp'
  ): Promise<string>
  /** Returns a cleanup function that disconnects the event stream. */
  connectEvents(experimentId: string, onEvent: (ev: WsEvent) => void): () => void
}

export function getProvider(): DataProvider {
  return import.meta.env.VITE_DEMO_MODE === 'true'
    ? new StaticDemoProvider()
    : new BackendProvider()
}
