"""Reproduce everything: config, parity data, acceptance, experiments A-D.

Run from the repository root:

    python engine/scripts/run_all.py

This regenerates the frozen config and parity data first (deterministic), then
runs acceptance gates and all four experiments.  Experiment A must finish before
D, because D reuses A's hybrid archives.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PY = sys.executable

STEPS = [
    ("frozen config", [PY, "engine/scripts/build_frozen_config.py"]),
    ("prototype config", [PY, "engine/scripts/export_prototype_config.py"]),
    ("parity data", [PY, "engine/scripts/generate_parity_data.py"]),
    ("acceptance gates", [PY, "engine/scripts/run_acceptance.py"]),
    ("experiment A", [PY, "engine/scripts/run_experiment_a.py"]),
    ("experiment B", [PY, "engine/scripts/run_experiment_b.py"]),
    ("experiment C", [PY, "engine/scripts/run_experiment_c.py"]),
    ("experiment D", [PY, "engine/scripts/run_experiment_d.py"]),
]


def main() -> None:
    for name, cmd in STEPS:
        print(f"\n=== {name} ===", flush=True)
        proc = subprocess.run(cmd, cwd=str(ROOT))
        if proc.returncode != 0:
            raise SystemExit(f"step '{name}' failed with code {proc.returncode}")
    print("\nAll steps completed.")


if __name__ == "__main__":
    main()
