"""
matrix_builder.py

Parses a CFLP .txt file and builds constraint/variable/nonzero structure
for visualization of Dantzig-Wolfe decompositions.

File format (toy example):
  Code  1
  Dimension   Fixed Cost    Capacity
     10            200         15
  Facility  Client  Transportation Cost   Demand
         1        1             101.0               1
         ...

Supports two decomposition modes:
  "facility" – subproblems are per-facility
  "client"   – subproblems are per-client
"""

from __future__ import annotations

from pathlib import Path
from typing import NamedTuple


class CFLPData(NamedTuple):
    facilities: list[int]
    clients: list[int]
    # fac_clients[i] = sorted list of clients served by facility i
    fac_clients: dict[int, list[int]]
    # cli_facs[j] = sorted list of facilities that can serve client j
    cli_facs: dict[int, list[int]]


def parse_cflp(path: str | Path) -> CFLPData:
    """Parse a CFLP .txt file. Returns structured data."""
    path = Path(path)
    lines = path.read_text().splitlines()

    fac_clients: dict[int, list[int]] = {}
    cli_facs: dict[int, list[int]] = {}

    in_data = False
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        # Detect data header line
        if stripped.startswith("Facility") and "Client" in stripped:
            in_data = True
            continue
        if not in_data:
            continue
        # Parse data rows: facility  client  cost  demand
        parts = stripped.split()
        if len(parts) < 4:
            continue
        try:
            fac = int(parts[0])
            cli = int(parts[1])
        except ValueError:
            continue

        if fac not in fac_clients:
            fac_clients[fac] = []
        if cli not in fac_clients[fac]:
            fac_clients[fac].append(cli)

        if cli not in cli_facs:
            cli_facs[cli] = []
        if fac not in cli_facs[cli]:
            cli_facs[cli].append(fac)

    # Sort neighbour lists for deterministic ordering
    for fac in fac_clients:
        fac_clients[fac].sort()
    for cli in cli_facs:
        cli_facs[cli].sort()

    facilities = sorted(fac_clients.keys())
    clients = sorted(cli_facs.keys())

    return CFLPData(
        facilities=facilities,
        clients=clients,
        fac_clients=fac_clients,
        cli_facs=cli_facs,
    )


def parse_gap_json(path: str | Path) -> dict:
    """Parse a GAP JSON file and return the raw dict."""
    import json as _json
    return _json.loads(Path(path).read_text())


def build_matrix(path: str | Path, problem: str, decomp: str) -> dict:
    """
    Build the constraint-variable matrix structure for the given problem and decomposition.

    Returns a dict matching the MatrixData schema:
      problem, decomp, num_agents, num_tasks,
      constraints: list[dict], variables: list[dict], nonzeros: list[[row,col]]
    """
    if problem == "CFLP":
        data = parse_cflp(path)
        if decomp == "facility":
            return _build_facility_decomp(data.facilities, data.clients, data.fac_clients, data.cli_facs)
        elif decomp == "client":
            return _build_client_decomp(data.facilities, data.clients, data.fac_clients, data.cli_facs)
        else:
            raise ValueError(f"Unknown CFLP decomposition: {decomp!r}")
    elif problem == "GAP":
        data = parse_gap_json(path)
        machines = list(range(1, data["num_machines"] + 1))
        jobs     = list(range(1, data["num_jobs"]     + 1))
        if decomp == "machine":
            return _build_gap_machine_decomp(machines, jobs)
        elif decomp == "job":
            return _build_gap_job_decomp(machines, jobs)
        else:
            raise ValueError(f"Unknown GAP decomposition: {decomp!r}")
    else:
        raise ValueError(f"Unknown problem: {problem!r}")


