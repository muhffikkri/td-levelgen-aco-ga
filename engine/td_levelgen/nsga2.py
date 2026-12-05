"""NSGA-II selection primitives (two minimisation objectives)."""

from __future__ import annotations

import random
from typing import Any, Sequence

EPS = 1e-12


def objectives(ind: Any) -> tuple[float, float]:
    return float(ind.objectives[0]), float(ind.objectives[1])


def dominates(a: Any, b: Any, eps: float = EPS) -> bool:
    a1, a2 = objectives(a)
    b1, b2 = objectives(b)
    no_worse = a1 <= b1 + eps and a2 <= b2 + eps
    strictly_better = a1 < b1 - eps or a2 < b2 - eps
    return no_worse and strictly_better


def fast_nondominated_sort(population: Sequence[Any]) -> list[list[Any]]:
    """Return fronts in ascending dominance rank."""
    n = len(population)
    if n == 0:
        return []
    dominated: list[list[int]] = [[] for _ in range(n)]
    domination_count = [0] * n
    fronts: list[list[int]] = [[]]
    for i in range(n):
        for j in range(i + 1, n):
            if dominates(population[i], population[j]):
                dominated[i].append(j)
                domination_count[j] += 1
            elif dominates(population[j], population[i]):
                dominated[j].append(i)
                domination_count[i] += 1
    for i in range(n):
        if domination_count[i] == 0:
            fronts[0].append(i)
    current = 0
    while current < len(fronts) and fronts[current]:
        nxt: list[int] = []
        for i in fronts[current]:
            for j in dominated[i]:
                domination_count[j] -= 1
                if domination_count[j] == 0:
                    nxt.append(j)
        current += 1
        if nxt:
            fronts.append(nxt)
    return [[population[i] for i in front] for front in fronts if front]


def crowding_distance(front: Sequence[Any]) -> list[float]:
    n = len(front)
    if n == 0:
        return []
    distances = [0.0] * n
    if n <= 2:
        return [float("inf")] * n
    for obj_index in (0, 1):
        values = [objective_value(front[i], obj_index) for i in range(n)]
        order = sorted(range(n), key=lambda i: values[i])
        lo = values[order[0]]
        hi = values[order[-1]]
        span = hi - lo
        distances[order[0]] = float("inf")
        distances[order[-1]] = float("inf")
        if span <= EPS:
            continue
        for k in range(1, n - 1):
            distances[order[k]] += (values[order[k + 1]] - values[order[k - 1]]) / span
    return distances


def objective_value(ind: Any, index: int) -> float:
    return float(ind.objectives[index])


def assign_rank_crowding(population: Sequence[Any]) -> tuple[dict[int, int], dict[int, float]]:
    ranks: dict[int, int] = {}
    crowding: dict[int, float] = {}
    for rank, front in enumerate(fast_nondominated_sort(population)):
        dists = crowding_distance(front)
        for ind, dist in zip(front, dists):
            ranks[id(ind)] = rank
            crowding[id(ind)] = dist
    return ranks, crowding


def crowded_compare(a: Any, b: Any, ranks: dict[int, int], crowding: dict[int, float]) -> int:
    ra, rb = ranks.get(id(a), 10**9), ranks.get(id(b), 10**9)
    if ra != rb:
        return -1 if ra < rb else 1
    ca, cb = crowding.get(id(a), 0.0), crowding.get(id(b), 0.0)
    if ca != cb:
        return -1 if ca > cb else 1
    return 0


def tournament(
    population: Sequence[Any],
    ranks: dict[int, int],
    crowding: dict[int, float],
    rng: random.Random,
) -> Any:
    a = population[rng.randrange(len(population))]
    b = population[rng.randrange(len(population))]
    return a if crowded_compare(a, b, ranks, crowding) <= 0 else b


def environmental_selection(population: Sequence[Any], size: int) -> list[Any]:
    fronts = fast_nondominated_sort(population)
    selected: list[Any] = []
    for front in fronts:
        if len(selected) + len(front) <= size:
            selected.extend(front)
            continue
        distances = crowding_distance(front)
        order = sorted(range(len(front)), key=lambda i: distances[i], reverse=True)
        remaining = size - len(selected)
        selected.extend(front[i] for i in order[:remaining])
        break
    return selected
