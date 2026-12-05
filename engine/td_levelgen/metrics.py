"""Pareto-quality metrics for two minimisation objectives."""

from __future__ import annotations

import math
import statistics
from typing import Any, Iterable, Sequence

EPS = 1e-12


def _point(ind_or_point: Any) -> tuple[float, float]:
    if hasattr(ind_or_point, "objectives"):
        return float(ind_or_point.objectives[0]), float(ind_or_point.objectives[1])
    if isinstance(ind_or_point, dict) and "objectives" in ind_or_point:
        obj = ind_or_point["objectives"]
        return float(obj[0]), float(obj[1])
    return float(ind_or_point[0]), float(ind_or_point[1])


def finite_points(items: Iterable[Any]) -> list[tuple[float, float]]:
    pts = []
    for item in items:
        f1, f2 = _point(item)
        if math.isfinite(f1) and math.isfinite(f2):
            pts.append((f1, f2))
    return pts


def pareto_filter(points: Iterable[Any]) -> list[tuple[float, float]]:
    pts = sorted(set((round(f1, 10), round(f2, 10)) for f1, f2 in finite_points(points)))
    front: list[tuple[float, float]] = []
    best_f2 = float("inf")
    for f1, f2 in pts:
        if f2 < best_f2 - EPS:
            front.append((f1, f2))
            best_f2 = f2
    return front


def hypervolume_2d(points: Iterable[Any], reference: tuple[float, float]) -> float:
    """Exact 2-D hypervolume for minimisation with a fixed reference point."""
    ref1, ref2 = float(reference[0]), float(reference[1])
    front = [
        (f1, f2)
        for f1, f2 in pareto_filter(points)
        if f1 < ref1 - EPS and f2 < ref2 - EPS
    ]
    if not front:
        return 0.0
    front.sort(key=lambda p: p[0])
    hv = (ref1 - front[0][0]) * (ref2 - front[0][1])
    for i in range(1, len(front)):
        prev_f2 = front[i - 1][1]
        f1, f2 = front[i]
        if prev_f2 > f2 + EPS:
            hv += (ref1 - f1) * (prev_f2 - f2)
    return hv


def _nearest(point: tuple[float, float], others: Sequence[tuple[float, float]]) -> float:
    if not others:
        return float("inf")
    return min(math.dist(point, other) for other in others)


def igd(front: Iterable[Any], reference_front: Iterable[Any]) -> float:
    pts = finite_points(front)
    ref = finite_points(reference_front)
    if not pts or not ref:
        return float("inf")
    return sum(_nearest(r, pts) for r in ref) / len(ref)


def gd(front: Iterable[Any], reference_front: Iterable[Any]) -> float:
    pts = finite_points(front)
    ref = finite_points(reference_front)
    if not pts or not ref:
        return float("inf")
    return sum(_nearest(p, ref) for p in pts) / len(pts)


def spacing(front: Iterable[Any]) -> float:
    pts = sorted(set(finite_points(front)))
    if len(pts) < 2:
        return 0.0
    nearest = [_nearest(p, [q for q in pts if q != p]) for p in pts]
    return statistics.pstdev(nearest)


def spread(front: Iterable[Any], reference_front: Iterable[Any] | None = None) -> float:
    pts = sorted(set(finite_points(front)))
    if len(pts) < 2:
        return 0.0
    consecutive = [math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
    mean_d = statistics.fmean(consecutive) if consecutive else 0.0
    ref = sorted(set(finite_points(reference_front))) if reference_front is not None else []
    d_first = _nearest(pts[0], ref) if ref else (consecutive[0] if consecutive else 0.0)
    d_last = _nearest(pts[-1], ref) if ref else (consecutive[-1] if consecutive else 0.0)
    numerator = d_first + d_last + sum(abs(d - mean_d) for d in consecutive)
    denominator = d_first + d_last + len(consecutive) * mean_d
    if denominator <= EPS:
        return 0.0
    return numerator / denominator


def reference_front(archives: Iterable[Iterable[Any]]) -> list[tuple[float, float]]:
    union: list[tuple[float, float]] = []
    for archive in archives:
        union.extend(finite_points(archive))
    return pareto_filter(union)


def metrics_for_archive(
    archive: Iterable[Any],
    reference: Iterable[Any],
    reference_point: tuple[float, float],
) -> dict[str, float]:
    front = finite_points(archive)
    return {
        "hypervolume": hypervolume_2d(front, reference_point),
        "igd": igd(front, reference),
        "gd": gd(front, reference),
        "spacing": spacing(front),
        "spread": spread(front, reference),
        "front_size": float(len(set(front))),
        "best_f1": min((p[0] for p in front), default=float("inf")),
        "best_f2": min((p[1] for p in front), default=float("inf")),
    }


def summarize(values: Sequence[float]) -> dict[str, float]:
    clean = [float(v) for v in values if math.isfinite(float(v))]
    if not clean:
        return {"mean": float("inf"), "std": float("inf"), "min": float("inf"), "max": float("inf"), "n": 0}
    return {
        "mean": statistics.fmean(clean),
        "std": statistics.pstdev(clean) if len(clean) > 1 else 0.0,
        "min": min(clean),
        "max": max(clean),
        "n": len(clean),
    }
