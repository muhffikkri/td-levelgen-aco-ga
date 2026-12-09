"""Experiment B — ablation study.

Compares the full hybrid against one-component-replaced variants at equal
budget/seeds.  Operational replacements (temporary):
  * no ACO      -> random feasible path construction
  * no GA       -> random batch generation each generation
  * no NSGA-II  -> weighted-sum scalarised selection (w1=w2=0.5, pre-set scale)

Run from the repository root:

    python engine/scripts/run_experiment_b.py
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
from plot_utils import bar_with_error  # noqa: E402

from td_levelgen.runner import run_suite  # noqa: E402

SUITE = "B_ablation"

SPECS = [
    {"label": "hybrid_full", "method": "hybrid"},
    {"label": "no_aco", "method": "no_aco"},
    {"label": "no_ga", "method": "no_ga"},
    {"label": "no_nsga2", "method": "no_nsga2"},
]

DESCRIPTIONS = {
    "hybrid_full": "ACO + GA + NSGA-II",
    "no_aco": "random feasible path + GA + NSGA-II",
    "no_ga": "ACO + random batches + NSGA-II",
    "no_nsga2": "ACO + GA + weighted-sum selection",
}


def main() -> None:
    config, _root = setup()
    seeds = pilot_seeds(config)
    budget = pilot_budget(config)
    reference = pilot_reference_point(config)
    out_dir = EXPERIMENTS / SUITE
    print(f"Experiment B: {len(SPECS)} variants x {len(seeds)} seeds x {budget} evals")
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
            "descriptions": DESCRIPTIONS,
            "note": "Reference front pooled over all B archives (pilot proxy).",
        }
    )
    write_json(out_dir / "meta.json", meta)

    summary = {row["label"]: row for row in result["summary"]}
    full = summary.get("hybrid_full")
    deltas = []
    for spec in SPECS:
        row = summary.get(spec["label"])
        if not row:
            continue
        line = (
            f"  {spec['label']:12s} HV={row['hypervolume_mean']:.2f}±{row['hypervolume_std']:.2f} "
            f"IGD={row['igd_mean']:.3f} GD={row['gd_mean']:.3f} "
            f"feas={row['feasibility_rate_mean']:.3f}"
        )
        print(line)
        if full and spec["label"] != "hybrid_full":
            d_hv = row["hypervolume_mean"] - full["hypervolume_mean"]
            d_igd = row["igd_mean"] - full["igd_mean"]
            deltas.append(
                {
                    "variant": spec["label"],
                    "delta_hypervolume": d_hv,
                    "delta_igd": d_igd,
                    "delta_runtime": row["runtime_mean"] - full["runtime_mean"],
                    "description": DESCRIPTIONS[spec["label"]],
                }
            )
    if deltas:
        write_json(out_dir / "ablation_deltas.json", {"baseline": "hybrid_full", "deltas": deltas})

    labels = [s["label"] for s in SPECS if s["label"] in summary]
    bar_with_error(
        labels,
        [summary[l]["hypervolume_mean"] for l in labels],
        [summary[l]["hypervolume_std"] for l in labels],
        "Hypervolume",
        "Experiment B — ablation hypervolume",
        FIGURES / "B_hypervolume.png",
    )
    bar_with_error(
        labels,
        [summary[l]["igd_mean"] for l in labels],
        [summary[l]["igd_std"] for l in labels],
        "IGD (lower is better)",
        "Experiment B — ablation IGD",
        FIGURES / "B_igd.png",
    )
    print("wrote artifacts under", out_dir)


if __name__ == "__main__":
    main()