def _build_facility_decomp(
    facilities: list[int],
    clients: list[int],
    fac_clients: dict[int, list[int]],
    cli_facs: dict[int, list[int]],
) -> dict:
    """
    Facility decomposition:
      Variables (ordered):
        y[i] for i in sorted(facilities)  → block=i, role="sub", kind="y"
        x[i,j] for i in facilities, j in fac_clients[i] (sorted by i then j)
                                           → block=i, role="sub", kind="x"

      Constraints (ordered):
        cap[i] for i in sorted(facilities) → block=i, role="sub", kind="capacity"
        assign[j] for j in sorted(clients) → block=None, role="master", kind="assignment"

      Nonzeros:
        cap[i]:    y[i] and x[i,j] for j in fac_clients[i]
        assign[j]: x[i,j] for i in cli_facs[j]
    """
    variables: list[dict] = []
    var_index: dict[str, int] = {}

    # y[i] variables
    for i in facilities:
        name = f"y[{i}]"
        var_index[name] = len(variables)
        variables.append({"name": name, "role": "sub", "block": i, "kind": "y"})

    # x[i,j] variables
    for i in facilities:
        for j in fac_clients[i]:
            name = f"x[{i},{j}]"
            var_index[name] = len(variables)
            variables.append({"name": name, "role": "sub", "block": i, "kind": "x"})

    constraints: list[dict] = []
    con_index: dict[str, int] = {}

    # cap[i] constraints
    for i in facilities:
        name = f"cap[{i}]"
        con_index[name] = len(constraints)
        constraints.append({"name": name, "role": "sub", "block": i, "kind": "capacity"})

    # assign[j] constraints
    for j in clients:
        name = f"assign[{j}]"
        con_index[name] = len(constraints)
        constraints.append({"name": name, "role": "master", "block": None, "kind": "assignment"})

    nonzeros: list[list[int]] = []

    # Nonzeros for cap[i] constraints
    for i in facilities:
        row = con_index[f"cap[{i}]"]
        # y[i]
        col = var_index[f"y[{i}]"]
        nonzeros.append([row, col])
        # x[i,j]
        for j in fac_clients[i]:
            col = var_index[f"x[{i},{j}]"]
            nonzeros.append([row, col])

    # Nonzeros for assign[j] constraints
    for j in clients:
        row = con_index[f"assign[{j}]"]
        for i in cli_facs[j]:
            col = var_index[f"x[{i},{j}]"]
            nonzeros.append([row, col])

    return {
        "problem": "CFLP",
        "decomp": "facility",
        "num_agents": len(facilities),
        "num_tasks": len(clients),
        "constraints": constraints,
        "variables": variables,
        "nonzeros": nonzeros,
    }


def _build_client_decomp(
    facilities: list[int],
    clients: list[int],
    fac_clients: dict[int, list[int]],
    cli_facs: dict[int, list[int]],
) -> dict:
    """
    Client decomposition:
      Variables (ordered):
        y[i] for i in sorted(facilities)   → block=None, role="master", kind="y"
        x[j,i] for j in clients, i in cli_facs[j] (sorted by j then i)
                                            → block=j, role="sub", kind="x"

      Constraints (ordered):
        assign[j] for j in sorted(clients)    → block=j, role="sub", kind="assignment"
        cap[i] for i in sorted(facilities)    → block=None, role="master", kind="capacity"

      Nonzeros:
        assign[j]: x[j,i] for i in cli_facs[j]
        cap[i]:    y[i] and x[j,i] for j in fac_clients[i]
    """
    variables: list[dict] = []
    var_index: dict[str, int] = {}

    # y[i] variables (master)
    for i in facilities:
        name = f"y[{i}]"
        var_index[name] = len(variables)
        variables.append({"name": name, "role": "master", "block": None, "kind": "y"})

    # x[j,i] variables (sub, keyed by client j)
    for j in clients:
        for i in cli_facs[j]:
            name = f"x[{j},{i}]"
            var_index[name] = len(variables)
            variables.append({"name": name, "role": "sub", "block": j, "kind": "x"})

    constraints: list[dict] = []
    con_index: dict[str, int] = {}

    # assign[j] constraints (sub)
    for j in clients:
        name = f"assign[{j}]"
        con_index[name] = len(constraints)
        constraints.append({"name": name, "role": "sub", "block": j, "kind": "assignment"})

    # cap[i] constraints (master)
    for i in facilities:
        name = f"cap[{i}]"
        con_index[name] = len(constraints)
        constraints.append({"name": name, "role": "master", "block": None, "kind": "capacity"})

    nonzeros: list[list[int]] = []

    # Nonzeros for assign[j] constraints
    for j in clients:
        row = con_index[f"assign[{j}]"]
        for i in cli_facs[j]:
            col = var_index[f"x[{j},{i}]"]
            nonzeros.append([row, col])

    # Nonzeros for cap[i] constraints
    for i in facilities:
        row = con_index[f"cap[{i}]"]
        # y[i]
        col = var_index[f"y[{i}]"]
        nonzeros.append([row, col])
        # x[j,i] for j in fac_clients[i]
        for j in fac_clients[i]:
            col = var_index[f"x[{j},{i}]"]
            nonzeros.append([row, col])

    return {
        "problem": "CFLP",
        "decomp": "client",
        "num_agents": len(facilities),
        "num_tasks": len(clients),
        "constraints": constraints,
        "variables": variables,
        "nonzeros": nonzeros,
    }


