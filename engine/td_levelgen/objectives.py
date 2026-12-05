"""Objective evaluation for the two minimisation objectives.

``f1 = |base_hp_final - target_hp|``
``f2 = -E(path)`` where ``E`` is geometric, DPS-weighted exposure normalised
by path length.  Exposure is not combat damage; damage is reported separately
as a diagnostic by the simulator.
"""

from __future__ import annotations

from typing import Any, Sequence

from .domain import Batch, Cell
from .path import exposure, validate_path
from .simulator import simulate

INF = float("inf")


def compute_objectives(
    path: Sequence[Cell],
    sim_result: dict[str, Any],
    config: dict[str, Any],
    exposure_value: float | None = None,
) -> dict[str, Any]:
    if not sim_result.get("feasible", False):
        return {
            "feasible": False,
            "f1": INF,
            "f2": INF,
            "exposure": None,
            "base_hp_final": None,
        }
    if exposure_value is None:
        exposure_value = exposure(path, config)
    target = float(config["simulation"]["base_hp_target"])
    base_hp_final = float(sim_result["base_hp_final"])
    f1 = abs(base_hp_final - target)
    f2 = -float(exposure_value)
    return {
        "feasible": True,
        "f1": f1,
        "f2": f2,
        "exposure": float(exposure_value),
        "base_hp_final": base_hp_final,
        "target_hp": target,
    }


def evaluate_level(
    path: Sequence[Cell],
    waves: Sequence[Sequence[Batch]],
    config: dict[str, Any],
    seed: int = 0,
    record_trace: bool = False,
    exposure_value: float | None = None,
) -> dict[str, Any]:
    feasible, errors, _info = validate_path(path, config)
    if not feasible:
        return {
            "feasible": False,
            "validation_errors": errors,
            "objectives": {
                "feasible": False,
                "f1": INF,
                "f2": INF,
                "exposure": None,
                "base_hp_final": None,
            },
            "simulation": None,
            "path": [list(c) for c in path],
            "waves": [[b.to_json() for b in w] for w in waves],
        }
    sim = simulate(path, waves, config, seed=seed, record_trace=record_trace)
    obj = compute_objectives(path, sim, config, exposure_value=exposure_value)
    return {
        "feasible": bool(sim.get("feasible", False)),
        "validation_errors": errors,
        "objectives": obj,
        "simulation": sim,
        "path": [list(c) for c in path],
        "waves": [[b.to_json() for b in w] for w in waves],
    }
