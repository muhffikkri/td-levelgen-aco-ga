"""Path geometry, validation, exposure and the feasible pilot path space.

The pilot preset uses a general orthogonal waypoint graph (see
``configs/ASSUMPTIONS.md`` and ``spec/research-design.md``):

* a path is ``[S, W1, ..., WK, G]`` with ``1 <= K <= 12`` internal waypoints,
* every segment is axis-aligned and valid (stays on the grid, does not cross a
  tower cell and does not repeat a cell),
* the path must pass at least two unique cells inside the range of every tower;
  a single cell may satisfy the quota of several towers at once.

Paths are constructed from candidate waypoints rather than from a monotone
pair-move DAG.  The helpers below deliberately keep all geometry deterministic
so the Python reference, Node parity checks and the browser prototype agree.
"""

from __future__ import annotations

import math
import random
from collections import deque
from typing import Any, Iterable, Sequence

from .domain import Cell, PathInfo, segment_cells

EPS = 1e-9


# ---------------------------------------------------------------------------
# Basic geometry
# ---------------------------------------------------------------------------


def build_path_info(path: Sequence[Cell]) -> PathInfo:
    if len(path) < 2:
        raise ValueError("path needs at least two cells")
    segments: list[tuple[Cell, Cell, float]] = []
    cumulative: list[float] = [0.0]
    total = 0.0
    for a, b in zip(path, path[1:]):
        ax, ay = a
        bx, by = b
        if ax != bx and ay != by:
            raise ValueError(f"non-orthogonal segment {a}->{b}")
        length = float(abs(ax - bx) + abs(ay - by))
        if length <= 0:
            raise ValueError(f"zero-length segment at {a}")
        segments.append((a, b, length))
        total += length
        cumulative.append(total)
    waypoints = tuple((int(x), int(y)) for x, y in path)
    return PathInfo(
        waypoints=waypoints,
        segments=tuple(segments),
        cumulative=tuple(cumulative),
        total_length=total,
        internal_waypoints=max(0, len(waypoints) - 2),
    )


def path_cells(path: Sequence[Cell]) -> list[Cell]:
    if not path:
        return []
    cells = [path[0]]
    for a, b in zip(path, path[1:]):
        cells.extend(segment_cells(a, b)[1:])
    return cells


# ---------------------------------------------------------------------------
# Tower coverage (used by validation, ACO and exposure)
# ---------------------------------------------------------------------------


def tower_dps(tower_type: dict[str, Any]) -> float:
    return float(tower_type["damage"]) * float(tower_type["fire_rate"])


def tower_records(config: dict[str, Any]) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    for index, tower in enumerate(config["towers"]["layout"]):
        stats = config["towers"]["types"][tower["type"]]
        records.append(
            {
                "index": index,
                "id": tower.get("id", f"t{index + 1}"),
                "type": tower["type"],
                "cell": (int(tower["cell"][0]), int(tower["cell"][1])),
                "range": float(stats["range"]),
                "dps": tower_dps(stats),
            }
        )
    return records


def coverage_masks(config: dict[str, Any]) -> list[set[Cell]]:
    width = int(config["environment"]["grid"]["width"])
    height = int(config["environment"]["grid"]["height"])
    masks: list[set[Cell]] = []
    for tower in tower_records(config):
        tx, ty = tower["cell"]
        rng = tower["range"]
        mask: set[Cell] = set()
        for y in range(height):
            for x in range(width):
                dx = x - tx
                dy = y - ty
                if (dx * dx + dy * dy) ** 0.5 <= rng + EPS:
                    mask.add((x, y))
        masks.append(mask)
    return masks


def coverage_counts(cells: Iterable[Cell], config: dict[str, Any]) -> list[int]:
    unique = set(cells)
    counts = [0] * len(config["towers"]["layout"])
    for index, mask in enumerate(coverage_masks(config)):
        counts[index] = len(unique & mask)
    return counts


def coverage_quota(config: dict[str, Any]) -> int:
    return int(config.get("path", {}).get("coverage_min_cells_per_tower", 2))


def quota_satisfied(counts: Sequence[int], config: dict[str, Any]) -> bool:
    need = coverage_quota(config)
    return all(int(count) >= need for count in counts)


