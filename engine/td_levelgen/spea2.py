"""SPEA2 selection primitives (two minimisation objectives)."""

from __future__ import annotations

import math
import random
from typing import Any, Sequence

from .nsga2 import dominates

EPS = 1e-12


def _distance(a: Any, b: Any) -> float:
    dx = float(a.objectives[0]) - float(b.objectives[0])
    dy = float(a.objectives[1]) - float(b.objectives[1])
    return (dx * dx + dy * dy) ** 0.5


def spea2_fitness(population: Sequence[Any]) -> dict[int, float]:
    n = len(population)
    if n == 0:
        return {}
    strength = [0] * n
    raw = [0.0] * n
    for i in range(n):
        for j in range(n):
            if i == j:
                continue
            if dominates(population[i], population[j]):
                strength[i] += 1
    for j in range(n):
        raw[j] = float(sum(strength[i] for i in range(n) if i != j and dominates(population[i], population[j])))
    k = max(1, int(math.sqrt(n)))
    fitness: dict[int, float] = {}
    for i in range(n):
        dists = sorted(_distance(population[i], population[j]) for j in range(n) if j != i)
        sigma = dists[min(k - 1, len(dists) - 1)] if dists else 0.0
        density = 1.0 / (sigma + 2.0)
        fitness[id(population[i])] = raw[i] + density
    return fitness


def _truncate(archive: list[Any], size: int) -> list[Any]:
    archive = list(archive)
    while len(archive) > size:
        n = len(archive)
        if n <= 2:
            archive.pop()
            continue
        # Remove the solution with the smallest nearest-neighbour distance.
        best_idx = 0
        best_dist = float("inf")
        for i in range(n):
            nearest = min(_distance(archive[i], archive[j]) for j in range(n) if j != i)
            if nearest < best_dist - EPS:
                best_dist = nearest
                best_idx = i
        archive.pop(best_idx)
    return archive


def spea2_environmental_selection(population: Sequence[Any], size: int) -> list[Any]:
    if not population:
        return []
    fitness = spea2_fitness(population)
    raw_zero = [
        ind
        for ind in population
        if not any(dominates(other, ind) for other in population if other is not ind)
    ]
    archive = list(raw_zero)
    if len(archive) > size:
        return _truncate(archive, size)
    if len(archive) < size:
        remaining = [ind for ind in population if all(ind is not a for a in archive)]
        remaining.sort(key=lambda ind: fitness.get(id(ind), float("inf")))
        archive.extend(remaining[: size - len(archive)])
    return archive[:size]


def spea2_tournament(
    population: Sequence[Any],
    fitness: dict[int, float],
    rng: random.Random,
) -> Any:
    a = population[rng.randrange(len(population))]
    b = population[rng.randrange(len(population))]
    fa = fitness.get(id(a), float("inf"))
    fb = fitness.get(id(b), float("inf"))
    if fa < fb - EPS:
        return a
    if fb < fa - EPS:
        return b
    return a if rng.random() < 0.5 else b
