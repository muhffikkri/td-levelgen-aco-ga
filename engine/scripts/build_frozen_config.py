"""Build the frozen pilot configuration, including a heatmap-derived tower layout.

Run from the repository root:

    python engine/scripts/build_frozen_config.py

The tower coordinates are a *temporary assumption*.  The procedure is
deterministic: sample feasible paths, build a coverage heatmap, then greedily
place the configured tower roster while preserving path feasibility.
"""

from __future__ import annotations

import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from td_levelgen.domain import TOWER_TYPES  # noqa: E402
from td_levelgen.path import PathSpace, path_cells  # noqa: E402

CONFIG_PATH = ROOT / "engine" / "configs" / "frozen_config.json"
HEATMAP_PATH = ROOT / "engine" / "configs" / "tower_layout_heatmap.json"


def base_config() -> dict:
    return {
        "schema_version": "1.0.0",
        "prototype_version": "0.1.0",
        "status": "pilot-temporary-assumptions",
        "environment": {
            "grid": {"width": 15, "height": 15},
            "spawn": [0, 7],
            "base": [14, 7],
            "base_hp": 100,
            "region": {"cols": 3, "rows": 3, "size": 5},
        },
        "towers": {
            "roster": {"basic": 2, "sniper": 3, "splash": 3},
            "types": {
                "basic": {
                    "damage": 10,
                    "range": 2.0,
                    "fire_rate": 1.0,
                    "kind": "single",
                    "projectile": "hitscan",
                },
                "sniper": {
                    "damage": 35,
                    "range": 3.5,
                    "fire_rate": 0.5,
                    "kind": "single",
                    "projectile": "hitscan",
                },
                "splash": {
                    "damage": 15,
                    "range": 1.8,
                    "fire_rate": 0.8,
                    "kind": "splash",
                    "splash_radius": 1.0,
                    "projectile": "hitscan",
                },
            },
            "layout": [],
            "targeting": "first_on_path",
            "tie_break": "lowest_enemy_id",
            "update_order": "layout_order",
            "overkill": "discarded",
            "splash_damage": "full_to_all_within_radius_including_primary",
        },
        "enemies": {
            "B": {"hp": 100, "speed": 1.0, "base_damage": 1},
            "F": {"hp": 60, "speed": 1.8, "base_damage": 1},
            "T": {"hp": 350, "speed": 0.6, "base_damage": 3},
        },
        "path": {
            "k_min": 0,
            "k_max": 10,
            "monotone_east": True,
            "segment_rule": "orthogonal_grid_lines",
            "repeat_policy": "reject_revisited_cells",
            "crossing_policy": "reject_self_intersection",
            "tower_blocking": True,
        },
        "waves": {
            "count": 5,
            "batches_per_wave": 3,
            "max_count_per_batch": 10,
            "max_total_enemies": 100,
            "min_total_enemies": 10,
        },
        "simulation": {
            "dt": 0.2,
            "spawn_interval": 1.0,
            "wave_gap": 3.0,
            "timeout": 600.0,
            "base_hp_target": 20,
            "early_stop_on_base_destroyed": True,
            "movement": "continuous_progress_along_polyline",
            "distance_metric": "euclidean_for_range_manhattan_for_path_length",
        },
        "objectives": {
            "directions": {"f1": "minimize", "f2": "minimize"},
            "f1": "abs(base_hp_final - base_hp_target)",
            "f2": "-exposure",
            "exposure_sample_step": 0.25,
            "exposure_uses_splash": False,
            "exposure_normalization": "per_path_length",
            "exposure_formula": "mean midpoint coverage with uniform step; coverage=sum(tower.damage*tower.fire_rate for tower.range covering sample)",
        },
        "research": {
            "default_seed": 0,
            "population_size": 20,
            "aco_ants": 20,
            "aco_alpha": 1.0,
            "aco_beta": 2.0,
            "aco_rho": 0.2,
            "aco_q": 1.0,
            "ga_crossover": 0.8,
            "ga_mutation_type": 0.05,
            "ga_mutation_count": 0.1,
            "archive_max_size": 200,
        },
        "decision_status": {
            "confirmed": [
                "Spawn S=(0,7), Base G=(14,7)",
                "Enemy spawn interval inside a batch is 1.0 s",
                "Next batch starts after all enemies of the previous batch have been spawned; it does not wait for them to die or leak",
                "Pheromone deposit uses nondominated paths from the Pareto archive",
                "Regions may be empty; one tower per region is not required",
            ],
            "baseline_conversation": [
                "Grid 15x15, indices 0-14",
                "3x3 macro-regions of 5x5 cells",
                "Eight towers: Basic x2, Sniper x3, Splash x3",
                "Five waves with three batch slots each",
                "Enemy types Basic, Fast, Tank",
                "Enemy baseline attributes HP/speed/base-damage B=100/1.0/1, F=60/1.8/1, T=350/0.6/3",
                "Two minimisation objectives: base HP deviation and negative tactical exposure",
            ],
            "temporary_assumptions": [
                "Tower coordinates are selected by deterministic coverage heatmap and frozen",
                "Tower combat statistics, fire cadence, splash radius and hitscan projectiles",
                "Waypoint bounds K_min=0, K_max=10 and monotone-east path space",
                "Batch count bounds 0-10, total enemies 10-100",
                "Simulation timestep 0.2 s and wave gap 3.0 s",
                "Early stop when Base HP reaches 0",
                "Exposure formula uses midpoint sampling at 0.25 cell and ignores splash",
                "Algorithm parameters and pilot budgets",
            ],
            "remaining_tbd": [
                "Statistical test, effect size, alpha and multiple-comparison correction",
                "Final number of seeds and final evaluation budget",
                "Reference front/point confirmation before formal study",
                "Final comparison-method list and final ablation replacements",
                "Final sensitivity grid and adequacy criteria",
                "Tower placement selection criteria and final coordinates",
            ],
        },
    }