def coverage_details(path: Sequence[Cell], config: dict[str, Any]) -> list[dict[str, Any]]:
    cells = set(path_cells(path))
    details = []
    for record, mask in zip(tower_records(config), coverage_masks(config)):
        inside = sorted(cells & mask)
        details.append(
            {
                "index": record["index"],
                "id": record["id"],
                "type": record["type"],
                "cell": list(record["cell"]),
                "count": len(inside),
                "cells": [list(c) for c in inside],
            }
        )
    return details


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------


def validate_path(
    path: Sequence[Cell],
    config: dict[str, Any],
    require_monotone_east: bool = False,
) -> tuple[bool, list[str], PathInfo | None]:
    errors: list[str] = []
    try:
        info = build_path_info(path)
    except ValueError as exc:
        return False, [str(exc)], None

    width = int(config["environment"]["grid"]["width"])
    height = int(config["environment"]["grid"]["height"])
    spawn = tuple(config["environment"]["spawn"])
    base = tuple(config["environment"]["base"])
    tower_set = {tuple(t["cell"]) for t in config["towers"]["layout"]}
    k_min = int(config["path"]["k_min"])
    k_max = int(config["path"]["k_max"])

    if tuple(path[0]) != spawn:
        errors.append(f"path must start at spawn {spawn}, got {path[0]}")
    if tuple(path[-1]) != base:
        errors.append(f"path must end at base {base}, got {path[-1]}")
    if not (k_min <= info.internal_waypoints <= k_max):
        errors.append(
            f"internal waypoint count {info.internal_waypoints} outside [{k_min}, {k_max}]"
        )

    seen: set[Cell] = set()
    for idx, a in enumerate(path):
        if not (0 <= a[0] < width and 0 <= a[1] < height):
            errors.append(f"waypoint {idx} out of bounds: {a}")
        if a in tower_set:
            errors.append(f"waypoint {idx} lies on tower cell {a}")
        if a in seen:
            errors.append(f"path revisits cell {a}")
        seen.add(a)

    all_cells = path_cells(path)
    for cell in all_cells:
        if not (0 <= cell[0] < width and 0 <= cell[1] < height):
            errors.append(f"segment leaves grid at {cell}")
            break
        if cell in tower_set:
            errors.append(f"segment crosses tower cell {cell}")
            break

    seen_cells: set[Cell] = set()
    for idx, cell in enumerate(all_cells):
        if idx == 0:
            seen_cells.add(cell)
            continue
        if cell in seen_cells:
            errors.append(f"self-intersecting/overlapping path at {cell}")
            break
        seen_cells.add(cell)

    if require_monotone_east:
        xs = [c[0] for c in path]
        if any(b < a for a, b in zip(xs, xs[1:])):
            errors.append("path violates monotone-east policy")

    if info.internal_waypoints == 0 and len(path) != 2:
        errors.append("inconsistent internal waypoint count")

    # Confirmed coverage quota: two unique in-range cells per tower.  A cell
    # may satisfy the quota of several towers at the same time.
    need = coverage_quota(config)
    if need > 0 and not errors:
        counts = coverage_counts(all_cells, config)
        for record, count in zip(tower_records(config), counts):
            if count < need:
                errors.append(
                    f"tower {record['id']} ({record['type']}) covered by {count} path cell(s), "
                    f"needs at least {need}"
                )

    return (len(errors) == 0), errors, info


# ---------------------------------------------------------------------------
# Waypoint normalisation
# ---------------------------------------------------------------------------


def compress_waypoints(path: Sequence[Cell]) -> tuple[Cell, ...]:
    """Drop redundant collinear intermediate waypoints, keeping S and G."""
    points = [tuple((int(c[0]), int(c[1]))) for c in path]
    if len(points) <= 2:
        return tuple(points)
    out: list[Cell] = [points[0]]
    for i in range(1, len(points) - 1):
        a, b, c = out[-1], points[i], points[i + 1]
        d1 = (b[0] - a[0], b[1] - a[1])
        d2 = (c[0] - b[0], c[1] - b[1])
        cross = d1[0] * d2[1] - d1[1] * d2[0]
        dot = d1[0] * d2[0] + d1[1] * d2[1]
        if cross == 0 and dot > 0:
            continue
        out.append(b)
    out.append(points[-1])
    return tuple(out)


