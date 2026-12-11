"""Build the frozen pilot configuration, including a heatmap-derived tower layout.

Run from the repository root:

    python engine/scripts/build_frozen_config.py

The preset is ``pilot-v0.1`` from ``spec/experiments.md``.  Every value below is
a *provisional pilot recommendation* except the confirmed decisions listed in
``decision_status.confirmed``.  Tower coordinates are a temporary assumption:
the procedure samples feasible paths, builds a coverage heatmap, then greedily
places the configured roster while requiring the final layout to admit at least
one feasible path satisfying the per-tower two-cell coverage quota.
"""

from __future__ import annotations

import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from td_levelgen.config import validate_config  # noqa: E402
from td_levelgen.domain import TOWER_TYPES  # noqa: E402
from td_levelgen.path import PathSpace, path_cells, validate_path  # noqa: E402

CONFIG_PATH = ROOT / "engine" / "configs" / "frozen_config.json"
HEATMAP_PATH = ROOT / "engine" / "configs" / "tower_layout_heatmap.json"

PRESET_ID = "pilot-v0.1"


def base_config() -> dict:
    return {
        "schema_version": "2.0.0",
        "prototype_version": "0.2.0",
        "preset_id": PRESET_ID,
        "status": "pilot-provisional",
        "environment": {
            "grid": {"width": 15, "height": 15},
            "spawn": [0, 7],
            "base": [14, 7],
            "base_hp": 100,
            "region": {"cols": 3, "rows": 3, "size": 5},
        },
        "towers": {
            "roster": {"basic": 3, "sniper": 3, "splash": 3},
            "types": {
                "basic": {
                    "damage": 10,
                    "range": 2.0,
                    "fire_rate": 1.0,
                    "kind": "single",
                    "projectile": "hitscan",
                },
                "sniper": {
                    "damage": 30,
                    "range": 5.0,
                    "fire_rate": 0.5,
                    "kind": "single",
                    "projectile": "hitscan",
                },
                "splash": {
                    "damage": 8,
                    "range": 1.0,
                    "fire_rate": 0.8,
                    "kind": "splash",
                    "splash_radius": 1.0,
                    "projectile": "hitscan",
                },
            },
            "layout": [],
            "targeting": "first_on_path",
            "tie_break": "earliest_spawn_then_lowest_enemy_id",
            "update_order": "layout_order",
            "overkill": "discarded",
            "splash_damage": "full_to_all_within_radius_including_primary",
        },
        "enemies": {
            "B": {"hp": 100, "speed": 1.0, "base_damage": 1},
            "F": {"hp": 60, "speed": 1.8, "base_damage": 1},
            "T": {"hp": 200, "speed": 0.6, "base_damage": 3},
        },
        "path": {
            "k_min": 1,
            "k_max": 12,
            "monotone_east": False,
            "segment_rule": "orthogonal_grid_lines",
            "repeat_policy": "reject_revisited_cells",
            "crossing_policy": "reject_self_intersection",
            "tower_blocking": True,
            "coverage_min_cells_per_tower": 2,
        },
        "waves": {
            "count": 5,
            "batches_per_wave": 3,
            "max_count_per_batch": 10,
            "min_total_per_wave": 1,
            "max_total_per_wave": 20,
            "min_total_enemies": 25,
            "max_total_enemies": 100,
            "count_deltas": [-3, -2, -1, 1, 2, 3],
        },
        "simulation": {
            "dt": 0.1,
            "spawn_interval": 1.0,
            "batch_gap": 1.0,
            "wave_gap": 5.0,
            "timeout": 600.0,
            "base_hp_target": 20,
            "early_stop_on_base_destroyed": True,
            "movement": "continuous_progress_along_polyline",
            "distance_metric": "euclidean_for_range_manhattan_for_path_length",
            "timeout_status": "unresolved_enemies_reported",
        },
        "objectives": {
            "directions": {"f1": "minimize", "f2": "minimize"},
            "f1": "abs(base_hp_final - base_hp_target)",
            "f2": "-exposure",
            "exposure_uses_splash": False,
            "exposure_normalization": "per_manhattan_path_length",
            "exposure_formula": "mean over unique post-spawn path-cell centres of sum of tower DPS with Euclidean range inclusive",
        },
        "research": {
            "default_seed": 0,
            "seeds": [0, 1, 2],
            "population_size": 30,
            "offspring_per_generation": 30,
            "max_generations": 50,
            "evaluation_budget": 1530,
            "aco_ants": 30,
            "aco_alpha": 1.0,
            "aco_beta": 2.0,
            "aco_rho": 0.2,
            "aco_q": 1.0,
            "aco_tau_init": 1.0,
            "aco_tau_min": 1e-6,
            "aco_tau_max": 10.0,
            "aco_max_steps": 100,
            "ga_crossover": 0.8,
            "ga_mutation_type": 0.1,
            "ga_mutation_count": 0.1,
            "archive_max_size": 100,
            "reference_point": [81.0, 1.0],
            "weighted_sum_w1": 0.5,
            "weighted_sum_w2": 0.5,
            "weighted_sum_f1_scale": 80.0,
            "weighted_sum_f2_scale": 94.2,
        },
        "decision_status": {
            "confirmed": [
                "Spawn S=(0,7), Base G=(14,7)",
                "Enemy spawn interval inside a batch is 1.0 s",
                "Next batch starts 1.0 s after all enemies of the previous batch have been spawned; it does not wait for them to die or leak",
                "Regions may be empty; one tower per region is not required",
                "Tower roster is 3 Basic, 3 Sniper, 3 Splash (nine towers)",
                "Every path must pass at least two unique in-range cells for every tower; one cell may count for several towers",
                "Pheromone deposit uses the feasible nondominated paths of the Pareto archive",
            ],
            "baseline_conversation": [
                "Grid 15x15, indices 0-14",
                "3x3 macro-regions of 5x5 cells",
                "Five waves with three batch slots each",
                "Enemy types Basic, Fast, Tank",
                "Enemy baseline attributes HP/speed/base-damage B=100/1.0/1, F=60/1.8/1, T=200/0.6/3",
                "Two minimisation objectives: base HP deviation and negative tactical exposure",
            ],
            "temporary_assumptions": [
                "Tower coordinates are selected by deterministic coverage heatmap and frozen",
                "Tower combat statistics, fire cadence, splash radius and hitscan projectiles",
                "Waypoint bounds K=1..12 with a general orthogonal path space (no monotone-east rule)",
                "Batch count bounds 0-10 per slot, 1-20 per wave, 25-100 per level",
                "Wave start follows 5.0 s after the previous wave finishes spawning",
                "Simulation fixed timestep 0.1 s; on timeout remaining enemies are reported as unresolved",
                "Exposure formula uses unique post-spawn path-cell centres and Manhattan path length, ignoring splash",
                "Algorithm parameters, seeds, reference point and evaluation budget",
            ],
            "remaining_tbd": [
                "Statistical test, effect size, alpha and multiple-comparison correction",
                "Final number of seeds and final evaluation budget for confirmation",
                "Reference front/point confirmation before the formal study",
                "Final comparison-method list and final ablation replacements",
                "Final sensitivity grid and adequacy criteria",
                "Tower placement selection criteria and final coordinates",
            ],
        },
    }


