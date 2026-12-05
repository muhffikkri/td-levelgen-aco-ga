"""Core domain types shared by the simulator, optimizer and validators."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Sequence, Tuple

Cell = Tuple[int, int]

ENEMY_TYPES: Tuple[str, ...] = ("B", "F", "T")
TOWER_TYPES: Tuple[str, ...] = ("basic", "sniper", "splash")


@dataclass(frozen=True)
class Batch:
    """One wave slot. ``count == 0`` means an empty batch."""

    type: str
    count: int

    def to_json(self) -> dict:
        return {"type": self.type if self.count > 0 else "B", "count": int(self.count)}


@dataclass(frozen=True)
class PathInfo:
    """Pre-computed geometry of an orthogonal polyline."""

    waypoints: Tuple[Cell, ...]
    segments: Tuple[Tuple[Cell, Cell, float], ...]
    cumulative: Tuple[float, ...]
    total_length: float
    internal_waypoints: int


def cell_distance(a: Cell, b: Cell) -> int:
    return abs(a[0] - b[0]) + abs(a[1] - b[1])


def euclidean(a: Cell, b: Cell) -> float:
    dx = a[0] - b[0]
    dy = a[1] - b[1]
    return (dx * dx + dy * dy) ** 0.5


def segment_cells(a: Cell, b: Cell) -> list[Cell]:
    """Return every grid cell on an orthogonal segment, endpoints included."""
    ax, ay = a
    bx, by = b
    if ax != bx and ay != by:
        raise ValueError(f"non-orthogonal segment {a}->{b}")
    if ax == bx:
        step = 1 if by >= ay else -1
        return [(ax, y) for y in range(ay, by + step, step)]
    step = 1 if bx >= ax else -1
    return [(x, ay) for x in range(ax, bx + step, step)]


def normalize_wave(raw_wave: Sequence[dict | Batch], slots: int = 3) -> tuple[Batch, ...]:
    batches: list[Batch] = []
    for item in raw_wave:
        if isinstance(item, Batch):
            batches.append(item)
        else:
            raw_type = str(item.get("type", "B")).upper()
            count = int(item.get("count", 0))
            if raw_type not in ENEMY_TYPES:
                raw_type = "B"
            batches.append(Batch(raw_type, count))
    if len(batches) < slots:
        batches.extend(Batch("B", 0) for _ in range(slots - len(batches)))
    return tuple(batches[:slots])


def normalize_waves(raw_waves: Sequence[Sequence[dict | Batch]], waves: int = 5, slots: int = 3) -> tuple[tuple[Batch, ...], ...]:
    out = [normalize_wave(w, slots) for w in raw_waves]
    while len(out) < waves:
        out.append(tuple(Batch("B", 0) for _ in range(slots)))
    return tuple(out[:waves])


def waves_to_json(waves: Sequence[Sequence[Batch]]) -> list[list[dict]]:
    return [[b.to_json() for b in wave] for wave in waves]


def wave_total(waves: Sequence[Sequence[Batch]]) -> int:
    return sum(b.count for wave in waves for b in wave)


def iter_batches(waves: Sequence[Sequence[Batch]]) -> Iterable[tuple[int, int, Batch]]:
    for wi, wave in enumerate(waves):
        for bi, batch in enumerate(wave):
            yield wi, bi, batch
