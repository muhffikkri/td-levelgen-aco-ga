"""Shared experiment runner: reproducible suites, metrics and artifacts."""

from __future__ import annotations

import csv
import json
import statistics
import time
from pathlib import Path
from typing import Any, Iterable, Sequence

from .algorithms import run_algorithm
from .metrics import (
    finite_points,
    hypervolume_2d,
    metrics_for_archive,
    reference_front,
)

# Pilot reference point (minimisation), frozen before runs: f1 <= 80 and f2 <= 0.
REFERENCE_POINT = (81.0, 1.0)

METRIC_KEYS = ["hypervolume", "igd", "gd", "spacing", "spread", "front_size", "best_f1", "best_f2"]


def default_params(config: dict[str, Any], overrides: dict[str, Any] | None = None) -> dict[str, Any]:
    r = config["research"]
    params = {
        "population_size": r["population_size"],
        "max_generations": r["max_generations"],
        "aco_alpha": r["aco_alpha"],
        "aco_beta": r["aco_beta"],
        "aco_rho": r["aco_rho"],
        "aco_q": r["aco_q"],
        "ga_crossover": r.get("ga_crossover", 0.8),
        "ga_mutation_type": r["ga_mutation_type"],
        "ga_mutation_count": r["ga_mutation_count"],
        "archive_max_size": r["archive_max_size"],
        "reference_point": list(r.get("reference_point", REFERENCE_POINT)),
        "weighted_sum_w1": r.get("weighted_sum_w1", 0.5),
        "weighted_sum_w2": r.get("weighted_sum_w2", 0.5),
        "weighted_sum_f1_scale": r.get("weighted_sum_f1_scale", 80.0),
        "weighted_sum_f2_scale": r.get("weighted_sum_f2_scale", 94.2),
    }
    if overrides:
        params.update(overrides)
    return params


