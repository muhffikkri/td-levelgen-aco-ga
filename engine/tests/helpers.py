"""Shared test helpers."""

from __future__ import annotations

import copy
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from td_levelgen.config import load_config  # noqa: E402


def frozen_config() -> dict:
    return copy.deepcopy(load_config(ROOT / "engine" / "configs" / "frozen_config.json"))


def config_without_towers(config: dict) -> dict:
    cfg = copy.deepcopy(config)
    cfg["towers"]["layout"] = []
    cfg["towers"]["roster"] = {"basic": 0, "sniper": 0, "splash": 0}
    return cfg


def reference_cases() -> list[dict]:
    with (ROOT / "engine" / "tests" / "reference_cases.json").open("r", encoding="utf-8") as fh:
        return json.load(fh)["cases"]


def reference_expected() -> dict:
    with (ROOT / "engine" / "tests" / "reference_expected.json").open("r", encoding="utf-8") as fh:
        return json.load(fh)["cases"]