def _in_range(cell: tuple[int, int], tower_cell: tuple[int, int], rng: float) -> bool:
    dx = cell[0] - tower_cell[0]
    dy = cell[1] - tower_cell[1]
    return (dx * dx + dy * dy) ** 0.5 <= rng + 1e-9


def _coverage_on_path(
    cell: tuple[int, int],
    tower_name: str,
    path_set: set[tuple[int, int]],
    config: dict,
    heatmap: dict[tuple[int, int], float],
) -> tuple[int, float]:
    stats = config["towers"]["types"][tower_name]
    rng = float(stats["range"])
    dps = float(stats["damage"]) * float(stats["fire_rate"])
    count = 0
    weighted = 0.0
    for pcell in path_set:
        if _in_range(pcell, cell, rng):
            count += 1
            weighted += heatmap.get(pcell, 0.0)
    return count, weighted * dps


def _place_on_path(
    path: tuple[tuple[int, int], ...],
    config: dict,
    heatmap: dict[tuple[int, int], float],
) -> tuple[list[dict], list[dict]] | None:
    """Place the 3/3/3 roster off a fixed feasible path.

    Splash (range 1) is the binding case: a tower must sit on a cell that is
    *not* on the path yet has at least two orthogonal path neighbours, which
    happens at path corners.  Placing towers off the path keeps the path valid
    and satisfies the two-unique-cell quota by construction.
    """
    env = config["environment"]
    width = int(env["grid"]["width"])
    height = int(env["grid"]["height"])
    spawn = tuple(env["spawn"])
    base = tuple(env["base"])
    path_set = set(path_cells(path))
    occupied: set[tuple[int, int]] = set()
    chosen: dict[str, list[tuple[int, int]]] = {"splash": [], "sniper": [], "basic": []}
    scores: dict[tuple[int, int], float] = {}

    def pick(tower_name: str, need_cov: int, spacing: int) -> tuple[int, int] | None:
        best = None
        best_key = None
        for y in range(height):
            for x in range(width):
                cell = (x, y)
                if cell in path_set or cell in occupied:
                    continue
                if cell in (spawn, base):
                    continue
                count, weighted = _coverage_on_path(cell, tower_name, path_set, config, heatmap)
                if count < need_cov:
                    continue
                if occupied and spacing > 1:
                    nearest = min(abs(x - ox) + abs(y - oy) for ox, oy in occupied)
                    if nearest < spacing:
                        continue
                key = (-weighted, -count, y, x)
                if best_key is None or key < best_key:
                    best_key = key
                    best = cell
                    scores[cell] = weighted
        return best

    # Splash first (few eligible cells), then the wide-range types.
    for _ in range(3):
        cell = pick("splash", 2, 1)
        if cell is None:
            return None
        chosen["splash"].append(cell)
        occupied.add(cell)
    for tower_name in ("sniper", "basic"):
        for _ in range(3):
            cell = pick(tower_name, 2, 2)
            if cell is None:
                return None
            chosen[tower_name].append(cell)
            occupied.add(cell)

    layout: list[dict] = []
    trace: list[dict] = []
    sequence = ["sniper", "splash", "basic"]
    for index in range(3):
        for tower_name in sequence:
            cell = chosen[tower_name][index]
            layout.append(
                {"id": f"t{len(layout)+1}", "type": tower_name, "cell": [cell[0], cell[1]]}
            )
            trace.append(
                {
                    "slot": len(trace),
                    "type": tower_name,
                    "cell": [cell[0], cell[1]],
                    "score": scores.get(cell, 0.0),
                }
            )
    counts = {t: sum(1 for item in layout if item["type"] == t) for t in TOWER_TYPES}
    if counts != config["towers"]["roster"]:
        return None
    return layout, trace