# ---------------------------------------------------------------------------
# Continuous geometry and the geometric exposure objective
# ---------------------------------------------------------------------------


def position_at(info: PathInfo, distance: float) -> tuple[float, float]:
    if distance <= 0:
        x, y = info.waypoints[0]
        return float(x), float(y)
    if distance >= info.total_length:
        x, y = info.waypoints[-1]
        return float(x), float(y)
    for (a, b, length), start in zip(info.segments, info.cumulative[:-1]):
        if distance <= start + length + EPS:
            t = (distance - start) / length
            ax, ay = a
            bx, by = b
            return ax + (bx - ax) * t, ay + (by - ay) * t
    x, y = info.waypoints[-1]
    return float(x), float(y)


def path_length(path: Sequence[Cell]) -> float:
    return build_path_info(path).total_length


def exposure(path: Sequence[Cell], config: dict[str, Any], step: float | None = None) -> float:
    """Mean DPS-weighted geometric coverage of unique path cells after Spawn.

    ``E = (1/L) * sum_s sum_q I[d_Euclidean(s, T_q) <= R_q] * DPS_q``

    ``s`` runs over the centre of every unique path cell after Spawn, ``L`` is
    the Manhattan path length (equal to the number of those cells for a
    non-repeating path).  Splash is deliberately ignored: exposure is a
    geometric potential, not combat damage.  ``step`` is accepted for backwards
    compatibility and ignored.
    """
    del step
    info = build_path_info(path)
    if info.total_length <= 0:
        return 0.0
    cells = path_cells(path)[1:]
    unique_cells: list[Cell] = []
    seen: set[Cell] = set()
    for cell in cells:
        if cell in seen:
            continue
        seen.add(cell)
        unique_cells.append(cell)
    towers = [(record["cell"], record["range"], record["dps"]) for record in tower_records(config)]
    total = 0.0
    for sx, sy in unique_cells:
        for (tx, ty), rng, dps in towers:
            dx = sx - tx
            dy = sy - ty
            if (dx * dx + dy * dy) ** 0.5 <= rng + EPS:
                total += dps
    return total / info.total_length


def exposure_breakdown(path: Sequence[Cell], config: dict[str, Any], step: float | None = None) -> dict[str, Any]:
    info = build_path_info(path)
    value = exposure(path, config, step)
    towers = []
    for record in tower_records(config):
        towers.append(
            {
                "index": record["index"],
                "type": record["type"],
                "cell": list(record["cell"]),
                "range": record["range"],
                "dps": record["dps"],
            }
        )
    return {"exposure": value, "path_length": info.total_length, "towers": towers}


# ---------------------------------------------------------------------------
# General orthogonal path space
# ---------------------------------------------------------------------------


