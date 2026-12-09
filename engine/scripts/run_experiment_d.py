"""Experiment D — Pareto characteristics of the hybrid.

Reuses the Experiment A hybrid archives (no new simulator runs), analyses the
pooled nondominated set, and reports extremes, the knee, diversity and the
gameplay diagnostics behind each representative solution.  Geometric exposure
(f2) is kept distinct from actual combat damage.

Run after Experiment A:

    python engine/scripts/run_experiment_d.py
"""

from __future__ import annotations

import csv
import sys
from pathlib import Path

from exp_common import (
    EXPERIMENTS,
    FIGURES,
    environment_info,
    pilot_reference_point,
    read_json,
    setup,
    write_json,
)

sys.path.insert(0, str(Path(__file__).resolve().parent))
from plot_utils import scatter_fronts  # noqa: E402

from td_levelgen.metrics import (
    finite_points,
    hypervolume_2d,
    pareto_filter,
    spacing,
    summarize,
)
from td_levelgen.runner import load_raw_runs, representative_solutions  # noqa: E402

A_DIR = EXPERIMENTS / "A_algorithm_comparison"
SUITE = "D_pareto_characteristics"


def composition(waves) -> dict[str, int]:
    counts = {"B": 0, "F": 0, "T": 0}
    for wave in waves:
        for batch in wave:
            count = int(batch.get("count", 0))
            if count <= 0:
                continue
            etype = str(batch.get("type", "B"))
            counts[etype] = counts.get(etype, 0) + count
    return counts


def solution_row(item: dict, kind: str) -> dict:
    diag = item.get("diagnostics", {})
    waves = item.get("waves", [])
    comp = composition(waves)
    return {
        "kind": kind,
        "f1": item["objectives"][0],
        "f2": item["objectives"][1],
        "exposure": -item["objectives"][1],
        "base_hp_final": diag.get("base_hp_final"),
        "path_length": diag.get("path_length"),
        "internal_waypoints": diag.get("internal_waypoints"),
        "spawned": diag.get("spawned"),
        "killed": diag.get("killed"),
        "leaked": diag.get("leaked"),
        "duration": diag.get("duration"),
        "end_reason": diag.get("end_reason"),
        "waves_total": diag.get("waves_total"),
        "count_B": comp["B"],
        "count_F": comp["F"],
        "count_T": comp["T"],
        "path": item.get("path"),
    }


def main() -> None:
    config, _root = setup()
    reference = pilot_reference_point(config)
    out_dir = EXPERIMENTS / SUITE
    out_dir.mkdir(parents=True, exist_ok=True)
    if not A_DIR.exists():
        raise SystemExit("Experiment A results not found; run run_experiment_a.py first.")

    raw = [run for run in load_raw_runs(A_DIR / "raw") if run["label"] == "hybrid"]
    if not raw:
        raise SystemExit("No hybrid runs in Experiment A raw data.")

    pooled: list[dict] = []
    for run in raw:
        pooled.extend(run["result"]["archive"])
    points = finite_points(pooled)
    front = pareto_filter(points)
    ref = read_json(A_DIR / "config.json").get("reference_front", [])

    hv = hypervolume_2d(front, reference)
    summary = summarize([p[0] for p in points])

    reps = representative_solutions(pooled)
    rep_rows = []
    for kind in ("min_f1", "min_f2", "knee"):
        item = reps.get(kind)
        if item:
            rep_rows.append(solution_row(item, kind))

    with (out_dir / "pareto_solutions.csv").open("w", newline="", encoding="utf-8") as fh:
        fields = [
            "kind", "f1", "f2", "exposure", "base_hp_final", "path_length",
            "internal_waypoints", "spawned", "killed", "leaked", "duration",
            "end_reason", "waves_total", "count_B", "count_F", "count_T", "path",
        ]
        writer = csv.DictWriter(fh, fieldnames=fields)
        writer.writeheader()
        for row in rep_rows:
            writer.writerow(row)

    payload = {
        "suite": SUITE,
        "environment": environment_info(config),
        "source": str(A_DIR / "raw"),
        "hybrid_runs": len(raw),
        "pooled_solutions": len(points),
        "front_size": len(front),
        "hypervolume": hv,
        "reference_point": list(reference),
        "spacing": spacing(front),
        "f1_stats": summary,
        "front": front,
        "representative": rep_rows,
        "note": (
            "Exposure is geometric DPS-weighted coverage; total combat damage is in "
            "the per-solution diagnostics, not the objective."
        ),
    }
    write_json(out_dir / "pareto_summary.json", payload)

    scatter_fronts(
        {"hybrid pooled front": front},
        ref,
        "Experiment D — pooled hybrid Pareto front",
        FIGURES / "D_pareto_front.png",
    )

    print(f"Hybrid runs pooled: {len(raw)}; pooled solutions: {len(points)}; front: {len(front)}")
    print(f"Hypervolume: {hv:.2f}; spacing: {spacing(front):.3f}")
    for row in rep_rows:
        print(
            f"  {row['kind']:7s} f1={row['f1']:.2f} E={row['exposure']:.3f} "
            f"HP={row['base_hp_final']} B/F/T={row['count_B']}/{row['count_F']}/{row['count_T']} "
            f"len={row['path_length']} leaked={row['leaked']}"
        )
    print("wrote artifacts under", out_dir)


if __name__ == "__main__":
    main()
