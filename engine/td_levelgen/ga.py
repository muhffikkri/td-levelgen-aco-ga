"""Batch-genome operators for the GA component."""

from __future__ import annotations

import random
from typing import Any, Sequence

from .domain import ENEMY_TYPES, Batch

EPS = 1e-12


def clamp_count(value: int, config: dict[str, Any]) -> int:
    lo = 0
    hi = int(config["waves"]["max_count_per_batch"])
    return max(lo, min(hi, int(value)))


def repair_waves(
    waves: Sequence[Sequence[Batch]],
    config: dict[str, Any],
    rng: random.Random,
) -> tuple[tuple[Batch, ...], ...]:
    max_count = int(config["waves"]["max_count_per_batch"])
    max_total = int(config["waves"]["max_total_enemies"])
    min_total = int(config["waves"].get("min_total_enemies", 0))
    slots = [[b.type if b.type in ENEMY_TYPES else "B", max(0, min(max_count, int(b.count)))] for wave in waves for b in wave]
    total = sum(c for _t, c in slots)

    while total > max_total:
        candidates = [i for i, (_t, c) in enumerate(slots) if c > 0]
        if not candidates:
            break
        idx = candidates[rng.randrange(len(candidates))]
        slots[idx][1] -= 1
        total -= 1

    guard = 0
    while total < min_total and guard < min_total * 20:
        guard += 1
        candidates = [i for i, (_t, c) in enumerate(slots) if c < max_count]
        if not candidates:
            break
        idx = candidates[rng.randrange(len(candidates))]
        slots[idx][1] += 1
        total += 1

    out: list[tuple[Batch, ...]] = []
    bi = 0
    for _wave in range(5):
        row = []
        for _slot in range(3):
            t, c = slots[bi]
            bi += 1
            row.append(Batch(t if c > 0 else "B", c))
        out.append(tuple(row))
    return tuple(out)


def random_waves(
    rng: random.Random,
    config: dict[str, Any],
    empty_probability: float = 0.28,
) -> tuple[tuple[Batch, ...], ...]:
    max_count = int(config["waves"]["max_count_per_batch"])
    waves: list[list[Batch]] = []
    for _ in range(5):
        row: list[Batch] = []
        for _ in range(3):
            if rng.random() < empty_probability:
                row.append(Batch("B", 0))
                continue
            etype = rng.choice(ENEMY_TYPES)
            count = rng.randint(1, max_count)
            row.append(Batch(etype, count))
        waves.append(row)
    return repair_waves(waves, config, rng)


def crossover_waves(
    parent_a: Sequence[Sequence[Batch]],
    parent_b: Sequence[Sequence[Batch]],
    rng: random.Random,
) -> tuple[tuple[Batch, ...], ...]:
    """Uniform crossover at batch-block level keeps ``(type, count)`` intact."""
    child: list[tuple[Batch, ...]] = []
    for wave_a, wave_b in zip(parent_a, parent_b):
        row: list[Batch] = []
        for batch_a, batch_b in zip(wave_a, wave_b):
            row.append(batch_a if rng.random() < 0.5 else batch_b)
        child.append(tuple(row))
    return tuple(child)


def mutate_waves(
    waves: Sequence[Sequence[Batch]],
    config: dict[str, Any],
    rng: random.Random,
    p_type: float = 0.05,
    p_count: float = 0.1,
) -> tuple[tuple[Batch, ...], ...]:
    max_count = int(config["waves"]["max_count_per_batch"])
    out: list[list[Batch]] = []
    for wave in waves:
        row: list[Batch] = []
        for batch in wave:
            etype = batch.type
            count = batch.count
            if rng.random() < p_type:
                choices = [t for t in ENEMY_TYPES if t != etype]
                etype = rng.choice(choices)
            if rng.random() < p_count:
                if count == 0 and rng.random() < 0.5:
                    count = rng.randint(1, min(5, max_count))
                else:
                    delta = rng.choice((-2, -1, 1, 2))
                    count = max(0, min(max_count, count + delta))
            row.append(Batch(etype if count > 0 else "B", count))
        out.append(row)
    return repair_waves(out, config, rng)


def waves_signature(waves: Sequence[Sequence[Batch]]) -> tuple[tuple[str, int], ...]:
    return tuple((b.type, b.count) for wave in waves for b in wave)


def waves_total(waves: Sequence[Sequence[Batch]]) -> int:
    return sum(b.count for wave in waves for b in wave)


def waves_to_json(waves: Sequence[Sequence[Batch]]) -> list[list[dict]]:
    return [[{"type": b.type if b.count > 0 else "B", "count": b.count} for b in wave] for wave in waves]
