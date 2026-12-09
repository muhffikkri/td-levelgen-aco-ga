"""Experiment C — one-factor-at-a-time sensitivity (pilot grid).

Factors and candidate values follow the provisional grid in
spec/experiments.md.  The evaluation budget is held fixed, so the "generations"
factor is controlled indirectly via population size and is documented as such.
Spawn interval is a confirmed rule and is NOT varied.

Run from the repository root:

    python engine/scripts/run_experiment_c.py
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
from plot_utils import line_series  # noqa: E402

from td_levelgen.runner import run_suite  # noqa: E402

SUITE = "C_sensitivity"

# factor -> (param name, candidate values)
GRID = {
    "population": ("population_size", [20, 30, 50]),
    "crossover": ("ga_crossover", [0.6, 0.8, 0.9]),
    "mut_type": ("ga_mutation_type", [0.05, 0.1, 0.2]),
    "mut_count": ("ga_mutation_count", [0.05, 0.1, 0.2]),
    "aco_alpha": ("aco_alpha", [0.5, 1.0, 2.0]),
    "aco_beta": ("aco_beta", [1.0, 2.0, 3.0]),
    "aco_rho": ("aco_rho", [0.1, 0.2, 0.4]),
}


def main() -> None:
    config, _root = setup()
    seeds = pilot_seeds(config)
    budget = pilot_budget(config)
    reference = pilot_reference_point(config)
    out_dir = EXPERIMENTS / SUITE

    specs = []
    factor_of_label = {}
    for factor, (param, values) in GRID.items():
        for value in values:
            label = f"{factor}={value:g}"
            factor_of_label[label] = factor
            specs.append(
                {"label": label, "method": "hybrid", "overrides": {param: value}}
            )

    print(
        f"Experiment C: {len(GRID)} factors, {len(specs)} configs x "
        f"{len(seeds)} seeds x {budget} evals"
    )
    result = run_suite(
        config, specs, seeds, budget, out_dir, SUITE, reference_point=reference
    )

    meta = environment_info(config)
    meta.update(
        {
            "suite": SUITE,
            "seeds": seeds,
            "budget": budget,
            "grid": {k: {"param": v[0], "values": v[1]} for k, v in GRID.items()},
            "reference_point": list(reference),
            "reference_front_size": len(result["reference"]),
            "note": (
                "One-factor-at-a-time; budget fixed. Generations are controlled by "
                "budget/population, not varied directly. Spawn interval is a "
                "confirmed rule and excluded."
            ),
        }
    )
    write_json(out_dir / "meta.json", meta)

    summary = {row["label"]: row for row in result["summary"]}
    series_hv: dict[str, list[list[float]]] = {}
    series_igd: dict[str, list[list[float]]] = {}
    factor_rows = []
    for factor, (param, values) in GRID.items():
        hv_points, igd_points = [], []
        for value in values:
            label = f"{factor}={value:g}"
            row = summary.get(label)
            if not row:
                continue
            hv_points.append([value, row["hypervolume_mean"], row["hypervolume_std"]])
            igd_points.append([value, row["igd_mean"], row["igd_std"]])
            factor_rows.append(
                {
                    "factor": factor,
                    "param": param,
                    "value": value,
                    "hypervolume_mean": row["hypervolume_mean"],
                    "hypervolume_std": row["hypervolume_std"],
                    "igd_mean": row["igd_mean"],
                    "igd_std": row["igd_std"],
                    "feasibility_rate_mean": row["feasibility_rate_mean"],
                    "runtime_mean": row["runtime_mean"],
                }
            )
            print(
                f"  {label:18s} HV={row['hypervolume_mean']:.2f}±{row['hypervolume_std']:.2f} "
                f"IGD={row['igd_mean']:.3f} feas={row['feasibility_rate_mean']:.2f}"
            )
        series_hv[factor] = hv_points
        series_igd[factor] = igd_points

    write_json(out_dir / "factor_summary.json", {"factors": factor_rows})

    line_series(
        {k: [[p[0], p[1]] for p in v] for k, v in series_hv.items()},
        "factor value",
        "mean hypervolume",
        "Experiment C — hypervolume vs factor value",
        FIGURES / "C_hypervolume.png",
    )
    line_series(
        {k: [[p[0], p[1]] for p in v] for k, v in series_igd.items()},
        "factor value",
        "mean IGD",
        "Experiment C — IGD vs factor value",
        FIGURES / "C_igd.png",
    )
    print("wrote artifacts under", out_dir)


if __name__ == "__main__":
    main()