# ---------------------------------------------------------------------------
# GAP matrix builders (dense: all (machine, job) pairs are valid)
# ---------------------------------------------------------------------------


def _build_gap_machine_decomp(machines: list[int], jobs: list[int]) -> dict:
    """
    Machine decomposition (standard for GAP):
      Variables : x[i,j] for i in machines, j in jobs  → block=i, role="sub"
      Constraints: cap[i]    for i in machines           → block=i, role="sub"
                   assign[j] for j in jobs               → block=None, role="master"
    """
    variables: list[dict] = []
    var_index: dict[str, int] = {}

    for i in machines:
        for j in jobs:
            name = f"x[{i},{j}]"
            var_index[name] = len(variables)
            variables.append({"name": name, "role": "sub", "block": i, "kind": "x"})

    constraints: list[dict] = []
    con_index: dict[str, int] = {}

    for i in machines:
        name = f"cap[{i}]"
        con_index[name] = len(constraints)
        constraints.append({"name": name, "role": "sub", "block": i, "kind": "capacity"})

    for j in jobs:
        name = f"assign[{j}]"
        con_index[name] = len(constraints)
        constraints.append({"name": name, "role": "master", "block": None, "kind": "assignment"})

    nonzeros: list[list[int]] = []
    for i in machines:
        row = con_index[f"cap[{i}]"]
        for j in jobs:
            nonzeros.append([row, var_index[f"x[{i},{j}]"]])
    for j in jobs:
        row = con_index[f"assign[{j}]"]
        for i in machines:
            nonzeros.append([row, var_index[f"x[{i},{j}]"]])

    return {
        "problem": "GAP",
        "decomp": "machine",
        "num_agents": len(machines),
        "num_tasks": len(jobs),
        "constraints": constraints,
        "variables": variables,
        "nonzeros": nonzeros,
    }


def _build_gap_job_decomp(machines: list[int], jobs: list[int]) -> dict:
    """
    Job decomposition:
      Variables : x[j,i] for j in jobs, i in machines  → block=j, role="sub"
      Constraints: assign[j] for j in jobs              → block=j, role="sub"
                   cap[i]    for i in machines           → block=None, role="master"
    """
    variables: list[dict] = []
    var_index: dict[str, int] = {}

    for j in jobs:
        for i in machines:
            name = f"x[{j},{i}]"
            var_index[name] = len(variables)
            variables.append({"name": name, "role": "sub", "block": j, "kind": "x"})

    constraints: list[dict] = []
    con_index: dict[str, int] = {}

    for j in jobs:
        name = f"assign[{j}]"
        con_index[name] = len(constraints)
        constraints.append({"name": name, "role": "sub", "block": j, "kind": "assignment"})

    for i in machines:
        name = f"cap[{i}]"
        con_index[name] = len(constraints)
        constraints.append({"name": name, "role": "master", "block": None, "kind": "capacity"})

    nonzeros: list[list[int]] = []
    for j in jobs:
        row = con_index[f"assign[{j}]"]
        for i in machines:
            nonzeros.append([row, var_index[f"x[{j},{i}]"]])
    for i in machines:
        row = con_index[f"cap[{i}]"]
        for j in jobs:
            nonzeros.append([row, var_index[f"x[{j},{i}]"]])

    return {
        "problem": "GAP",
        "decomp": "job",
        "num_agents": len(machines),
        "num_tasks": len(jobs),
        "constraints": constraints,
        "variables": variables,
        "nonzeros": nonzeros,
    }
