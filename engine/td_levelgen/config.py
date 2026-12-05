"""Configuration loading and validation.

All research runs must be driven by a frozen JSON configuration.  The
configuration carries an explicit ``temporary_assumptions`` block so that TBD
values used operationally are never confused with confirmed decisions.
"""

from __future__ import annotations

import copy
import hashlib
import json
from pathlib import Path
from typing import Any

from .domain import ENEMY_TYPES, TOWER_TYPES, Cell

DEFAULT_CONFIG_PATH = Path(__file__).resolve().parent.parent / "configs" / "frozen_config.json"


class ConfigError(ValueError):
    pass


def load_config(path: str | Path | None = None) -> dict[str, Any]:
    cfg_path = Path(path) if path is not None else DEFAULT_CONFIG_PATH
    with cfg_path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def save_config(config: dict[str, Any], path: str | Path) -> None:
    out = Path(path)
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", encoding="utf-8") as fh:
        json.dump(config, fh, indent=2, ensure_ascii=False)
        fh.write("\n")


def config_fingerprint(config: dict[str, Any]) -> str:
    blob = json.dumps(config, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(blob).hexdigest()[:16]


def clone_config(config: dict[str, Any]) -> dict[str, Any]:
    return copy.deepcopy(config)


def _cell(value: Any) -> Cell:
    if not isinstance(value, (list, tuple)) or len(value) != 2:
        raise ValueError(f"invalid cell: {value!r}")
    return int(value[0]), int(value[1])


def tower_layout(config: dict[str, Any]) -> list[dict[str, Any]]:
    return list(config["towers"]["layout"])


def tower_cells(config: dict[str, Any]) -> set[Cell]:
    return {_cell(t["cell"]) for t in tower_layout(config)}


def validate_config(config: dict[str, Any]) -> list[str]:
    """Return a list of human-readable validation errors (empty == valid)."""
    errors: list[str] = []
    try:
        env = config["environment"]
        grid = env["grid"]
        width, height = int(grid["width"]), int(grid["height"])
        spawn = _cell(env["spawn"])
        base = _cell(env["base"])
    except Exception as exc:  # noqa: BLE001 - validation should collect errors
        return [f"environment block invalid: {exc}"]

    def in_bounds(c: Cell) -> bool:
        return 0 <= c[0] < width and 0 <= c[1] < height

    if not in_bounds(spawn):
        errors.append(f"spawn out of bounds: {spawn}")
    if not in_bounds(base):
        errors.append(f"base out of bounds: {base}")
    if spawn == base:
        errors.append("spawn and base must differ")
    if int(env.get("base_hp", 0)) <= 0:
        errors.append("base_hp must be positive")

    region = env.get("region", {})
    if region and int(region.get("size", 0)) <= 0:
        errors.append("region.size must be positive")

    towers = config.get("towers", {})
    types = towers.get("types", {})
    for name in TOWER_TYPES:
        if name not in types:
            errors.append(f"missing tower type: {name}")
            continue
        t = types[name]
        for key in ("damage", "range", "fire_rate"):
            if float(t.get(key, 0)) <= 0:
                errors.append(f"tower {name}.{key} must be positive")
        if t.get("kind", "single") not in ("single", "splash"):
            errors.append(f"tower {name}.kind must be single or splash")
        if t.get("kind") == "splash" and float(t.get("splash_radius", 0)) <= 0:
            errors.append(f"tower {name}.splash_radius must be positive")

    layout = towers.get("layout", [])
    roster = towers.get("roster", {})
    counts: dict[str, int] = {}
    seen: set[Cell] = set()
    for tower in layout:
        tname = str(tower.get("type", ""))
        if tname not in TOWER_TYPES:
            errors.append(f"unknown tower type in layout: {tname!r}")
            continue
        counts[tname] = counts.get(tname, 0) + 1
        try:
            c = _cell(tower["cell"])
        except Exception as exc:  # noqa: BLE001
            errors.append(f"tower cell invalid: {exc}")
            continue
        if not in_bounds(c):
            errors.append(f"tower out of bounds: {c}")
        if c in seen:
            errors.append(f"duplicate tower cell: {c}")
        if c in (spawn, base):
            errors.append(f"tower cannot be on spawn/base: {c}")
        seen.add(c)
    for tname, expected in roster.items():
        if counts.get(tname, 0) != int(expected):
            errors.append(f"tower roster mismatch for {tname}: {counts.get(tname, 0)} != {expected}")

    enemies = config.get("enemies", {})
    for etype in ENEMY_TYPES:
        if etype not in enemies:
            errors.append(f"missing enemy type: {etype}")
            continue
        e = enemies[etype]
        if float(e.get("hp", 0)) <= 0:
            errors.append(f"enemy {etype}.hp must be positive")
        if float(e.get("speed", 0)) <= 0:
            errors.append(f"enemy {etype}.speed must be positive")
        if int(e.get("base_damage", 0)) < 0:
            errors.append(f"enemy {etype}.base_damage must be non-negative")

    path_cfg = config.get("path", {})
    k_min = int(path_cfg.get("k_min", 0))
    k_max = int(path_cfg.get("k_max", 0))
    if k_min < 0 or k_max < k_min:
        errors.append(f"invalid waypoint bounds k_min={k_min} k_max={k_max}")

    waves = config.get("waves", {})
    if int(waves.get("count", 0)) != 5:
        errors.append("waves.count must be 5 for the frozen design")
    if int(waves.get("batches_per_wave", 0)) != 3:
        errors.append("waves.batches_per_wave must be 3 for the frozen design")
    if int(waves.get("max_count_per_batch", 0)) <= 0:
        errors.append("waves.max_count_per_batch must be positive")
    if int(waves.get("max_total_enemies", 0)) <= 0:
        errors.append("waves.max_total_enemies must be positive")

    sim = config.get("simulation", {})
    if abs(float(sim.get("spawn_interval", 0)) - 1.0) > 1e-9:
        errors.append("simulation.spawn_interval must be 1.0 (confirmed decision)")
    for key in ("dt", "timeout"):
        if float(sim.get(key, 0)) <= 0:
            errors.append(f"simulation.{key} must be positive")
    if float(sim.get("wave_gap", -1)) < 0:
        errors.append("simulation.wave_gap must be non-negative")
    if int(sim.get("base_hp_target", -1)) < 0:
        errors.append("simulation.base_hp_target must be non-negative")

    obj = config.get("objectives", {})
    if float(obj.get("exposure_sample_step", 0)) <= 0:
        errors.append("objectives.exposure_sample_step must be positive")

    return errors


def require_valid_config(config: dict[str, Any]) -> None:
    errors = validate_config(config)
    if errors:
        raise ConfigError("; ".join(errors))
