#!/usr/bin/env python3
"""
record_demos.py

Runs every toy-example instance through the backend (BnC + BnP) and saves
the resulting events + matrix data into app/frontend/public/demos/ so that
StaticDemoProvider can serve them for the GitHub Pages demo.

Usage:
    # 1. Start the backend first:
    #    cd app/backend && uvicorn main:app --reload
    # 2. Then run this script:
    #    python scripts/record_demos.py

Output layout:
    app/frontend/public/demos/
      index.json                           ← InstanceInfo[]
      <demo_key>/
        matrix_<decomp>.json              ← MatrixData
        events_<decomp>_bnp.jsonl         ← WsEvent per line (BnP)
        events_compact_bnc.jsonl          ← WsEvent per line (BnC)
"""

from __future__ import annotations

import asyncio
import json
import sys
import time
from pathlib import Path

import httpx
import websockets

BASE_URL  = "http://localhost:8000"
WS_BASE   = "ws://localhost:8000"
DEMOS_DIR = Path(__file__).parent.parent / "app" / "frontend" / "public" / "demos"

# ---------------------------------------------------------------------------
# Instance catalogue
# ---------------------------------------------------------------------------

INSTANCES: list[dict] = [
    # CFLP
    {"path": "benchmark/CFLP/toy-example/toy_4f_10c_s42.txt",  "problem": "CFLP", "decomps": ["facility", "client"]},
    {"path": "benchmark/CFLP/toy-example/toy_5f_12c_s42.txt",  "problem": "CFLP", "decomps": ["facility", "client"]},
    {"path": "benchmark/CFLP/toy-example/toy_6f_14c_s42.txt",  "problem": "CFLP", "decomps": ["facility", "client"]},
    # GAP
    {"path": "benchmark/GAP/toy-example/toy_3m_8j_s42.json",   "problem": "GAP",  "decomps": ["machine", "job"]},
    {"path": "benchmark/GAP/toy-example/toy_4m_10j_s42.json",  "problem": "GAP",  "decomps": ["machine", "job"]},
    {"path": "benchmark/GAP/toy-example/toy_5m_12j_s42.json",  "problem": "GAP",  "decomps": ["machine", "job"]},
]

SOLVER_PARAMS = {"maxnumnodes": 200, "restmastipheur_timelimit": 60}


def demo_key(instance_path: str) -> str:
    """Convert instance path to a filesystem-safe demo key."""
    return Path(instance_path).stem  # e.g. "toy_4f_10c_s42"


# ---------------------------------------------------------------------------
# HTTP helpers (sync via httpx)
# ---------------------------------------------------------------------------

def fetch_instances(client: httpx.Client) -> list[dict]:
    r = client.get(f"{BASE_URL}/api/instances", timeout=10)
    r.raise_for_status()
    return r.json()


def fetch_matrix(client: httpx.Client, instance_path: str, problem: str, decomp: str) -> dict:
    r = client.post(
        f"{BASE_URL}/api/matrix",
        json={"instance_path": instance_path, "problem": problem, "decomp": decomp},
        timeout=30,
    )
    r.raise_for_status()
    return r.json()


def create_experiment(
    client: httpx.Client,
    instance_path: str,
    problem: str,
    decomp: str | None,
    solver_type: str,
) -> str:
    r = client.post(
        f"{BASE_URL}/api/experiments",
        json={
            "instance_path": instance_path,
            "problem": problem,
            "decomp": decomp,
            "solver_type": solver_type,
            "params": SOLVER_PARAMS,
        },
        timeout=15,
    )
    r.raise_for_status()
    return r.json()["id"]


# ---------------------------------------------------------------------------
# WebSocket event capture
# ---------------------------------------------------------------------------

async def capture_events(exp_id: str) -> list[dict]:
    """Connect to WS and collect all events until 'done'."""
    events: list[dict] = []
    uri = f"{WS_BASE}/ws/{exp_id}"
    async with websockets.connect(uri, max_size=None, open_timeout=30) as ws:
        async for msg in ws:
            ev = json.loads(msg)
            events.append(ev)
            # Print progress indicator
            t = ev.get("type", "")
            if t == "bb_open":
                print(f"    bb_open  node={ev['id']}", flush=True)
            elif t == "result":
                print(f"    result   status={ev.get('status')} obj={ev.get('objective')}", flush=True)
            elif t == "error":
                print(f"    ERROR: {ev.get('message')}", flush=True)
            elif t == "done":
                break
    return events


def save_jsonl(path: Path, events: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w") as f:
        for ev in events:
            f.write(json.dumps(ev) + "\n")
    print(f"    saved {len(events)} events → {path.relative_to(DEMOS_DIR.parent.parent.parent)}")


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

async def record_instance(client: httpx.Client, inst: dict) -> None:
    ipath   = inst["path"]
    problem = inst["problem"]
    decomps = inst["decomps"]
    key     = demo_key(ipath)

    print(f"\n{'='*60}")
    print(f"  {key}  ({problem})")
    print(f"{'='*60}")

    # ── BnC (compact MIP, no decomp) ────────────────────────────
    print(f"\n  [BnC]")
    exp_id = create_experiment(client, ipath, problem, None, "bnc")
    print(f"    experiment id: {exp_id}")
    events = await capture_events(exp_id)
    save_jsonl(DEMOS_DIR / key / "events_compact_bnc.jsonl", events)

    # ── BnP per decomp ─────────────────────────────────────────
    for decomp in decomps:
        print(f"\n  [BnP / {decomp}]")

        # Matrix
        try:
            matrix = fetch_matrix(client, ipath, problem, decomp)
            mpath = DEMOS_DIR / key / f"matrix_{decomp}.json"
            mpath.parent.mkdir(parents=True, exist_ok=True)
            mpath.write_text(json.dumps(matrix, indent=2))
            print(f"    saved matrix → {mpath.relative_to(DEMOS_DIR.parent.parent.parent)}")
        except Exception as e:
            print(f"    WARN: matrix failed — {e}")

        # Events
        exp_id = create_experiment(client, ipath, problem, decomp, "bnp")
        print(f"    experiment id: {exp_id}")
        events = await capture_events(exp_id)
        save_jsonl(DEMOS_DIR / key / f"events_{decomp}_bnp.jsonl", events)


async def main() -> None:
    print("Connecting to backend …")
    with httpx.Client() as client:
        # Verify backend is up
        try:
            instances_meta = fetch_instances(client)
        except Exception as e:
            print(f"ERROR: cannot reach backend at {BASE_URL} — {e}")
            print("Start the backend first:  cd app/backend && uvicorn main:app --reload")
            sys.exit(1)
        print(f"Backend OK — {len(instances_meta)} instances found")

        # Build index from backend response (authoritative metadata)
        index: list[dict] = list(instances_meta)  # already InstanceInfo-shaped

        # Record each instance
        for inst in INSTANCES:
            try:
                await record_instance(client, inst)
            except Exception as e:
                print(f"  FAILED {inst['path']}: {e}")

    # Write index.json
    DEMOS_DIR.mkdir(parents=True, exist_ok=True)
    index_path = DEMOS_DIR / "index.json"
    index_path.write_text(json.dumps(index, indent=2))
    print(f"\nWrote {index_path.relative_to(DEMOS_DIR.parent.parent.parent)}")
    print("\nDone! You can now build with VITE_DEMO_MODE=true for GitHub Pages.")


if __name__ == "__main__":
    asyncio.run(main())
