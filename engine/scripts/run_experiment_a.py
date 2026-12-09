"""Experiment A — comparison of the hybrid against baselines.

Protocol (spec/experiments.md): Random Search + Pareto, NSGA-II, SPEA2 and the
main ACO-GA-NSGA-II hybrid, equal simulator budget, identical seeds and
feasible domains.  Reports HV, IGD, GD, spacing/spread, feasibility, runtime
and cross-run variation.

Run from the repository root:

    python engine/scripts/run_experiment_a.py
"""

from __future__ import annotations

import sys

from exp_common import (
    EXPERIMENTS,
    FIGURES,
    environment_info,
    pilot_budget,
    pilot_reference_point,
    pilot_seeds,
    setup,
    write_json,
)

sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))
from plot_utils import bar_with_error, scatter_fronts  # noqa: E402

from td_levelgen.metrics import finite_points  # noqa: E402
from td_levelgen.runner import load_raw_runs, run_suite  # noqa: E402

SUITE = "A_algorithm_comparison"

SPECS = [
    {"label": "random", "method": "random"},
    {"label": "nsga2", "method": "nsga2"},
    {"label": "spea2", "method": "spea2"},
    {"label": "hybrid", "method": "hybrid"},
]


def main() -> None:
    config, _root = setup()
    seeds = pilot_seeds(config)
    budget = pilot_budget(config)
    reference = pilot_reference_point(config)
    out_dir = EXPERIMENTS / SUITE
    print(f"Experiment A: {len(SPECS)} methods x {len(seeds)} seeds x {budget} evals")
    result = run_suite(
        config, SPECS, seeds, budget, out_dir, SUITE, reference_point=reference
    )

    meta = environment_info(config)
    meta.update(
        {
            "suite": SUITE,
            "seeds": seeds,
            "budget": budget,
            "reference_point": list(reference),
            "reference_front_size": len(result["reference"]),
            "note": "Reference front pooled over all A archives (pilot proxy).",
        }
    )
    write_json(out_dir / "meta.json", meta)

    summary = {row["label"]: row for row in result["summary"]}
    for label in ("random", "nsga2", "spea2", "hybrid"):
        row = summary.get(label)
        if row:
            print(
                f"  {label:8s} HV={row['hypervolume_mean']:.2f}±{row['hypervolume_std']:.2f} "
                f"IGD={row['igd_mean']:.3f} GD={row['gd_mean']:.3f} "
                f"spacing={row['spacing_mean']:.3f} runtime={row['runtime_mean']:.2f}s"
            )

    raw = load_raw_runs(out_dir / "raw")
    pooled = {}
    for run in raw:
        pooled.setdefault(run["label"], []).extend(finite_points(run["result"]["archive"]))
    fronts = {label: sorted(set(pts)) for label, pts in pooled.items()}
    scatter_fronts(
        fronts,
        result["reference"],
        "Experiment A — Pareto outcomes by method (all seeds pooled)",
        FIGURES / "A_fronts.png",
    )

    labels = list(summary.keys())
    bar_with_error(
        labels,
        [summary[l]["hypervolume_mean"] for l in labels],
        [summary[l]["hypervolume_std"] for l in labels],
        "Hypervolume (reference point %g, %g)" % reference,
        "Experiment A — mean hypervolume by method",
        FIGURES / "A_hypervolume.png",
    )
    bar_with_error(
        labels,
        [summary[l]["igd_mean"] for l in labels],
        [summary[l]["igd_std"] for l in labels],
        "IGD (lower is better)",
        "Experiment A — mean IGD by method",
        FIGURES / "A_igd.png",
    )
    bar_with_error(
        labels,
        [summary[l]["runtime_mean"] for l in labels],
        [summary[l]["runtime_std"] for l in labels],
        "Runtime per run (s, equal %d evals)" % budget,
        "Experiment A — mean runtime by method",
        FIGURES / "A_runtime.png",
    )
    print("wrote artifacts under", out_dir)
    print("wrote figures under", FIGURES)


if __name__ == "__main__":
    main()
