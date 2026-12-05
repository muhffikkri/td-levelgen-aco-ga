"""Ant Colony Optimization for monotone-east orthogonal paths.

Pheromone is stored per grid cell.  An ant chooses a *pair move*
``(x, y) -> (x2, y) -> (x2, y2)`` or a final horizontal finish.  Candidate
moves are filtered by the completion-aware reachability DP in ``PathSpace``,
so every constructed action sequence can reach the Base.

Pheromone evaporation and deposit follow the confirmed decision that deposit
uses the nondominated paths in the Pareto archive (not only one best path).
"""

from __future__ import annotations

import math
import random
from collections import defaultdict
from typing import Any, Sequence

from .domain import Cell
from .path import PathSpace, path_cells, segment_cells, tower_dps, validate_path

EPS = 1e-12


class ACOPathBuilder:
    def __init__(
        self,
        space: PathSpace,
        config: dict[str, Any],
        rng: random.Random,
        alpha: float = 1.0,
        beta: float = 2.0,
        rho: float = 0.2,
        q: float = 1.0,
    ):
        self.space = space
        self.config = config
        self.rng = rng
        self.alpha = float(alpha)
        self.beta = float(beta)
        self.rho = float(rho)
        self.q = float(q)
        self.tau: dict[Cell, float] = defaultdict(lambda: 1.0)
        self._build_coverage()

    def _build_coverage(self) -> None:
        width = self.space.width
        height = self.space.height
        towers = []
        for tower in self.config["towers"]["layout"]:
            stats = self.config["towers"]["types"][tower["type"]]
            towers.append((tuple(tower["cell"]), float(stats["range"]), tower_dps(stats)))
        self.coverage = [[0.0] * width for _ in range(height)]
        for y in range(height):
            for x in range(width):
                cov = 0.0
                for (tx, ty), rng, dps in towers:
                    dx = x - tx
                    dy = y - ty
                    if (dx * dx + dy * dy) ** 0.5 <= rng + 1e-9:
                        cov += dps
                self.coverage[y][x] = cov

    def _segment_coverage(self, a: Cell, b: Cell) -> float:
        cells = segment_cells(a, b)
        if not cells:
            return 0.0
        return sum(self.coverage[y][x] for x, y in cells) / len(cells)

    def _pair_eta(self, x: int, y: int, x2: int, y2: int) -> float:
        horizontal = self._segment_coverage((x, y), (x2, y))
        vertical = self._segment_coverage((x2, y), (x2, y2))
        avg = 0.5 * (horizontal + vertical)
        progress = (x2 - x) / max(1, self.space.width - 1)
        return 0.05 + avg / (avg + 8.0) + 0.20 * progress

    def _finish_eta(self, x: int, y: int) -> float:
        avg = self._segment_coverage((x, y), self.space.base)
        return 0.05 + 0.5 * avg / (avg + 8.0)

    def _weights(self, options: Sequence[tuple[tuple[int, int] | None, float]]) -> list[float]:
        weights: list[float] = []
        for action, eta in options:
            if action is None:
                tau_value = self.tau[self.space.base]
            else:
                x2, y2 = action
                # Current row is encoded by the first waypoint of the pair.
                tau_value = self.tau.get((x2, self._current_y), 1.0) * self.tau[(x2, y2)]
            w = (max(tau_value, EPS) ** self.alpha) * (max(eta, EPS) ** self.beta)
            weights.append(w)
        return weights

    def construct_path(self) -> tuple[Cell, ...]:
        actions: list[tuple[int, int] | None] = []
        x, y = self.space.spawn
        pairs_left = self.space.max_pairs
        self._current_y = y
        for _ in range(self.space.max_pairs + 2):
            if (x, y) == self.space.base:
                break
            moves = self.space.candidate_moves(x, y, pairs_left)
            can_finish = self.space.finish_possible(x, y)
            options: list[tuple[tuple[int, int] | None, float]] = []
            self._current_y = y
            for x2, y2 in moves:
                options.append(((x2, y2), self._pair_eta(x, y, x2, y2)))
            if can_finish:
                options.append((None, self._finish_eta(x, y)))
            if not options:
                return self.space.canonical_path()
            weights = self._weights(options)
            total = sum(weights)
            if total <= 0:
                chosen = options[self.rng.randrange(len(options))][0]
            else:
                r = self.rng.random() * total
                acc = 0.0
                chosen = options[-1][0]
                for (action, _eta), w in zip(options, weights):
                    acc += w
                    if r <= acc:
                        chosen = action
                        break
            if chosen is None:
                actions.append(None)
                break
            x2, y2 = chosen
            actions.append((x2, y2))
            pairs_left -= 1
            x, y = x2, y2
        try:
            path = self.space.path_from_actions(actions)
            feasible, _errors, _info = validate_path(path, self.config, require_monotone_east=True)
            if feasible:
                return path
        except ValueError:
            pass
        return self.space.canonical_path()

    def construct_many(self, n: int) -> list[tuple[Cell, ...]]:
        seen: set[tuple[Cell, ...]] = set()
        out: list[tuple[Cell, ...]] = []
        attempts = 0
        while len(out) < n and attempts < n * 8:
            attempts += 1
            path = self.construct_path()
            if path in seen:
                continue
            seen.add(path)
            out.append(path)
        while len(out) < n:
            path = self.space.random_path(self.rng)
            if path not in seen:
                seen.add(path)
                out.append(path)
            else:
                out.append(path)
        return out

    def evaporate(self) -> None:
        for cell in list(self.tau.keys()):
            self.tau[cell] = max(0.05, (1.0 - self.rho) * self.tau[cell])

    def deposit(self, paths_and_weights: Sequence[tuple[Sequence[Cell], float]]) -> None:
        for path, weight in paths_and_weights:
            if weight <= 0:
                continue
            for cell in path_cells(path):
                self.tau[cell] += self.q * weight

    def update_pheromone(self, archive_items: Sequence[Any]) -> None:
        self.evaporate()
        if not archive_items:
            return
        f1_values = [float(ind.objectives[0]) for ind in archive_items]
        e_values = [max(1e-6, -float(ind.objectives[1])) for ind in archive_items]
        e_scale = max(10.0, max(e_values))
        f1_scale = 80.0
        deposits: list[tuple[Sequence[Cell], float]] = []
        for ind in archive_items:
            f1, f2 = float(ind.objectives[0]), float(ind.objectives[1])
            weight = 1.0 / (1.0 + f1 / f1_scale + max(0.0, -f2) / e_scale)
            deposits.append((ind.path, weight))
        self.deposit(deposits)
