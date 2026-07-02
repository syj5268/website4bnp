"""
main.py

FastAPI backend for the Dantzig-Wolfe decomposition teaching tool.

Endpoints:
  GET  /api/instances
  POST /api/matrix
  POST /api/experiments
  GET  /api/experiments/{id}
  GET  /api/experiments/{id}/matrix
  WS   /ws/{id}
"""

from __future__ import annotations

import asyncio
import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from log_parser import LogParser
from matrix_builder import build_matrix, parse_cflp, parse_gap_json

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------

BACKEND_DIR = Path(__file__).parent
PROJECT_ROOT = BACKEND_DIR.parent.parent  # aiscientist-coluna/
BENCHMARKS_ROOT = PROJECT_ROOT / "benchmark"
EXPERIMENTS_DIR = BACKEND_DIR / "experiments"

EXPERIMENTS_DIR.mkdir(parents=True, exist_ok=True)

# ---------------------------------------------------------------------------
# FastAPI app
# ---------------------------------------------------------------------------

app = FastAPI(title="DW-Experiment API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------


class InstanceInfo(BaseModel):
    label: str
    path: str          # relative from PROJECT_ROOT
    problem: str       # "CFLP" | "GAP"
    group: str         # always "toy-example" for now
    num_agents: int    # facilities (CFLP) | machines (GAP)
    num_tasks: int     # clients  (CFLP) | jobs     (GAP)
    num_pairs: int     # valid (agent,task) pairs


class MatrixRequest(BaseModel):
    instance_path: str
    problem: str       # "CFLP" | "GAP"
    decomp: str        # CFLP: "facility"|"client"  GAP: "machine"|"job"


class MatrixData(BaseModel):
    decomp: str
    problem: str
    num_agents: int    # facilities | machines
    num_tasks: int     # clients   | jobs
    constraints: list[dict]
    variables: list[dict]
    nonzeros: list[list[int]]


class ExperimentParams(BaseModel):
    maxnumnodes: int = 100
    restmastipheur_timelimit: int = 30


class ExperimentRequest(BaseModel):
    instance_path: str
    problem: str                    # "CFLP" | "GAP"
    decomp: str | None = None       # CFLP: "facility"|"client"  GAP: "machine"|"job"  (ignored for bnc)
    solver_type: str = "bnp"        # "bnc" | "bnp"
    params: ExperimentParams = ExperimentParams()


class ExperimentInfo(BaseModel):
    id: str
    status: str   # "pending" | "running" | "done" | "error"
    config: dict
    result: dict | None = None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


_VALID_DECOMP = {
    "CFLP": {"facility", "client"},
    "GAP":  {"machine",  "job"},
}

_JULIA_SCRIPT = {
    ("CFLP", "bnc"): "benchmark/CFLP/cflp_model.jl",
    ("CFLP", "bnp"): "benchmark/CFLP/cflp_dw.jl",
    ("GAP",  "bnc"): "benchmark/GAP/gap_model.jl",
    ("GAP",  "bnp"): "benchmark/GAP/gap_dw.jl",
}


def _parse_cflp_instance(path: Path) -> InstanceInfo | None:
    try:
        data = parse_cflp(path)
        num_pairs = sum(len(v) for v in data.fac_clients.values())
        return InstanceInfo(
            label=path.stem,
            path=str(path.relative_to(PROJECT_ROOT)),
            problem="CFLP",
            group="toy-example",
            num_agents=len(data.facilities),
            num_tasks=len(data.clients),
            num_pairs=num_pairs,
        )
    except Exception:
        return None


def _parse_gap_instance(path: Path) -> InstanceInfo | None:
    try:
        data = parse_gap_json(path)
        return InstanceInfo(
            label=path.stem,
            path=str(path.relative_to(PROJECT_ROOT)),
            problem="GAP",
            group="toy-example",
            num_agents=data["num_machines"],
            num_tasks=data["num_jobs"],
            num_pairs=data["num_machines"] * data["num_jobs"],
        )
    except Exception:
        return None


def _exp_dir(exp_id: str) -> Path:
    return EXPERIMENTS_DIR / exp_id


def _read_json(path: Path) -> dict:
    return json.loads(path.read_text())


def _write_json(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, indent=2))


