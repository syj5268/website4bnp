"""
log_parser.py

Parses Coluna.jl stdout lines into structured WebSocket events.

Primary mode (patched Coluna):
  BB_NODE_OPEN:{...}   – exact node open  event from StdoutJsonLogPrinter
  BB_NODE_CLOSE:{...}  – exact node close event from StdoutJsonFilePrinter

Legacy mode (unpatched Coluna, heuristic only):
  <st=N> <it=K> ...    – colgen iteration line (st = colgen stage, NOT B&B node)
  Parent detection uses a DFS-stack heuristic on the st counter.

Both modes:
  RESULT_JSON:{...}    – final solver result from the Julia script
"""

import json
import re
from typing import Any

_COLGEN_RE = re.compile(
    r"<st=\s*(\d+)>\s*"
    r"<it=\s*(\d+)>.*?"
    r"<cols=\s*(\d+)>\s*"
    r"(?:<cuts=\s*(\d+)>\s*)?.*?"
    r"<DB=\s*([^>]+)>\s*"
    r"<mlp=\s*([^>]+)>\s*"
    r"<PB=\s*([^>]+)>"
)

_RESULT_PREFIX   = "RESULT_JSON:"
_BB_OPEN_PREFIX  = "BB_NODE_OPEN:"
_BB_CLOSE_PREFIX = "BB_NODE_CLOSE:"
_OPTIMAL_BOUND_TOL = 1e-6


def _parse_float(s: str) -> float | None:
    s = s.strip()
    if s in ("Inf", "+Inf", "-Inf"):
        return None
    try:
        v = float(s)
        return None if not (-1e18 < v < 1e18) else v
    except ValueError:
        return None


def _bounds_match(left: float | None, right: float | None) -> bool:
    if left is None or right is None:
        return False
    scale = max(1.0, abs(left), abs(right))
    return abs(left - right) <= _OPTIMAL_BOUND_TOL * scale


class _NodeInfo:
    __slots__ = ("node_id", "parent", "depth", "iters", "db", "pb", "cols", "cuts")

    def __init__(self, node_id: int, parent: int | None, depth: int) -> None:
        self.node_id = node_id
        self.parent  = parent
        self.depth   = depth
        self.iters   = 0
        self.db: float | None = None
        self.pb: float | None = None
        self.cols    = 0
        self.cuts    = 0


