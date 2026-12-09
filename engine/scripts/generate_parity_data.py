"""Generate HTML/Python reference cases and expected outputs.

Run from the repository root:

    python engine/scripts/generate_parity_data.py

Outputs:
    engine/tests/reference_cases.json
    engine/tests/reference_expected.json
    prototype/parity-data.js
"""

from __future__ import annotations

import copy
import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from td_levelgen.config import load_config  # noqa: E402
from td_levelgen.domain import Batch  # noqa: E402
from td_levelgen.objectives import evaluate_level  # noqa: E402
from td_levelgen.path import PathSpace, exposure  # noqa: E402
from td_levelgen.simulator import build_spawn_schedule  # noqa: E402

CASES_PATH = ROOT / "engine" / "tests" / "reference_cases.json"
EXPECTED_PATH = ROOT / "engine" / "tests" / "reference_expected.json"
PARITY_JS_PATH = ROOT / "prototype" / "parity-data.js"


def empty_waves() -> list[list[dict]]:
    return [[{"type": "B", "count": 0} for _ in range(3)] for _ in range(5)]


def waves_from(pattern: list[list[tuple[str, int]]]) -> list[list[dict]]:
    out = []
    for wi in range(5):
        row = []
        for bi in range(3):
            if wi < len(pattern) and bi < len(pattern[wi]):
                t, c = pattern[wi][bi]
                row.append({"type": t, "count": c})
            else:
                row.append({"type": "B", "count": 0})
        out.append(row)
    return out


def no_tower_config(config: dict) -> dict:
    cfg = copy.deepcopy(config)
    cfg["towers"]["layout"] = []
    cfg["towers"]["roster"] = {"basic": 0, "sniper": 0, "splash": 0}
    return cfg


def summary_from_result(case: dict) -> dict:
    config = case["config"]
    path = [tuple(c) for c in case["path"]]
    waves = [[Batch(b["type"], b["count"]) for b in wave] for wave in case["waves"]]
    validation = __import__("td_levelgen.path", fromlist=["validate_path"]).validate_path(path, config)
    schedule = build_spawn_schedule(waves, config)
    result = evaluate_level(path, waves, config)
    sim = result["simulation"]
    obj = result["objectives"]
    summary = {
        "validation": {"ok": validation[0], "errors": validation[1]},
        "schedule": [
            {"time": e.time, "wave": e.wave, "batch": e.batch, "enemy_type": e.enemy_type}
            for e in schedule
        ],
        "exposure": exposure(path, config) if validation[0] else None,
        "objectives": {
            "f1": obj["f1"] if obj["f1"] != float("inf") else None,
            "f2": obj["f2"] if obj["f2"] != float("inf") else None,
            "exposure": obj["exposure"],
            "base_hp_final": obj["base_hp_final"],
        },
    }
    if sim is not None:
        summary["simulation"] = {
            "feasible": sim["feasible"],
            "base_hp_final": sim["base_hp_final"],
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
        }
    return summary


