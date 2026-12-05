"""Path geometry, validation, exposure and the monotone-east path space.

The path space is a temporary operational constraint (see
``configs/ASSUMPTIONS.md``): paths may only move east (x non-decreasing) while
allowing arbitrary vertical detours.  This makes the path graph a DAG and
guarantees that ACO can always complete a constructible path.
"""

from __future__ import annotations

import math
import random
from functools import lru_cache
from typing import Any, Iterable, Sequence

from .domain import Cell, PathInfo, segment_cells

EPS = 1e-9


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

    return (len(errors) == 0), errors, info


def position_at(info: PathInfo, distance: float) -> tuple[float, float]:
    if distance <= 0:
        x, y = info.waypoints[0]
        return float(x), float(y)
    if distance >= info.total_length:
        x, y = info.waypoints[-1]
        return float(x), float(y)
    # Small path lists: a linear scan is faster than binary search bookkeeping.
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


def tower_dps(tower_type: dict[str, Any]) -> float:
    return float(tower_type["damage"]) * float(tower_type["fire_rate"])


def exposure(path: Sequence[Cell], config: dict[str, Any], step: float | None = None) -> float:
    """Average DPS-weighted geometric coverage along the path.

    The value is normalised by path length: ``(1/L) * integral coverage ds``.
    Splash radius is deliberately ignored here (splash affects actual damage,
    not the geometric objective).  Midpoint sampling with a uniform step is
    used so the HTML and Python implementations agree exactly.
    """
    info = build_path_info(path)
    if info.total_length <= 0:
        return 0.0
    if step is None:
        step = float(config["objectives"]["exposure_sample_step"])
    n = max(1, int(math.ceil(info.total_length / step)))
    ds = info.total_length / n
    towers = []
    for tower in config["towers"]["layout"]:
        stats = config["towers"]["types"][tower["type"]]
        towers.append((tuple(tower["cell"]), float(stats["range"]), tower_dps(stats)))
    total = 0.0
    for i in range(n):
        px, py = position_at(info, (i + 0.5) * ds)
        cov = 0.0
        for (tx, ty), rng, dps in towers:
            dx = px - tx
            dy = py - ty
            if (dx * dx + dy * dy) ** 0.5 <= rng + EPS:
                cov += dps
        total += cov
    return total / n


def exposure_breakdown(path: Sequence[Cell], config: dict[str, Any], step: float | None = None) -> dict[str, Any]:
    info = build_path_info(path)
    value = exposure(path, config, step)
    towers = []
    for idx, tower in enumerate(config["towers"]["layout"]):
        stats = config["towers"]["types"][tower["type"]]
        towers.append(
            {
                "index": idx,
                "type": tower["type"],
                "cell": tower["cell"],
                "range": float(stats["range"]),
                "dps": tower_dps(stats),
            }
        )
    return {"exposure": value, "path_length": info.total_length, "towers": towers}


