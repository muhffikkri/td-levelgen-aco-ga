"""Nondominated Pareto archive for joint solutions."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Sequence

from .domain import Batch, Cell
from .nsga2 import crowding_distance, dominates
from .ga import waves_to_json


@dataclass
class Individual:
    path: tuple[Cell, ...]
    waves: tuple[tuple[Batch, ...], ...]
    objectives: tuple[float, float]
    diagnostics: dict[str, Any]
    feasible: bool
    generation: int = 0
    eval_index: int = -1

    @property
    def signature(self) -> tuple[Any, ...]:
        return (self.path, tuple((b.type, b.count) for wave in self.waves for b in wave))

    @property
    def f1(self) -> float:
        return float(self.objectives[0])

    @property
    def f2(self) -> float:
        return float(self.objectives[1])

    def to_json(self) -> dict[str, Any]:
        return {
            "path": [list(c) for c in self.path],
            "waves": waves_to_json(self.waves),
            "objectives": [self.f1, self.f2],
            "diagnostics": self.diagnostics,
            "feasible": self.feasible,
            "generation": self.generation,
            "eval_index": self.eval_index,
        }


class NondominatedArchive:
    def __init__(self, max_size: int = 200):
        self.max_size = int(max_size)
        self.items: list[Individual] = []
        self._signatures: set[tuple[Any, ...]] = set()

    def update(self, individuals: Sequence[Individual]) -> int:
        added = 0
        for ind in individuals:
            if not ind.feasible:
                continue
            if ind.signature in self._signatures:
                continue
            if any(dominates(existing, ind) for existing in self.items):
                continue
            self.items = [existing for existing in self.items if not dominates(ind, existing)]
            self._signatures = {existing.signature for existing in self.items}
            self.items.append(ind)
            self._signatures.add(ind.signature)
            added += 1
        if len(self.items) > self.max_size:
            self._truncate()
        return added

    def _truncate(self) -> None:
        # All items are mutually nondominated; keep the most crowded-diverse set.
        distances = crowding_distance(self.items)
        order = sorted(range(len(self.items)), key=lambda i: distances[i], reverse=True)
        self.items = [self.items[i] for i in order[: self.max_size]]
        self._signatures = {ind.signature for ind in self.items}

    def to_json(self) -> list[dict[str, Any]]:
        return [ind.to_json() for ind in self.items]

    def __len__(self) -> int:
        return len(self.items)