def _write_csv(path: Path, rows: Sequence[dict[str, Any]], fieldnames: Sequence[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(fieldnames))
        writer.writeheader()
        for row in rows:
            writer.writerow({k: row.get(k) for k in fieldnames})


def _aggregate(rows: Sequence[dict[str, Any]], group_key: str) -> list[dict[str, Any]]:
    groups: dict[str, list[dict[str, Any]]] = {}
    for row in rows:
        groups.setdefault(str(row[group_key]), []).append(row)
    out: list[dict[str, Any]] = []
    for label, members in groups.items():
        record: dict[str, Any] = {
            "label": label,
            "method": members[0]["method"],
            "runs": len(members),
        }
        for key in METRIC_KEYS + ["runtime", "feasibility_rate", "evaluations"]:
            values = [float(m[key]) for m in members if m.get(key) is not None]
            if not values:
                continue
            record[f"{key}_mean"] = statistics.fmean(values)
            record[f"{key}_std"] = statistics.pstdev(values) if len(values) > 1 else 0.0
            record[f"{key}_min"] = min(values)
            record[f"{key}_max"] = max(values)
        out.append(record)
    return out


def run_suite(
    config: dict[str, Any],
    specs: Sequence[dict[str, Any]],
    seeds: Sequence[int],
    budget: int,
    out_dir: str | Path,
    suite_name: str,
    reference_point: tuple[float, float] = REFERENCE_POINT,
) -> dict[str, Any]:
    """Run every (spec, seed) pair once at an equal evaluation budget.

    ``spec`` is ``{"label", "method", "overrides"?}``.  The reference front is
    the pooled nondominated set over *all* archives in the suite (a documented
    pilot proxy for the unknown true front).
    """
    out = Path(out_dir)
    raw_dir = out / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    base_params = default_params(config)

    runs: list[dict[str, Any]] = []
    for spec in specs:
        params = dict(base_params)
        params.update(spec.get("overrides", {}))
        for seed in seeds:
            t0 = time.perf_counter()
            result, _evaluator = run_algorithm(spec["method"], config, params, int(seed), int(budget))
            runtime = time.perf_counter() - t0
            run = {
                "label": spec["label"],
                "method": spec["method"],
                "seed": int(seed),
                "params": params,
                "result": result,
                "runtime": runtime,
            }
            runs.append(run)
            payload = {
                "suite": suite_name,
                "label": spec["label"],
                "method": spec["method"],
                "seed": int(seed),
                "budget": int(budget),
                "runtime_seconds": runtime,
                "params": params,
                "research": config.get("research", {}),
                "result": result,
            }
            with (raw_dir / f"{spec['label']}_seed{seed}.json").open("w", encoding="utf-8") as fh:
                json.dump(payload, fh, indent=2, ensure_ascii=False)
                fh.write("\n")

    # Reference front pooled over every archive in the suite.
    ref = reference_front([run["result"]["archive"] for run in runs])
    ref_points = sorted(ref)

    rows: list[dict[str, Any]] = []
    for run in runs:
        metrics = metrics_for_archive(run["result"]["archive"], ref, reference_point)
        archive = run["result"]["archive"]
        rows.append(
            {
                "suite": suite_name,
                "label": run["label"],
                "method": run["method"],
                "seed": run["seed"],
                "evaluations": run["result"]["evaluations"],
                "feasibility_rate": run["result"]["feasibility_rate"],
                "runtime": run["runtime"],
                **{k: metrics.get(k) for k in METRIC_KEYS},
                "archive_size": len(archive),
                "min_f1": min((ind["objectives"][0] for ind in archive), default=None),
                "min_f2": min((ind["objectives"][1] for ind in archive), default=None),
            }
        )

    summary = _aggregate(rows, "label")
    _write_csv(
        out / "runs.csv",
        rows,
        [
            "suite", "label", "method", "seed", "evaluations", "feasibility_rate",
            "runtime", *METRIC_KEYS, "archive_size", "min_f1", "min_f2",
        ],
    )
    summary_fields = ["label", "method", "runs"]
    for key in METRIC_KEYS + ["runtime", "feasibility_rate", "evaluations"]:
        summary_fields.extend([f"{key}_mean", f"{key}_std", f"{key}_min", f"{key}_max"])
    _write_csv(out / "summary.csv", summary, summary_fields)

    config_payload = {
        "suite": suite_name,
        "budget": int(budget),
        "seeds": list(seeds),
        "reference_point": list(reference_point),
        "specs": [
            {"label": s["label"], "method": s["method"], "overrides": s.get("overrides", {})}
            for s in specs
        ],
        "default_params": base_params,
        "reference_front": ref_points,
        "reference_front_size": len(ref_points),
    }
    with (out / "config.json").open("w", encoding="utf-8") as fh:
        json.dump(config_payload, fh, indent=2, ensure_ascii=False)
        fh.write("\n")

    return {"runs": runs, "rows": rows, "summary": summary, "reference": ref_points}


def load_raw_runs(directory: str | Path) -> list[dict[str, Any]]:
    out = []
    for path in sorted(Path(directory).glob("*.json")):
        with path.open("r", encoding="utf-8") as fh:
            out.append(json.load(fh))
    return out


def representative_solutions(archive: Sequence[dict[str, Any]]) -> dict[str, Any]:
    """Pick min-f1, min-f2 and a balanced knee from a nondominated archive."""
    items = [item for item in archive if item.get("feasible", True)]
    if not items:
        return {}
    f1_min = min(items, key=lambda i: (i["objectives"][0], i["objectives"][1]))
    f2_min = min(items, key=lambda i: (i["objectives"][1], i["objectives"][0]))
    f1s = [i["objectives"][0] for i in items]
    f2s = [i["objectives"][1] for i in items]
    span1 = max(f1s) - min(f1s) or 1.0
    span2 = max(f2s) - min(f2s) or 1.0
    knee = min(
        items,
        key=lambda i: ((i["objectives"][0] - min(f1s)) / span1) ** 2
        + ((i["objectives"][1] - min(f2s)) / span2) ** 2,
    )
    return {"min_f1": f1_min, "min_f2": f2_min, "knee": knee}