class PathSpace:
    """Monotone-east orthogonal path space with completion-aware moves."""

    def __init__(self, config: dict[str, Any]):
        self.config = config
        self.width = int(config["environment"]["grid"]["width"])
        self.height = int(config["environment"]["grid"]["height"])
        self.spawn: Cell = tuple(config["environment"]["spawn"])
        self.base: Cell = tuple(config["environment"]["base"])
        self.towers: set[Cell] = {tuple(t["cell"]) for t in config["towers"]["layout"]}
        self.k_min = int(config["path"]["k_min"])
        self.k_max = int(config["path"]["k_max"])
        self.max_pairs = max(0, self.k_max // 2)
        self.monotone_east = bool(config["path"].get("monotone_east", True))
        self._build_prefixes()

    # ------------------------------------------------------------------
    # O(1) segment clearance
    # ------------------------------------------------------------------
    def _build_prefixes(self) -> None:
        self.row_prefix = [[0] * (self.width + 1) for _ in range(self.height)]
        for y in range(self.height):
            for x in range(self.width):
                self.row_prefix[y][x + 1] = self.row_prefix[y][x] + (1 if (x, y) in self.towers else 0)
        self.col_prefix = [[0] * (self.height + 1) for _ in range(self.width)]
        for x in range(self.width):
            for y in range(self.height):
                self.col_prefix[x][y + 1] = self.col_prefix[x][y] + (1 if (x, y) in self.towers else 0)

    def h_clear(self, x1: int, x2: int, y: int) -> bool:
        if x1 > x2:
            x1, x2 = x2, x1
        if not (0 <= y < self.height and 0 <= x1 <= x2 < self.width):
            return False
        return self.row_prefix[y][x2 + 1] - self.row_prefix[y][x1] == 0

    def v_clear(self, x: int, y1: int, y2: int) -> bool:
        if y1 > y2:
            y1, y2 = y2, y1
        if not (0 <= x < self.width and 0 <= y1 <= y2 < self.height):
            return False
        return self.col_prefix[x][y2 + 1] - self.col_prefix[x][y1] == 0

    def _crosses_base(self, x: int, y_from: int, y_to: int) -> bool:
        bx, by = self.base
        if x != bx:
            return False
        # Leaving the base cell is only possible through an invalid continuation.
        if y_from == by and y_to != by:
            return True
        # Crossing the base row at the base column passes through the base.
        if (y_from - by) * (y_to - by) < 0:
            return True
        return False

    def pair_valid(self, x: int, y: int, x2: int, y2: int) -> bool:
        if x2 <= x or not (0 <= x2 < self.width) or not (0 <= y2 < self.height):
            return False
        if y2 == y:
            return False
        if not self.h_clear(x, x2, y):
            return False
        if not self.v_clear(x2, y, y2):
            return False
        if self._crosses_base(x2, y, y2):
            return False
        return True

    def finish_possible(self, x: int, y: int) -> bool:
        bx, by = self.base
        if (x, y) == (bx, by):
            return True
        if y != by:
            return False
        if x > bx:
            return False
        return self.h_clear(x, bx, by)

    @lru_cache(maxsize=None)
    def reachable(self, x: int, y: int, pairs_left: int) -> bool:
        if (x, y) == self.base:
            return True
        if self.finish_possible(x, y):
            return True
        if pairs_left <= 0:
            return False
        for x2 in range(x + 1, self.width):
            for y2 in range(self.height):
                if not self.pair_valid(x, y, x2, y2):
                    continue
                if self.reachable(x2, y2, pairs_left - 1):
                    return True
        return False

    def candidate_moves(self, x: int, y: int, pairs_left: int) -> list[tuple[int, int]]:
        moves: list[tuple[int, int]] = []
        if pairs_left <= 0:
            return moves
        for x2 in range(x + 1, self.width):
            for y2 in range(self.height):
                if not self.pair_valid(x, y, x2, y2):
                    continue
                if self.reachable(x2, y2, pairs_left - 1):
                    moves.append((x2, y2))
        return moves

    def path_from_actions(self, actions: Sequence[tuple[int, int] | None]) -> tuple[Cell, ...]:
        """``None`` in an action list denotes the final horizontal finish."""
        nodes: list[Cell] = [self.spawn]
        current = self.spawn
        for action in actions:
            if action is None:
                target = self.base
                if current[1] == target[1]:
                    if current != target:
                        nodes.append(target)
                    current = target
                else:
                    raise ValueError("finish action requires current row == base row")
                continue
            x2, y2 = action
            elbow = (x2, current[1])
            if elbow != nodes[-1]:
                nodes.append(elbow)
            corner = (x2, y2)
            if corner != nodes[-1]:
                nodes.append(corner)
            current = corner
        if current != self.base:
            if current[1] != self.base[1]:
                raise ValueError("action sequence does not reach base row")
            nodes.append(self.base)
        # Remove accidental consecutive duplicates.
        clean: list[Cell] = []
        for cell in nodes:
            if not clean or clean[-1] != cell:
                clean.append(cell)
        return tuple(clean)

    def random_path(self, rng: random.Random, max_attempts: int = 80) -> tuple[Cell, ...]:
        for _ in range(max_attempts):
            actions: list[tuple[int, int] | None] = []
            x, y = self.spawn
            pairs_left = self.max_pairs
            ok = True
            for _step in range(self.max_pairs + 2):
                if (x, y) == self.base:
                    break
                moves = self.candidate_moves(x, y, pairs_left)
                can_finish = self.finish_possible(x, y)
                if can_finish and (not moves or rng.random() < 0.38):
                    actions.append(None)
                    x, y = self.base
                    break
                if not moves:
                    ok = False
                    break
                x2, y2 = moves[rng.randrange(len(moves))]
                actions.append((x2, y2))
                x, y = x2, y2
                pairs_left -= 1
            if not ok:
                continue
            try:
                path = self.path_from_actions(actions)
            except ValueError:
                continue
            feasible, _errors, _info = validate_path(path, self.config, require_monotone_east=True)
            if feasible:
                return path
        return self.canonical_path()

    def canonical_path(self) -> tuple[Cell, ...]:
        path = self._canonical(self.spawn[0], self.spawn[1], self.max_pairs)
        if path is None:
            raise RuntimeError("no feasible path exists in the configured path space")
        return path

    def _canonical(self, x: int, y: int, pairs_left: int) -> tuple[Cell, ...] | None:
        """Return a canonical path fragment starting at ``(x, y)``."""
        if (x, y) == self.base:
            return (self.base,)
        if self.finish_possible(x, y):
            return ((x, y), self.base)
        if pairs_left <= 0:
            return None
        moves = self.candidate_moves(x, y, pairs_left)
        moves.sort(key=lambda m: (abs(m[1] - self.base[1]), -m[0]))
        for x2, y2 in moves:
            tail = self._canonical(x2, y2, pairs_left - 1)
            if tail is None:
                continue
            fragment: list[Cell] = [(x, y)]
            elbow = (x2, y)
            if elbow != fragment[-1]:
                fragment.append(elbow)
            corner = (x2, y2)
            if corner != fragment[-1]:
                fragment.append(corner)
            for cell in tail:
                if cell != fragment[-1]:
                    fragment.append(cell)
            return tuple(fragment)
        return None

    def all_paths_sample(self, rng: random.Random, n: int) -> list[tuple[Cell, ...]]:
        seen: set[tuple[Cell, ...]] = set()
        out: list[tuple[Cell, ...]] = []
        attempts = 0
        while len(out) < n and attempts < n * 10:
            attempts += 1
            path = self.random_path(rng)
            if path in seen:
                continue
            seen.add(path)
            out.append(path)
        return out