def _get_experiment(exp_id: str) -> ExperimentInfo:
    d = _exp_dir(exp_id)
    if not d.exists():
        raise HTTPException(status_code=404, detail=f"Experiment {exp_id!r} not found")
    config = _read_json(d / "config.json")
    status_data = _read_json(d / "status.json")
    result: dict | None = None
    result_path = d / "result.json"
    if result_path.exists():
        result = _read_json(result_path)
    return ExperimentInfo(
        id=exp_id,
        status=status_data["status"],
        config=config,
        result=result,
    )


# ---------------------------------------------------------------------------
# REST Endpoints
# ---------------------------------------------------------------------------


@app.get("/api/instances", response_model=list[InstanceInfo])
def list_instances() -> list[InstanceInfo]:
    """List toy-example instances for all supported problems (CFLP, GAP)."""
    instances: list[InstanceInfo] = []

    # CFLP — .txt files in toy-example/
    cflp_toy = BENCHMARKS_ROOT / "CFLP" / "toy-example"
    if cflp_toy.exists():
        for f in sorted(cflp_toy.glob("*.txt")):
            info = _parse_cflp_instance(f)
            if info:
                instances.append(info)

    # GAP — .json files in toy-example/
    gap_toy = BENCHMARKS_ROOT / "GAP" / "toy-example"
    if gap_toy.exists():
        for f in sorted(gap_toy.glob("*.json")):
            if f.name == "generate.jl":  # safety: skip non-data files
                continue
            info = _parse_gap_instance(f)
            if info:
                instances.append(info)

    return instances


@app.post("/api/matrix", response_model=MatrixData)
def get_matrix(req: MatrixRequest) -> MatrixData:
    """Build the constraint-variable matrix for a given instance and decomposition."""
    abs_path = PROJECT_ROOT / req.instance_path
    if not abs_path.exists():
        raise HTTPException(status_code=404, detail=f"Instance file not found: {req.instance_path}")
    valid = _VALID_DECOMP.get(req.problem)
    if valid is None:
        raise HTTPException(status_code=422, detail=f"Unknown problem: {req.problem}")
    if req.decomp not in valid:
        raise HTTPException(status_code=422, detail=f"decomp must be one of {sorted(valid)}")

    try:
        data = build_matrix(abs_path, req.problem, req.decomp)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    return MatrixData(**data)