def coverage_score(cell: tuple[int, int], tower_type: dict, heatmap: dict[tuple[int, int], float]) -> float:
    rng = float(tower_type["range"])
    dps = float(tower_type["damage"]) * float(tower_type["fire_rate"])
    cx, cy = cell
    score = 0.0
    for (x, y), weight in heatmap.items():
        dx = x - cx
        dy = y - cy
        if (dx * dx + dy * dy) ** 0.5 <= rng + 1e-9:
            score += weight * dps
    return score


def build_layout(config: dict, seed: int = 20261205) -> tuple[list[dict], dict]:
    rng = random.Random(seed)
    env = config["environment"]
    spawn = tuple(env["spawn"])
    base = tuple(env["base"])
    width = env["grid"]["width"]
    height = env["grid"]["height"]

    # 1) Sample feasible paths without towers to build a path-coverage heatmap.
    no_tower_cfg = json.loads(json.dumps(config))
    space = PathSpace(no_tower_cfg)
    heatmap: dict[tuple[int, int], float] = {}
    sample_paths = []
    for _ in range(400):
        path = space.random_path(rng)
        sample_paths.append(path)
        for cell in path_cells(path):
            heatmap[cell] = heatmap.get(cell, 0.0) + 1.0

    order = ["sniper", "splash", "basic", "sniper", "splash", "basic", "sniper", "splash"]
    layout: list[dict] = []
    trace: list[dict] = []
    occupied: set[tuple[int, int]] = set()
    used_regions: set[tuple[int, int]] = set()
    region_size = int(env["region"]["size"])
    for slot, tname in enumerate(order):
        stats = config["towers"]["types"][tname]
        best_cell = None
        best_score = float("-inf")
        # First pass: at most one tower per 5x5 region to spread coverage.
        for strict_region in (True, False):
            for y in range(height):
                for x in range(width):
                    cell = (x, y)
                    if cell in (spawn, base) or cell in occupied:
                        continue
                    region = (x // region_size, y // region_size)
                    if strict_region and region in used_regions:
                        continue
                    score = coverage_score(cell, stats, heatmap)
                    if not score:
                        continue
                    # Mild diversity penalty so the roster does not clump.
                    if occupied:
                        nearest = min(abs(x - ox) + abs(y - oy) for ox, oy in occupied)
                        score *= 1.0 + 0.08 * min(nearest, 6)
                    # Preserve at least one feasible path after placement.
                    trial = json.loads(json.dumps(config))
                    trial["towers"]["layout"] = [
                        {"id": f"t{i+1}", "type": item["type"], "cell": list(item["cell"])}
                        for i, item in enumerate(layout)
                    ] + [{"id": f"t{len(layout)+1}", "type": tname, "cell": [cell[0], cell[1]]}]
                    trial_space = PathSpace(trial)
                    sx, sy = spawn
                    if not trial_space.reachable(sx, sy, trial_space.max_pairs):
                        continue
                    if score > best_score:
                        best_score = score
                        best_cell = cell
            if best_cell is not None:
                break
        if best_cell is None:
            raise RuntimeError(f"could not place tower slot {slot} ({tname})")
        layout.append({"id": f"t{len(layout)+1}", "type": tname, "cell": [best_cell[0], best_cell[1]]})
        occupied.add(best_cell)
        used_regions.add((best_cell[0] // region_size, best_cell[1] // region_size))
        trace.append(
            {
                "slot": slot,
                "type": tname,
                "cell": [best_cell[0], best_cell[1]],
                "score": best_score,
                "strict_region": len(used_regions) <= 8,
            }
        )

    counts = {t: sum(1 for item in layout if item["type"] == t) for t in TOWER_TYPES}
    if counts != config["towers"]["roster"]:
        raise RuntimeError(f"generated layout does not match roster: {counts}")

    # Save a compact heatmap summary for auditability.
    heatmap_payload = {
        "seed": seed,
        "sampled_paths": len(sample_paths),
        "unique_paths": len(set(sample_paths)),
        "placement_order": order,
        "placement_trace": trace,
        "heatmap": [
            {"cell": [x, y], "weight": heatmap.get((x, y), 0.0)}
            for y in range(height)
            for x in range(width)
            if heatmap.get((x, y), 0.0) > 0
        ],
    }
    return layout, heatmap_payload


def main() -> None:
    config = base_config()
    layout, heatmap_payload = build_layout(config)
    config["towers"]["layout"] = layout
    config["towers"]["layout_procedure"] = (
        "400 seeded feasible-path samples -> path-coverage heatmap -> greedy DPS-weighted "
        "coverage placement with feasibility-preserving guard; frozen for all runs"
    )
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    with CONFIG_PATH.open("w", encoding="utf-8") as fh:
        json.dump(config, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    with HEATMAP_PATH.open("w", encoding="utf-8") as fh:
        json.dump(heatmap_payload, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    print("wrote", CONFIG_PATH)
    print("wrote", HEATMAP_PATH)
    for item in layout:
        print(item)


if __name__ == "__main__":
    main()
