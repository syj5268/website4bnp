export interface InstanceInfo {
  label: string
  path: string
  problem: string   // "CFLP" | "GAP"
  group: string
  num_agents: number   // facilities (CFLP) | machines (GAP)
  num_tasks: number    // clients (CFLP) | jobs (GAP)
  num_pairs: number
}

export type ProblemType = 'GAP' | 'CFLP'

export interface MatrixConstraint {
  name: string
  role: 'master' | 'sub'
  block: number | null
  kind: 'capacity' | 'assignment'
}

export interface MatrixVariable {
  name: string
  role: 'master' | 'sub'
  block: number | null
  kind: 'x' | 'y'
}

export interface MatrixData {
  problem: string
  decomp: string
  num_agents: number
  num_tasks: number
  constraints: MatrixConstraint[]
  variables: MatrixVariable[]
  nonzeros: [number, number][]
}

export interface ColgenEvent {
  type: 'colgen'
  node: number
  iter: number
  cols: number
  cuts: number
  db: number | null
  mlp: number | null
  pb: number | null
}

export type CGIterationEvent = ColgenEvent

interface BaseColumnAddedEvent {
  type: 'column_added'
  problem: ProblemType
  iteration: number
  block_id: string
  block_label: string
  column_id: string
  selected_items: number[]
  all_items: number[]
  cost: number
  reduced_cost: number | null
}

export interface GAPColumnAddedEvent extends BaseColumnAddedEvent {
  problem: 'GAP'
  resource_used: number
  resource_capacity: number
}

export interface CFLPColumnAddedEvent extends BaseColumnAddedEvent {
  problem: 'CFLP'
  facility_open: boolean
  demand_used: number
  facility_capacity: number
  fixed_cost: number
  assignment_cost: number
}

export type ColumnAddedEvent = GAPColumnAddedEvent | CFLPColumnAddedEvent

export interface BbOpenEvent {
  type: 'bb_open'
  id: number
  parent: number | null
  depth: number
}

export interface BbCloseEvent {
  type: 'bb_close'
  id: number
  db: number | null
  pb: number | null
  iters?: number
  cols?: number
  cuts?: number
  status: 'optimal' | 'pruned' | 'infeasible' | 'branched'
}

export interface ResultEvent {
  type: 'result'
  status: string
  objective: number | null
  db: number | null
  pb: number | null
  gap: number | null
  runtime: number
  nodes: number
}

export interface SolverParams {
  maxnumnodes: number
  restmastipheur_timelimit: number
}

export type WsEvent =
  | { type: 'log'; text: string }
  | ColgenEvent
  | BbOpenEvent
  | BbCloseEvent
  | ResultEvent
  | { type: 'error'; message: string }
  | { type: 'done' }
