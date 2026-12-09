"""Shared setup for experiment scripts."""

from __future__ import annotations

import json
import platform
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from td_levelgen.config import config_fingerprint, load_config  # noqa: E402

ARTIFACTS = ROOT / "artifacts"
EXPERIMENTS = ARTIFACTS / "experiments"
FIGURES = ARTIFACTS / "figures"


def setup():
    config = load_config()
    EXPERIMENTS.mkdir(parents=True, exist_ok=True)
    FIGURES.mkdir(parents=True, exist_ok=True)
    return config, ROOT


def environment_info(config: dict) -> dict:
    return {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "python_version": platform.python_version(),
        "platform": platform.platform(),
        "config_fingerprint": config_fingerprint(config),
        "prototype_version": config.get("prototype_version"),
        "config_status": config.get("status"),
    }


def pilot_seeds(config: dict) -> list[int]:
    """Pilot replication seeds, taken from the frozen config (not hardcoded)."""
    research = config.get("research", {})
    seeds = research.get("seeds")
    if seeds:
        return [int(s) for s in seeds]
    return [int(research.get("default_seed", 0))]


def pilot_budget(config: dict) -> int:
    """Evaluation budget per run from the frozen config."""
    return int(config["research"]["evaluation_budget"])


def pilot_reference_point(config: dict) -> tuple[float, float]:
    """Hypervolume reference point from the frozen config."""
    point = config["research"]["reference_point"]
    return (float(point[0]), float(point[1]))


def write_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        json.dump(payload, fh, indent=2, ensure_ascii=False)
        fh.write("\n")


def read_json(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)
