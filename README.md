# DW Explorer — Branch-and-Price Teaching Tool

An interactive web tool for visualizing **Dantzig-Wolfe decomposition** and **Branch-and-Price** on two classic combinatorial optimization problems.

**[Live Demo →](https://syj5268.github.io/website4bnp/)**

---

## What It Does

DW Explorer lets you:

- Select a problem instance (CFLP or GAP)
- Choose a decomposition structure (which constraints become the master, which go to subproblems)
- Visualize the resulting constraint matrix with master/subproblem coloring
- Run a solver and watch the Branch-and-Bound tree grow in real time
- Trace column generation iterations across B&B nodes

---

## Problems

### Capacitated Facility Location Problem (CFLP)

Decide which facilities to open and assign clients to open facilities, minimizing total fixed + assignment cost, subject to capacity constraints.

Two decomposition choices:
- **Facility decomp** — each facility's capacity constraint becomes a subproblem (knapsack MILP). Assignment constraints are the master.
- **Client decomp** — each client's assignment constraint becomes a subproblem (trivial LP). Capacity constraints are the master.

### Generalized Assignment Problem (GAP)

Assign jobs to machines to minimize total cost, subject to machine capacity constraints and the requirement that each job is assigned to exactly one machine.

Two decomposition choices:
- **Machine decomp** — each machine's capacity constraint becomes a subproblem (knapsack MILP). Assignment constraints are the master.
- **Job decomp** — each job's assignment constraint becomes a subproblem (trivial LP). Capacity constraints are the master.

---

## Solvers

### Branch-and-Price (BnP) — via [Coluna.jl](https://github.com/atoptima/Coluna.jl)

Dantzig-Wolfe decomposition + column generation + branching.

- **Master LP** and **subproblem LPs/MILPs** are solved with **GLPK**
- Tree search and branching are handled by **Coluna.jl**'s `BranchCutAndPriceAlgorithm`
- Coluna is patched to emit `BB_NODE_OPEN` / `BB_NODE_CLOSE` JSON events to stdout, which the backend streams to the frontend in real time

### Branch-and-Bound with Cuts (BnC) — via Gurobi

Solves the compact (non-decomposed) MIP directly using **Gurobi**. Used as a reference solver to compare against BnP.

---

## About Coluna.jl

[Coluna.jl](https://github.com/atoptima/Coluna.jl) is an open-source Branch-Cut-and-Price framework written in Julia. It integrates with [JuMP](https://jump.dev/) and [BlockDecomposition.jl](https://github.com/atoptima/BlockDecomposition.jl) to let you express decomposable MIP models and solve them with column generation.

This project uses a **patched version of Coluna** (`Coluna.jl/` directory) that emits structured JSON events to stdout during the tree search, enabling real-time B&B tree visualization in the frontend.

---

## Live Demo

The live demo runs entirely in the browser with no backend — all solver results are pre-recorded.

**[https://syj5268.github.io/website4bnp/](https://syj5268.github.io/website4bnp/)**

Solver parameters are fixed in demo mode (the values used during recording).

---

## Local Setup

Running locally gives you a live backend: you can change solver parameters, run your own instances, and see results in real time.

### Prerequisites

- [Julia 1.9+](https://julialang.org/downloads/)
- [Gurobi](https://www.gurobi.com/) with a valid license (for BnC)
- Python 3.11+
- Node.js 18+

### 1. Install Julia dependencies

```bash
julia --project=. -e "using Pkg; Pkg.instantiate()"
```

### 2. Start the backend

```bash
cd app/backend
pip install -r requirements.txt
uvicorn main:app --reload
```

### 3. Start the frontend

```bash
cd app/frontend
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

---

## Re-recording Demo Data

If you add new instances or modify the solvers, re-record the static demo files:

```bash
# 1. Start the backend (see above)
# 2. Run the recording script
python scripts/record_demos.py
```

This runs every toy-example instance through BnC and BnP (both decompositions) and saves the results under `app/frontend/public/demos/`.

Then rebuild the demo:

```bash
cd app/frontend
VITE_DEMO_MODE=true npm run build
```