def main() -> None:
    config = load_config()
    rng = random.Random(424242)
    space = PathSpace(config)
    canonical = space.canonical_path()
    detour = space.random_path(rng)
    while detour == canonical:
        detour = space.random_path(rng)

    cases: list[dict] = []

    def add_case(case_id: str, description: str, cfg: dict, path: list, waves: list) -> None:
        cases.append(
            {
                "id": case_id,
                "description": description,
                "config": cfg,
                "path": [[int(x), int(y)] for x, y in path],
                "waves": waves,
            }
        )

    add_case(
        "frozen_canonical_basic",
        "Frozen tower layout, canonical path, five waves of five Basic enemies in batch 1.",
        copy.deepcopy(config),
        canonical,
        waves_from([[("B", 5), ("B", 0), ("B", 0)]] * 5),
    )
    add_case(
        "frozen_detour_mixed",
        "Frozen layout with a detour path and mixed Basic/Fast/Tank batches.",
        copy.deepcopy(config),
        detour,
        waves_from(
            [
                [("B", 5), ("F", 4), ("T", 2)],
                [("F", 6), ("B", 0), ("T", 3)],
                [("T", 4), ("B", 0), ("B", 0)],
                [("B", 8), ("F", 7), ("T", 4)],
                [("F", 8), ("B", 8), ("T", 4)],
            ]
        ),
    )
    add_case(
        "frozen_empty_batches",
        "Empty batch slots are skipped without delay; empty waves are skipped.",
        copy.deepcopy(config),
        canonical,
        waves_from(
            [
                [("B", 5), ("B", 0), ("F", 5)],
                [("B", 0), ("T", 2), ("B", 0)],
                [("B", 0), ("B", 0), ("B", 0)],
                [("B", 3), ("F", 3), ("T", 1)],
                [("B", 0), ("B", 0), ("B", 0)],
            ]
        ),
    )
    no_towers = no_tower_config(config)
    turn_path = [(0, 7), (0, 6), (14, 6), (14, 7)]
    add_case(
        "no_tower_batch_overlap",
        "Tank batch 1 and Fast batch 2: batch 2 spawns while Tank enemies are still alive.",
        no_towers,
        turn_path,
        waves_from([[("T", 3), ("F", 3), ("B", 0)]]),
    )
    add_case(
        "no_tower_empty_level",
        "All batches empty: no spawns, Base stays at 100, f1=80.",
        no_towers,
        turn_path,
        empty_waves(),
    )
    add_case(
        "frozen_splash_cluster",
        "Fast enemies give the Splash towers multiple targets in a single burst.",
        copy.deepcopy(config),
        canonical,
        waves_from([[("F", 8), ("F", 7), ("F", 5)]]),
    )
    timeout_cfg = copy.deepcopy(no_towers)
    timeout_cfg["simulation"]["timeout"] = 2.0
    add_case(
        "timeout_unresolved",
        "A two-second cap stops the run early; remaining enemies are reported unresolved.",
        timeout_cfg,
        turn_path,
        waves_from([[("T", 3), ("T", 3), ("T", 3)]]),
    )
    invalid = [[0, 7], [10, 9], [14, 7]]
    add_case(
        "invalid_diagonal_path",
        "Diagonal waypoint connection must be rejected.",
        no_towers,
        invalid,
        empty_waves(),
    )
    tower_hit = list(canonical)
    # A straight path from spawn to base crosses the Sniper tower frozen at (11, 7).
    add_case(
        "invalid_tower_crossing",
        "A path whose straight segment crosses the frozen tower cell (11, 7) must be rejected.",
        copy.deepcopy(config),
        [(0, 7), (14, 7)],
        empty_waves(),
    )

    expected = {}
    for case in cases:
        expected[case["id"]] = summary_from_result(case)

    CASES_PATH.parent.mkdir(parents=True, exist_ok=True)
    with CASES_PATH.open("w", encoding="utf-8") as fh:
        json.dump({"cases": cases}, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    with EXPECTED_PATH.open("w", encoding="utf-8") as fh:
        json.dump({"cases": expected}, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    PARITY_JS_PATH.parent.mkdir(parents=True, exist_ok=True)
    with PARITY_JS_PATH.open("w", encoding="utf-8") as fh:
        fh.write("/* Generated by engine/scripts/generate_parity_data.py. Do not edit. */\n")
        fh.write("window.PARITY_CASES = ")
        json.dump({"cases": cases}, fh, ensure_ascii=False)
        fh.write(";\n")
        fh.write("window.PARITY_EXPECTED = ")
        json.dump({"cases": expected}, fh, ensure_ascii=False)
        fh.write(";\n")
    print("wrote", CASES_PATH)
    print("wrote", EXPECTED_PATH)
    print("wrote", PARITY_JS_PATH)
    for case in cases:
        exp = expected[case["id"]]
        sim = exp.get("simulation", {})
        print(
            f"{case['id']:26s} ok={exp['validation']['ok']} "
            f"f1={exp['objectives']['f1']} f2={exp['objectives']['f2']} "
            f"hp={sim.get('base_hp_final')} spawn={sim.get('spawned')} "
            f"kill={sim.get('killed')} leak={sim.get('leaked')} end={sim.get('end_reason')}"
        )


if __name__ == "__main__":
    main()
