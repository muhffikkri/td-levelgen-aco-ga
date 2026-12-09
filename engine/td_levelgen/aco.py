"""Ant Colony Optimization for the general orthogonal path space.

Pheromone is stored on directed *waypoint edges* ``(i, j)`` of the path
representation.  Each ant walks from Spawn to Base by repeatedly choosing a
valid orthogonal waypoint move.  The pilot parameters from
``spec/experiments.md`` are used:

* ``alpha = 1``, ``beta = 2``, ``rho = 0.2``, ``Q = 1``;
* heuristic ``eta(i, j) = 1 / (1 + d_Manhattan(j, G))``;
* initial pheromone ``tau_0 = 1``, clamped to ``[10^-6, 10]``;
* evaporation first, then every feasible nondominated archive path deposits
  ``Q / |A|`` on each waypoint edge it uses.

While the per-tower coverage quota is still incomplete, an ant restricts its
choices to moves that make the most quota progress; the pheromone/heuristic
roulette then acts inside that set.  Dead ends are rejected and reconstructed,
and a deterministic feasible path is used as the final fallback.
"""

from __future__ import annotations

import math
import random
from collections import defaultdict
from typing import Any, Sequence

from .domain import Cell
from .path import PathSpace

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
        research = config.get("research", {})
        self.tau_init = float(research.get("aco_tau_init", 1.0))
        self.tau_min = float(research.get("aco_tau_min", 1e-6))
        self.tau_max = float(research.get("aco_tau_max", 10.0))
        self.max_steps = int(research.get("aco_max_steps", 100))
        self.tau: dict[tuple[Cell, Cell], float] = defaultdict(lambda: self.tau_init)

    # -- heuristic -----------------------------------------------------
    def eta(self, target: Cell) -> float:
        distance = abs(target[0] - self.space.base[0]) + abs(target[1] - self.space.base[1])
        return 1.0 / (1.0 + float(distance))

    def _weights(self, current: Cell, moves: Sequence[Cell]) -> list[float]:
        weights: list[float] = []
        for move in moves:
            tau_value = max(self.tau_min, min(self.tau_max, self.tau[(current, move)]))
            weight = (tau_value ** self.alpha) * (self.eta(move) ** self.beta)
            weights.append(max(weight, EPS))
        return weights

    def _choose(self, current: Cell, moves: Sequence[Cell]) -> Cell:
        weights = self._weights(current, moves)
        total = sum(weights)
        if total <= 0:
            return moves[self.rng.randrange(len(moves))]
        r = self.rng.random() * total
        acc = 0.0
        for move, weight in zip(moves, weights):
            acc += weight
            if r <= acc:
                return move
        return moves[-1]

    # -- construction --------------------------------------------------
    def construct_path(self) -> tuple[Cell, ...]:
        for _attempt in range(max(1, self.max_steps)):
            path = self._construct_once()
            if path is not None:
                return path
        return self.space.canonical_path()

    def _construct_once(self) -> tuple[Cell, ...] | None:
        nodes: list[Cell] = [self.space.spawn]
        visited: set[Cell] = {self.space.spawn}
        counts = self.space.counts(visited)
        steps = 0
        while steps < self.max_steps:
            steps += 1
            current = nodes[-1]
            complete = self.space.quota_ok(self.space.counts_after(counts, [self.space.base]))
            if complete and (self.rng.random() < 0.4 or steps >= self.max_steps):
                finished = self.space.finish_from(nodes, visited, counts)
                if finished is not None:
                    return finished

            moves = self.space.waypoint_moves(current, visited)
            if not moves:
                finished = self.space.finish_from(nodes, visited, counts)
                return finished

            scored: list[tuple[Cell, list[Cell], list[int]]] = []
            for move in moves:
                segment = self.space.segment(current, move, visited)
                if segment is None:
                    continue
                new_counts = self.space.counts_after(counts, segment)
                if self.space.prune_state(new_counts, visited | set(segment)):
                    continue
                scored.append((move, segment, new_counts))
            if not scored:
                finished = self.space.finish_from(nodes, visited, counts)
                return finished

            if not self.space.quota_ok(counts):
                gains = [self.space.coverage_gain(counts, segment) for _m, segment, _c in scored]
                best_gain = max(gains)
                if best_gain > 0:
                    scored = [item for item, gain in zip(scored, gains) if gain == best_gain]
            move, segment, counts = self._pick(current, scored)
            nodes.append(move)
            visited.update(segment)

        finished = self.space.finish_from(nodes, visited, counts)
        return finished

    def _pick(
        self,
        current: Cell,
        scored: Sequence[tuple[Cell, list[Cell], list[int]]],
    ) -> tuple[Cell, list[Cell], list[int]]:
        moves = [item[0] for item in scored]
        chosen = self._choose(current, moves)
        for item in scored:
            if item[0] == chosen:
                return item
        return scored[-1]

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
        return out

    # -- pheromone -----------------------------------------------------
    def evaporate(self) -> None:
        for edge in list(self.tau.keys()):
            value = (1.0 - self.rho) * self.tau[edge]
            self.tau[edge] = max(self.tau_min, min(self.tau_max, value))

    def deposit(self, paths: Sequence[Sequence[Cell]], amount: float) -> None:
        if amount <= 0:
            return
        for path in paths:
            for a, b in zip(path, path[1:]):
                edge = (tuple(a), tuple(b))
                value = self.tau[edge] + amount
                self.tau[edge] = max(self.tau_min, min(self.tau_max, value))

    def update_pheromone(self, archive_items: Sequence[Any]) -> None:
        feasible = [ind for ind in archive_items if getattr(ind, "feasible", False)]
        self.evaporate()
        if not feasible:
            return
        amount = self.q / float(len(feasible))
        self.deposit([ind.path for ind in feasible], amount)