class LogParser:
    """
    Stateful parser.

    Switches to exact mode on the first BB_NODE_OPEN line; until then it
    falls back to the DFS-stack heuristic on colgen <st=N> counters.
    """

    def __init__(self) -> None:
        self._exact_mode     = False
        self._cur_node_id    = 0          # exact: from BB_NODE_OPEN; legacy: from <st>

        # Legacy heuristic state (used only when _exact_mode is False)
        self._cur: _NodeInfo | None       = None
        self._stack: list[int]            = []
        self._nodes: dict[int, _NodeInfo] = {}

    # ── public API ────────────────────────────────────────────────────────────

    def parse_line(self, line: str) -> list[dict[str, Any]]:
        line = line.rstrip("\n")

        # ── Exact B&B open event ───────────────────────────────────────────────
        if line.startswith(_BB_OPEN_PREFIX):
            self._exact_mode = True
            try:
                data = json.loads(line[len(_BB_OPEN_PREFIX):])
                self._cur_node_id = data["node_id"]
                return [{
                    "type":   "bb_open",
                    "id":     data["node_id"],
                    "parent": data["parent_id"],   # null for root node
                    "depth":  data["depth"],
                }]
            except (json.JSONDecodeError, KeyError):
                return [{"type": "log", "text": line}]

        # ── Exact B&B close event ──────────────────────────────────────────────
        if line.startswith(_BB_CLOSE_PREFIX):
            try:
                data       = json.loads(line[len(_BB_CLOSE_PREFIX):])
                infeasible = data.get("infeasible", False)
                pruned     = data.get("pruned", False)
                local_db   = data.get("local_db")
                global_pb  = data.get("global_pb")
                # branched = node generated children (neither pruned nor infeasible)
                status = ("infeasible" if infeasible
                          else "optimal" if pruned and _bounds_match(local_db, global_pb)
                          else "pruned" if pruned
                          else "branched")
                return [{
                    "type":   "bb_close",
                    "id":     data["node_id"],
                    "db":     local_db,
                    "pb":     global_pb,
                    "status": status,
                }]
            except (json.JSONDecodeError, KeyError):
                return [{"type": "log", "text": line}]

        # ── Result JSON ────────────────────────────────────────────────────────
        if line.startswith(_RESULT_PREFIX):
            json_str = line[len(_RESULT_PREFIX):].strip()
            try:
                data = json.loads(json_str)
                return [{
                    "type":      "result",
                    "status":    data.get("status", "UNKNOWN"),
                    "objective": data.get("objective"),
                    "db":        data.get("db"),
                    "pb":        data.get("pb"),
                    "gap":       data.get("gap"),
                    "runtime":   data.get("runtime"),
                    "nodes":     data.get("nodes"),
                }]
            except json.JSONDecodeError:
                return [{"type": "log", "text": line}]

        # ── Colgen / BCP log line ──────────────────────────────────────────────
        m = _COLGEN_RE.search(line)
        if m:
            st   = int(m.group(1))
            it   = int(m.group(2))
            cols = int(m.group(3))
            cuts = int(m.group(4) or 0)
            db   = _parse_float(m.group(5))
            mlp  = _parse_float(m.group(6))
            pb   = _parse_float(m.group(7))

            events: list[dict[str, Any]] = []

            if not self._exact_mode:
                events.extend(self._legacy_track(st, db, pb, cols, cuts))

            events.append({
                "type":  "colgen",
                "node":  self._cur_node_id,
                "iter":  it,
                "cols":  cols,
                "cuts":  cuts,
                "db":    db,
                "mlp":   mlp,
                "pb":    pb,
            })
            return events

        # ── Fallback: raw log line ─────────────────────────────────────────────
        return [{"type": "log", "text": line}]

    def finalize(self, result_event: dict | None = None) -> list[dict[str, Any]]:
        """Close the last open node after the subprocess exits (legacy mode only)."""
        if self._exact_mode or self._cur is None:
            return []
        db = result_event.get("db") if result_event else None
        pb = result_event.get("pb") if result_event else None
        if db is not None:
            self._cur.db = db
        if pb is not None:
            self._cur.pb = pb
        status = "optimal" if (result_event and result_event.get("status") == "OPTIMAL") else "pruned"
        return [self._legacy_close(self._cur, status)]

    # ── legacy helpers ────────────────────────────────────────────────────────

    def _legacy_track(
        self, st: int, db: float | None, pb: float | None, cols: int, cuts: int
    ) -> list[dict[str, Any]]:
        """Heuristic B&B node tracking for unpatched Coluna (st = colgen stage)."""
        events: list[dict[str, Any]] = []

        if self._cur is None or st != self._cur.node_id:
            if self._cur is not None:
                close_status = ("optimal"
                                if pb is not None and db is not None and abs(pb - db) < 1e-6
                                else "pruned")
                events.append(self._legacy_close(self._cur, close_status))

            parent = self._legacy_infer_parent(st)
            depth  = self._legacy_infer_depth(parent)
            info   = _NodeInfo(st, parent, depth)
            self._nodes[st] = info
            self._cur        = info
            self._cur_node_id = st
            events.append({"type": "bb_open", "id": info.node_id, "parent": info.parent, "depth": info.depth})

        cur       = self._cur
        cur.iters += 1
        cur.cols  += cols
        cur.cuts  += cuts
        if db is not None:
            cur.db = db
        if pb is not None:
            cur.pb = pb

        return events

    def _legacy_infer_parent(self, new_st: int) -> int | None:
        if self._cur is None:
            return None
        cur_id = self._cur.node_id
        if new_st > cur_id:
            self._stack.append(cur_id)
            return cur_id
        else:
            while self._stack and self._stack[-1] >= new_st:
                self._stack.pop()
            return self._stack[-1] if self._stack else None

    def _legacy_infer_depth(self, parent_id: int | None) -> int:
        if parent_id is None:
            return 0
        parent = self._nodes.get(parent_id)
        return (parent.depth + 1) if parent else 1

    def _legacy_close(self, info: _NodeInfo, status: str) -> dict[str, Any]:
        return {
            "type":   "bb_close",
            "id":     info.node_id,
            "db":     info.db,
            "pb":     info.pb,
            "iters":  info.iters,
            "cols":   info.cols,
            "cuts":   info.cuts,
            "status": status,
        }
