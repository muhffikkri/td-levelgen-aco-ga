"""Short smoke test for the optimization algorithms (development only)."""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from td_levelgen.algorithms import run_algorithm  # noqa: E402
from td_levelgen.config import load_config, validate_config  # noqa: E402
from td_levelgen.metrics import hypervolume_2d  # noqa: E402


def params(cfg):
    research = cfg["research"]
    return {
        "population_size": research["population_size"],
        "aco_alpha": research["aco_alpha"],
        "aco_beta": research["aco_beta"],
        "aco_rho": research["aco_rho"],
        "aco_q": research["aco_q"],
        "ga_mutation_type": research["ga_mutation_type"],
        "ga_mutation_count": research["ga_mutation_count"],
        "archive_max_size": research["archive_max_size"],
        "reference_point": list(research["reference_point"]),
        "weighted_sum_w1": research["weighted_sum_w1"],
        "weighted_sum_w2": research["weighted_sum_w2"],
        "weighted_sum_f1_scale": research["weighted_sum_f1_scale"],
        "weighted_sum_f2_scale": research["weighted_sum_f2_scale"],
    }


def main():
    cfg = load_config()
    assert not validate_config(cfg), validate_config(cfg)
    p = params(cfg)
    for method in ("hybrid", "nsga2", "spea2", "random", "no_aco", "no_ga", "no_nsga2"):
        t0 = time.perf_counter()
        result, ev = run_algorithm(method, cfg, p, seed=0, budget=60)
        dt = time.perf_counter() - t0
        archive = result["archive"]
        hv = hypervolume_2d(archive, tuple(p["reference_point"]))
        print(
            f"{method:10s} evals={result['evaluations']:3d} archive={len(archive):3d} "
            f"hv={hv:8.2f} feas={result['feasibility_rate']:.2f} gens={len(result['generations'])} "
            f"time={dt:.2f}s"
        )
        if archive:
            best_f1 = min(a["objectives"][0] for a in archive)
            best_f2 = min(a["objectives"][1] for a in archive)
            print(f"           best_f1={best_f1:.2f} best_f2={best_f2:.3f}")

    # determinism check
    r1, _ = run_algorithm("hybrid", cfg, p, seed=7, budget=40)
    r2, _ = run_algorithm("hybrid", cfg, p, seed=7, budget=40)
    same = json.dumps(r1["archive"], sort_keys=True) == json.dumps(r2["archive"], sort_keys=True)
    print("deterministic archive for seed 7:", same)


if __name__ == "__main__":
    main()