@app.post("/api/experiments", status_code=201)
def create_experiment(req: ExperimentRequest) -> dict[str, str]:
    """Create a new experiment directory with config and return its id."""
    abs_path = PROJECT_ROOT / req.instance_path
    if not abs_path.exists():
        raise HTTPException(status_code=404, detail=f"Instance file not found: {req.instance_path}")
    if req.problem not in _VALID_DECOMP:
        raise HTTPException(status_code=422, detail=f"Unknown problem: {req.problem}")
    if req.solver_type not in ("bnc", "bnp"):
        raise HTTPException(status_code=422, detail="solver_type must be 'bnc' or 'bnp'")
    if req.solver_type == "bnp":
        valid = _VALID_DECOMP[req.problem]
        if req.decomp not in valid:
            raise HTTPException(status_code=422, detail=f"decomp must be one of {sorted(valid)}")

    exp_id = uuid.uuid4().hex[:8]
    d = _exp_dir(exp_id)
    d.mkdir(parents=True, exist_ok=True)

    config = {
        "instance_path": req.instance_path,
        "problem": req.problem,
        "decomp": req.decomp,
        "solver_type": req.solver_type,
        "params": req.params.model_dump(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    _write_json(d / "config.json", config)
    _write_json(d / "status.json", {"status": "pending"})

    return {"id": exp_id}


@app.get("/api/experiments/{exp_id}", response_model=ExperimentInfo)
def get_experiment(exp_id: str) -> ExperimentInfo:
    """Get experiment status and result."""
    return _get_experiment(exp_id)


@app.get("/api/experiments/{exp_id}/matrix", response_model=MatrixData)
def get_experiment_matrix(exp_id: str) -> MatrixData:
    """Get matrix data for an experiment's instance and decomp."""
    info = _get_experiment(exp_id)
    abs_path = PROJECT_ROOT / info.config["instance_path"]
    if not abs_path.exists():
        raise HTTPException(status_code=404, detail="Instance file not found")

    try:
        data = build_matrix(abs_path, info.config["decomp"])
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    return MatrixData(**data)


# ---------------------------------------------------------------------------
# WebSocket Endpoint
# ---------------------------------------------------------------------------


@app.websocket("/ws/{exp_id}")
async def ws_experiment(websocket: WebSocket, exp_id: str) -> None:
    """
    Stream experiment output as newline-separated JSON events.

    Events: log | colgen | bb_open | bb_close | result | error | done
    """
    await websocket.accept()

    d = _exp_dir(exp_id)
    if not d.exists():
        await websocket.send_text(json.dumps({"type": "error", "message": f"Experiment {exp_id!r} not found"}))
        await websocket.close()
        return

    try:
        config = _read_json(d / "config.json")
    except Exception as exc:
        await websocket.send_text(json.dumps({"type": "error", "message": f"Cannot read config: {exc}"}))
        await websocket.close()
        return

    # Mark as running
    _write_json(d / "status.json", {"status": "running"})

    instance_path: str = config["instance_path"]
    problem: str       = config.get("problem", "CFLP")
    decomp: str | None = config.get("decomp")
    solver_type: str   = config.get("solver_type", "bnp")

    abs_instance = str(PROJECT_ROOT / instance_path)
    script = _JULIA_SCRIPT[(problem, solver_type)]

    if solver_type == "bnc":
        julia_cmd = ["julia", "--project=.", script, abs_instance]
    else:
        julia_cmd = [
            "julia",
            "--project=.",
            script,
            abs_instance,
            decomp or "",
            str(config["params"]["maxnumnodes"]),
            str(config["params"]["restmastipheur_timelimit"]),
        ]

    parser = LogParser()
    result_event: dict | None = None
    final_status = "done"

    async def send_event(event: dict[str, Any]) -> None:
        await websocket.send_text(json.dumps(event))

    try:
        proc = await asyncio.create_subprocess_exec(
            *julia_cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,  # merge stderr into stdout
            cwd=str(PROJECT_ROOT),
        )

        assert proc.stdout is not None

        async for raw_line in proc.stdout:
            line = raw_line.decode("utf-8", errors="replace")
            events = parser.parse_line(line)
            for event in events:
                if event["type"] == "result":
                    result_event = event
                await send_event(event)

        await proc.wait()

        if proc.returncode != 0:
            final_status = "error"
            await send_event(
                {
                    "type": "error",
                    "message": f"Julia process exited with code {proc.returncode}",
                }
            )

        # Emit any remaining bb_close events
        close_events = parser.finalize(result_event)
        for event in close_events:
            await send_event(event)

    except FileNotFoundError:
        final_status = "error"
        await send_event(
            {
                "type": "error",
                "message": "julia executable not found. Make sure Julia is installed and on PATH.",
            }
        )
    except WebSocketDisconnect:
        # Client disconnected mid-stream; update status but don't try to send more
        _write_json(d / "status.json", {"status": "error"})
        return
    except Exception as exc:
        final_status = "error"
        try:
            await send_event({"type": "error", "message": str(exc)})
        except Exception:
            pass

    # Persist result
    if result_event is not None:
        _write_json(d / "result.json", result_event)

    # Update status
    _write_json(d / "status.json", {"status": final_status})

    # Send done marker
    try:
        await send_event({"type": "done"})
        await websocket.close()
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Entry point (for development)
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