class PathSpace:
    """General orthogonal waypoint space with coverage-quota completion."""

    def __init__(self, config: dict[str, Any]):
        self.config = config
        self.width = int(config["environment"]["grid"]["width"])
        self.height = int(config["environment"]["grid"]["height"])
        self.spawn: Cell = tuple(config["environment"]["spawn"])
        self.base: Cell = tuple(config["environment"]["base"])
        self.towers: set[Cell] = {tuple(t["cell"]) for t in config["towers"]["layout"]}
        self.k_min = int(config["path"]["k_min"])
        self.k_max = int(config["path"]["k_max"])
        self.need = coverage_quota(config)
        self.masks = coverage_masks(config)
        self._canonical_cache: tuple[Cell, ...] | None = None
        self._search_nodes = 0
        self._search_limit = 400_000

    # -- coverage bookkeeping -----------------------------------------
    def counts(self, cells: Iterable[Cell]) -> list[int]:
        unique = set(cells)
        return [len(unique & mask) for mask in self.masks]

    def counts_after(self, counts: Sequence[int], cells: Iterable[Cell]) -> list[int]:
        out = list(counts)
        for cell in set(cells):
            for index, mask in enumerate(self.masks):
                if cell in mask:
                    out[index] += 1
        return out

    def quota_ok(self, counts: Sequence[int]) -> bool:
        return all(int(count) >= self.need for count in counts)

    def _prune(self, counts: Sequence[int], visited: set[Cell]) -> bool:
        """Reject a state where a deficient tower can no longer reach quota."""
        blocked = self.towers | visited
        for index, count in enumerate(counts):
            if count >= self.need:
                continue
            potential = len(self.masks[index] - blocked)
            if count + potential < self.need:
                return True
        return False

    # -- geometry primitives ------------------------------------------
    def _segment_cells(self, a: Cell, b: Cell) -> list[Cell] | None:
        """Cells traversed by ``a -> b`` excluding ``a``, or ``None``."""
        if a == b:
            return None
        if a[0] != b[0] and a[1] != b[1]:
            return None
        try:
            cells = segment_cells(a, b)
        except ValueError:
            return None
        return cells[1:]

    def _move_cells(self, current: Cell, target: Cell, visited: set[Cell]) -> list[Cell] | None:
        cells = self._segment_cells(current, target)
        if cells is None:
            return None
        for cell in cells:
            if not (0 <= cell[0] < self.width and 0 <= cell[1] < self.height):
                return None
            if cell in self.towers:
                return None
            if cell in visited:
                return None
            # The Base is terminal: it may not be crossed and then left.
            if cell == self.base and target != self.base:
                return None
        return cells

    def waypoint_moves(self, current: Cell, visited: set[Cell]) -> list[Cell]:
        moves: list[Cell] = []
        for x in range(self.width):
            target = (x, current[1])
            if target != current and self._move_cells(current, target, visited) is not None:
                moves.append(target)
        for y in range(self.height):
            target = (current[0], y)
            if target != current and self._move_cells(current, target, visited) is not None:
                moves.append(target)
        return moves

    def _bfs_tail(self, current: Cell, visited: set[Cell]) -> list[Cell] | None:
        """Shortest cell path from ``current`` to Base, compressed to waypoints."""
        if current == self.base:
            return []
        blocked = self.towers | visited
        blocked.discard(current)
        blocked.discard(self.base)
        queue: deque[Cell] = deque([current])
        parent: dict[Cell, Cell | None] = {current: None}
        found = False
        while queue:
            cell = queue.popleft()
            if cell == self.base:
                found = True
                break
            x, y = cell
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nxt = (x + dx, y + dy)
                if nxt in parent:
                    continue
                if not (0 <= nxt[0] < self.width and 0 <= nxt[1] < self.height):
                    continue
                if nxt in blocked:
                    continue
                parent[nxt] = cell
                queue.append(nxt)
        if not found:
            return None
        cells: list[Cell] = []
        cursor: Cell | None = self.base
        while cursor is not None:
            cells.append(cursor)
            cursor = parent[cursor]
        cells.reverse()
        if cells[0] != current:
            return None
        # Compress collinear runs into turn waypoints; the Base stays terminal.
        waypoints: list[Cell] = [cells[0]]
        for i in range(1, len(cells) - 1):
            prev, here, nxt = cells[i - 1], cells[i], cells[i + 1]
            d1 = (here[0] - prev[0], here[1] - prev[1])
            d2 = (nxt[0] - here[0], nxt[1] - here[1])
            if d1 != d2:
                waypoints.append(here)
        waypoints.append(cells[-1])
        return waypoints[1:]

    def _finish(self, nodes: list[Cell], visited: set[Cell], counts: Sequence[int]) -> tuple[Cell, ...] | None:
        if not self.quota_ok(self.counts_after(counts, [self.base])):
            return None
        tail = self._bfs_tail(nodes[-1], visited)
        if tail is None:
            return None
        path = compress_waypoints(tuple(nodes + tail))
        ok, _errors, _info = validate_path(path, self.config)
        return path if ok else None

    # -- public helpers used by ACO -----------------------------------
    def segment(self, current: Cell, target: Cell, visited: set[Cell]) -> list[Cell] | None:
        return self._move_cells(current, target, visited)

    def finish_from(self, nodes: list[Cell], visited: set[Cell], counts: Sequence[int]) -> tuple[Cell, ...] | None:
        return self._finish(nodes, visited, counts)

    def prune_state(self, counts: Sequence[int], visited: set[Cell]) -> bool:
        return self._prune(counts, visited)

    def coverage_gain(self, counts: Sequence[int], cells: Iterable[Cell]) -> int:
        new_counts = self.counts_after(counts, cells)
        gain = 0
        for index, count in enumerate(counts):
            if count < self.need:
                gain += max(0, min(self.need, new_counts[index]) - count)
        return gain


    # -- random construction ------------------------------------------
    def random_path(self, rng: random.Random, max_attempts: int = 120) -> tuple[Cell, ...]:
        for _ in range(max_attempts):
            nodes: list[Cell] = [self.spawn]
            visited: set[Cell] = {self.spawn}
            counts = self.counts(visited)
            while True:
                internal = len(nodes) - 1
                if internal >= self.k_min and self.quota_ok(self.counts_after(counts, [self.base])):
                    if rng.random() < 0.45 or internal >= self.k_max:
                        finished = self._finish(nodes, visited, counts)
                        if finished is not None:
                            return finished
                if internal >= self.k_max:
                    break
                moves = self.waypoint_moves(nodes[-1], visited)
                if not moves:
                    finished = self._finish(nodes, visited, counts)
                    if finished is not None:
                        return finished
                    break
                scored = []
                for move in moves:
                    segment = self._move_cells(nodes[-1], move, visited)
                    assert segment is not None
                    new_counts = self.counts_after(counts, segment)
                    gain = 0
                    for index, count in enumerate(counts):
                        if count < self.need:
                            gain += max(0, min(self.need, new_counts[index]) - count)
                    dist = abs(move[0] - self.base[0]) + abs(move[1] - self.base[1])
                    scored.append((gain, dist, rng.random(), move, segment, new_counts))
                if not self.quota_ok(counts):
                    best_gain = max(item[0] for item in scored)
                    pool = [item for item in scored if item[0] == best_gain]
                    if best_gain == 0:
                        pool = scored
                    choice = pool[rng.randrange(len(pool))]
                else:
                    scored.sort(key=lambda item: (item[1], item[2]))
                    window = scored[: min(6, len(scored))]
                    choice = window[rng.randrange(len(window))]
                _gain, _dist, _r, move, segment, counts = choice
                nodes.append(move)
                visited.update(segment)
            # try once more at the end of the step budget
            finished = self._finish(nodes, visited, counts)
            if finished is not None:
                return finished
        return self.canonical_path()

    # -- deterministic construction -----------------------------------
    def canonical_path(self) -> tuple[Cell, ...]:
        if self._canonical_cache is not None:
            return self._canonical_cache
        self._search_nodes = 0
        result = self._search([self.spawn], {self.spawn}, self.counts({self.spawn}))
        if result is None:
            raise RuntimeError("no feasible path satisfies the coverage quota")
        self._canonical_cache = result
        return result

    def _search(
        self,
        nodes: list[Cell],
        visited: set[Cell],
        counts: Sequence[int],
    ) -> tuple[Cell, ...] | None:
        self._search_nodes += 1
        if self._search_nodes > self._search_limit:
            return None
        internal = len(nodes) - 1
        if internal >= self.k_min:
            finished = self._finish(nodes, visited, counts)
            if finished is not None:
                return finished
        if internal >= self.k_max:
            return None
        moves = self.waypoint_moves(nodes[-1], visited)
        if not moves:
            return None
        scored = []
        for move in moves:
            segment = self._move_cells(nodes[-1], move, visited)
            assert segment is not None
            new_counts = self.counts_after(counts, segment)
            if self._prune(new_counts, visited | set(segment)):
                continue
            gain = 0
            for index, count in enumerate(counts):
                if count < self.need:
                    gain += max(0, min(self.need, new_counts[index]) - count)
            dist = abs(move[0] - self.base[0]) + abs(move[1] - self.base[1])
            scored.append((gain, dist, move[1], move[0], move, segment, new_counts))
        scored.sort(key=lambda item: (-item[0], item[1], item[2], item[3]))
        for _gain, _dist, _y, _x, move, segment, new_counts in scored:
            result = self._search(
                nodes + [move],
                visited | set(segment),
                new_counts,
            )
            if result is not None:
                return result
        return None

    # -- sampling ------------------------------------------------------
    def all_paths_sample(self, rng: random.Random, n: int) -> list[tuple[Cell, ...]]:
        seen: set[tuple[Cell, ...]] = set()
        out: list[tuple[Cell, ...]] = []
        attempts = 0
        while len(out) < n and attempts < n * 20:
            attempts += 1
            path = self.random_path(rng)
            if path in seen:
                continue
            seen.add(path)
            out.append(path)
        return out
