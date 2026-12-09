"""Quick manual probe used during implementation (not part of the protocol)."""

from __future__ import annotations

import json
import random
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from td_levelgen.config import load_config, validate_config  # noqa: E402
from td_levelgen.domain import Batch  # noqa: E402
from td_levelgen.objectives import evaluate_level  # noqa: E402
from td_levelgen.path import PathSpace, coverage_details, exposure, path_length  # noqa: E402


def main() -> None:
    cfg = load_config()
    print("config valid:", not validate_config(cfg), validate_config(cfg))
    space = PathSpace(cfg)
    canonical = space.canonical_path()
    print("canonical path:", canonical)
    print("coverage:", [(d["id"], d["count"]) for d in coverage_details(canonical, cfg)])
    rng = random.Random(0)
    paths = space.all_paths_sample(rng, 10)
    print("sampled paths:", len(paths))
    for p in paths[:10]:
        print("  E=%.3f len=%.0f" % (exposure(p, cfg), path_length(p)), p)

    def waves(pattern):
        out = []
        for si in range(5):
            t, n = pattern[si % len(pattern)]
            out.append([Batch(t, n), Batch("B", 0), Batch("B", 0)])
        return out

    cases = {
        "empty": [[Batch("B", 0) for _ in range(3)] for _ in range(5)],
        "straight_basic": waves([("B", 5)]),
        "mixed_5x": waves([("B", 5), ("F", 4), ("T", 2)]),
        "heavy": waves([("B", 10), ("F", 8), ("T", 5)]),
        "tank": waves([("T", 5)]),
    }
    for name, wv in cases.items():
        t0 = time.perf_counter()
        res = evaluate_level(canonical, wv, cfg)
        dt = time.perf_counter() - t0
        s = res["simulation"]
        o = res["objectives"]
        print(
            f"{name:14s} f1={o['f1']:.2f} f2={o['f2']:.3f} E={o['exposure']:.3f} "
            f"hp={s['base_hp_final']:.0f} spawn={s['spawned']} kill={s['killed']} "
            f"leak={s['leaked']} t={s['duration']:.1f} end={s['end_reason']} dt={dt*1000:.1f}ms"
        )

    # timing benchmark with random feasible paths and random waves
    rng = random.Random(1)
    t0 = time.perf_counter()
    n = 30
    for i in range(n):
        p = space.random_path(rng)
        wv = []
        for _ in range(5):
            row = []
            for _ in range(3):
                if rng.random() < 0.3:
                    row.append(Batch("B", 0))
                else:
                    row.append(Batch(rng.choice("BFT"), rng.randint(1, 8)))
            wv.append(row)
        evaluate_level(p, wv, cfg)
    dt = time.perf_counter() - t0
    print(f"benchmark {n} evals: {dt:.2f}s ({dt/n*1000:.1f} ms/eval)")


if __name__ == "__main__":
    main()
