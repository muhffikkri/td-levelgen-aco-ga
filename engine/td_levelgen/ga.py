"""Batch-genome operators for the GA component.

The pilot repair procedure is deterministic and applied to the whole genome at
once (``spec/experiments.md``):

1. clamp every slot count to ``0..max_count_per_batch``;
2. if a wave total is below its minimum, set its first slot to 1;
3. if a wave total exceeds its maximum, reduce slots 3 -> 1 until it fits;
4. if the level total is below the minimum, add round-robin over wave/slot
   order on slots below the per-slot and per-wave caps;
5. if the level total exceeds the maximum, reduce in reverse wave/slot order
   on waves whose total is above the per-wave minimum.
"""

from __future__ import annotations

import random
from typing import Any, Sequence

from .domain import ENEMY_TYPES, Batch

EPS = 1e-12
COUNT_DELTAS = (-3, -2, -1, 1, 2, 3)


def _slots_from_waves(
    waves: Sequence[Sequence[Batch]],
    wave_count: int,
    slots_per_wave: int,
) -> list[list[Any]]:
    slots: list[list[Any]] = []
    for wi in range(wave_count):
        wave = waves[wi] if wi < len(waves) else ()
        for bi in range(slots_per_wave):
            batch = wave[bi] if bi < len(wave) else Batch("B", 0)
            etype = batch.type if batch.type in ENEMY_TYPES else "B"
            slots.append([etype, int(batch.count)])
    return slots


def _waves_from_slots(
    slots: Sequence[Sequence[Any]],
    waves: int,
    slots_per_wave: int,
) -> tuple[tuple[Batch, ...], ...]:
    out: list[tuple[Batch, ...]] = []
    index = 0
    for _wave in range(waves):
        row: list[Batch] = []
        for _slot in range(slots_per_wave):
            etype, count = slots[index]
            index += 1
            row.append(Batch(etype if count > 0 else "B", int(count)))
        out.append(tuple(row))
    return tuple(out)


def _wave_totals(slots: Sequence[Sequence[Any]], slots_per_wave: int = 3) -> list[int]:
    return [
        sum(int(slots[i][1]) for i in range(start, start + slots_per_wave))
        for start in range(0, len(slots), slots_per_wave)
    ]


def repair_waves(
    waves: Sequence[Sequence[Batch]],
    config: dict[str, Any],
    rng: random.Random | None = None,
) -> tuple[tuple[Batch, ...], ...]:
    """Apply the frozen, deterministic pilot repair rules."""
    del rng  # reserved for a future recorded-RNG repair; this procedure is deterministic
    max_count = int(config["waves"]["max_count_per_batch"])
    min_wave = int(config["waves"].get("min_total_per_wave", 1))
    max_wave = int(config["waves"].get("max_total_per_wave", 20))
    min_total = int(config["waves"].get("min_total_enemies", 25))
    max_total = int(config["waves"]["max_total_enemies"])
    slots_per_wave = int(config["waves"].get("batches_per_wave", 3))
    wave_count = int(config["waves"].get("count", 5))
    slots = _slots_from_waves(waves, wave_count, slots_per_wave)

    # 1) Per-slot clamp.
    for slot in slots:
        slot[1] = max(0, min(max_count, int(slot[1])))

    # 2) / 3) Per-wave bounds.
    for wi in range(wave_count):
        start = wi * slots_per_wave
        total = sum(int(slots[i][1]) for i in range(start, start + slots_per_wave))
        if total < min_wave:
            slots[start][1] = max(int(slots[start][1]), min_wave)
            total = sum(int(slots[i][1]) for i in range(start, start + slots_per_wave))
        if total > max_wave:
            for offset in range(slots_per_wave - 1, -1, -1):
                index = start + offset
                while total > max_wave and int(slots[index][1]) > 0:
                    slots[index][1] = int(slots[index][1]) - 1
                    total -= 1

    total = sum(int(slot[1]) for slot in slots)

    # 4) Level minimum: round-robin forward over wave/slot order.
    if total < min_total:
        order = list(range(len(slots)))
        while total < min_total:
            progressed = False
            for wi in range(wave_count):
                start = wi * slots_per_wave
                wave_total = sum(int(slots[i][1]) for i in range(start, start + slots_per_wave))
                for offset in range(slots_per_wave):
                    index = start + offset
                    if total >= min_total:
                        break
                    if int(slots[index][1]) >= max_count:
                        continue
                    if wave_total >= max_wave:
                        continue
                    slots[index][1] = int(slots[index][1]) + 1
                    wave_total += 1
                    total += 1
                    progressed = True
            if not progressed:
                break
        del order

    # 5) Level maximum: round-robin reverse over wave/slot order.
    if total > max_total:
        while total > max_total:
            progressed = False
            for wi in range(wave_count - 1, -1, -1):
                start = wi * slots_per_wave
                wave_total = sum(int(slots[i][1]) for i in range(start, start + slots_per_wave))
                for offset in range(slots_per_wave - 1, -1, -1):
                    index = start + offset
                    if total <= max_total:
                        break
                    if int(slots[index][1]) <= 0:
                        continue
                    if wave_total <= min_wave:
                        continue
                    slots[index][1] = int(slots[index][1]) - 1
                    wave_total -= 1
                    total -= 1
                    progressed = True
            if not progressed:
                break

    for slot in slots:
        slot[1] = max(0, min(max_count, int(slot[1])))
    return _waves_from_slots(slots, wave_count, slots_per_wave)


def random_waves(
    rng: random.Random,
    config: dict[str, Any],
    empty_probability: float = 0.28,
) -> tuple[tuple[Batch, ...], ...]:
    max_count = int(config["waves"]["max_count_per_batch"])
    wave_count = int(config["waves"].get("count", 5))
    slots_per_wave = int(config["waves"].get("batches_per_wave", 3))
    waves: list[list[Batch]] = []
    for _ in range(wave_count):
        row: list[Batch] = []
        for _ in range(slots_per_wave):
            if rng.random() < empty_probability:
                row.append(Batch("B", 0))
                continue
            etype = rng.choice(ENEMY_TYPES)
            count = rng.randint(1, max_count)
            row.append(Batch(etype, count))
        waves.append(row)
    return repair_waves(waves, config)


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
    p_type: float = 0.1,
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
                delta = rng.choice(COUNT_DELTAS)
                count = max(0, min(max_count, count + delta))
            row.append(Batch(etype if count > 0 else "B", count))
        out.append(row)
    return repair_waves(out, config)


def waves_signature(waves: Sequence[Sequence[Batch]]) -> tuple[tuple[str, int], ...]:
    return tuple((b.type, b.count) for wave in waves for b in wave)


def waves_total(waves: Sequence[Sequence[Batch]]) -> int:
    return sum(b.count for wave in waves for b in wave)


def waves_to_json(waves: Sequence[Sequence[Batch]]) -> list[list[dict]]:
    return [[{"type": b.type if b.count > 0 else "B", "count": b.count} for b in wave] for wave in waves]