def _layout_payload(layout: list[dict]) -> list[dict]:
    return [
        {"id": f"t{i+1}", "type": item["type"], "cell": [item["cell"][0], item["cell"][1]]}
        for i, item in enumerate(layout)
    ]


def build_layout(
    config: dict, seed: int = 20261205
) -> tuple[list[dict], dict, tuple[tuple[int, int], ...]]:
    rng = random.Random(seed)
    env = config["environment"]
    width = int(env["grid"]["width"])
    height = int(env["grid"]["height"])

    # 1) Sample feasible paths without towers to build a path-coverage heatmap.
    no_tower_cfg = json.loads(json.dumps(config))
    no_tower_cfg["towers"]["layout"] = []
    space = PathSpace(no_tower_cfg)
    heatmap: dict[tuple[int, int], float] = {}
    sample_paths: list[tuple[tuple[int, int], ...]] = []
    for _ in range(400):
        path = space.random_path(rng)
        sample_paths.append(path)
        for cell in path_cells(path):
            heatmap[cell] = heatmap.get(cell, 0.0) + 1.0

    # 2) For each sampled path, place the roster off the path and keep the first
    #    layout whose own path validates and whose canonical path also exists.
    for path in sample_paths:
        placed = _place_on_path(path, config, heatmap)
        if placed is None:
            continue
        layout, trace = placed
        trial = json.loads(json.dumps(config))
        trial["towers"]["layout"] = _layout_payload(layout)
        ok, _errors, _info = validate_path(path, trial)
        if not ok:
            continue
        try:
            canonical = PathSpace(trial).canonical_path()
        except RuntimeError:
            continue
        heatmap_payload = {
            "preset_id": PRESET_ID,
            "seed": seed,
            "sampled_paths": len(sample_paths),
            "unique_paths": len(set(sample_paths)),
            "placement_order": [item["type"] for item in trace],
            "placement_trace": trace,
            "heatmap": [
                {"cell": [x, y], "weight": heatmap.get((x, y), 0.0)}
                for y in range(height)
                for x in range(width)
                if heatmap.get((x, y), 0.0) > 0
            ],
        }
        return _layout_payload(layout), heatmap_payload, canonical
    raise RuntimeError("no sampled path admitted a quota-feasible layout")


def build_with_feasible_layout(
    config: dict,
) -> tuple[list[dict], dict, tuple[tuple[int, int], ...]]:
    """Try heatmap seeds until one yields a quota-feasible layout and path."""
    last_error: Exception | None = None
    for seed in (20261205, 7, 11, 13, 17, 19, 23, 29):
        try:
            return build_layout(config, seed=seed)
        except Exception as exc:  # noqa: BLE001 - retry alternative heatmap seeds
            last_error = exc
    raise RuntimeError(f"no heatmap seed produced a feasible layout: {last_error}")


def main() -> None:
    config = base_config()
    layout, heatmap_payload, path = build_with_feasible_layout(config)
    config["towers"]["layout"] = layout
    config["towers"]["layout_procedure"] = (
        "400 seeded feasible-path samples -> path-coverage heatmap -> path-aware placement "
        "(3/3/3 roster) off a fixed feasible path, requiring every tower to see at least two "
        "unique path cells (splash range 1 sits at path corners); frozen for all runs"
    )
    config["towers"]["feasible_layout_path"] = [list(c) for c in path]

    errors = validate_config(config)
    if errors:
        raise SystemExit("generated config is invalid: " + "; ".join(errors))

    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    with CONFIG_PATH.open("w", encoding="utf-8") as fh:
        json.dump(config, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    with HEATMAP_PATH.open("w", encoding="utf-8") as fh:
        json.dump(heatmap_payload, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    print("wrote", CONFIG_PATH)
    print("wrote", HEATMAP_PATH)
    print("feasible path:", path)
    for item in layout:
        print(item)


if __name__ == "__main__":
    main()
