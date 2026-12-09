"""Budgeted evaluator with reproducible logging."""

from __future__ import annotations

from typing import Any, Sequence

from .archive import Individual
from .domain import Batch, Cell
from .ga import waves_to_json
from .objectives import compute_objectives
from .path import exposure, validate_path
from .simulator import simulate

INF = float("inf")


class BudgetExhausted(RuntimeError):
    pass


class ResearchEvaluator:
    def __init__(self, config: dict[str, Any], budget: int, method: str, seed: int):
        self.config = config
        self.budget = int(budget)
        self.method = method
        self.seed = int(seed)
        self.evaluations = 0
        self.feasible_evaluations = 0
        self._exposure_cache: dict[tuple[Cell, ...], float] = {}
        self.log: list[dict[str, Any]] = []

    def remaining(self) -> int:
        return max(0, self.budget - self.evaluations)

    def can_evaluate(self) -> bool:
        return self.evaluations < self.budget

    def _exposure(self, path: tuple[Cell, ...]) -> float:
        value = self._exposure_cache.get(path)
        if value is None:
            value = exposure(path, self.config)
            self._exposure_cache[path] = value
        return value

    def evaluate(
        self,
        path: Sequence[Cell],
        waves: Sequence[Sequence[Batch]],
        generation: int = 0,
    ) -> Individual:
        if not self.can_evaluate():
            raise BudgetExhausted("simulator evaluation budget exhausted")
        path_t = tuple((int(c[0]), int(c[1])) for c in path)
        waves_t = tuple(tuple(Batch(b.type, int(b.count)) for b in wave) for wave in waves)
        eval_index = self.evaluations
        self.evaluations += 1

        feasible, errors, info = validate_path(path_t, self.config)
        if not feasible:
            ind = Individual(
                path=path_t,
                waves=waves_t,
                objectives=(INF, INF),
                diagnostics={"validation_errors": errors},
                feasible=False,
                generation=generation,
                eval_index=eval_index,
            )
            self._log(ind, None, "infeasible_path")
            return ind

        self.feasible_evaluations += 1
        exp_value = self._exposure(path_t)
        sim = simulate(path_t, waves_t, self.config, seed=self.seed)
        obj = compute_objectives(path_t, sim, self.config, exposure_value=exp_value)
        diagnostics = {
            "base_hp_final": sim["base_hp_final"],
            "base_hp_target": sim["base_hp_target"],
            "spawned": sim["spawned"],
            "killed": sim["killed"],
            "leaked": sim["leaked"],
            "alive_at_end": sim["alive_at_end"],
            "unresolved": sim.get("unresolved", 0),
            "timed_out": sim.get("timed_out", False),
            "duration": sim["duration"],
            "end_reason": sim["end_reason"],
            "total_damage": sim["total_damage"],
            "path_length": sim["path_length"],
            "internal_waypoints": sim["internal_waypoints"],
            "waves_total": sim["waves_total"],
            "per_type": sim["per_type"],
            "tower_stats": sim["tower_stats"],
            "exposure": exp_value,
            "validation_errors": errors,
        }
        ind = Individual(
            path=path_t,
            waves=waves_t,
            objectives=(float(obj["f1"]), float(obj["f2"])),
            diagnostics=diagnostics,
            feasible=True,
            generation=generation,
            eval_index=eval_index,
        )
        self._log(ind, obj, sim["end_reason"])
        return ind

    def _log(self, ind: Individual, obj: dict[str, Any] | None, end_reason: str) -> None:
        self.log.append(
            {
                "eval": ind.eval_index,
                "generation": ind.generation,
                "method": self.method,
                "seed": self.seed,
                "feasible": ind.feasible,
                "f1": ind.f1,
                "f2": ind.f2,
                "exposure": None if obj is None else obj.get("exposure"),
                "base_hp_final": ind.diagnostics.get("base_hp_final"),
                "spawned": ind.diagnostics.get("spawned"),
                "killed": ind.diagnostics.get("killed"),
                "leaked": ind.diagnostics.get("leaked"),
                "waves_total": ind.diagnostics.get("waves_total"),
                "duration": ind.diagnostics.get("duration"),
                "end_reason": end_reason,
                "path_length": ind.diagnostics.get("path_length"),
                "internal_waypoints": ind.diagnostics.get("internal_waypoints"),
                "path": [list(c) for c in ind.path],
                "waves": waves_to_json(ind.waves),
            }
        )

    def feasibility_rate(self) -> float:
        if self.evaluations == 0:
            return 0.0
        return self.feasible_evaluations / self.evaluations
