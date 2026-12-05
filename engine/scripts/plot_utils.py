"""Small matplotlib helpers shared by experiment scripts (optional figures)."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Sequence


def _mpl():
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    return plt


def bar_with_error(
    labels: Sequence[str],
    means: Sequence[float],
    stds: Sequence[float],
    ylabel: str,
    title: str,
    out_path: str | Path,
) -> str | None:
    try:
        plt = _mpl()
    except Exception:
        return None
    fig, ax = plt.subplots(figsize=(7, 4))
    colors = ["#4fc3f7", "#ba68c8", "#ff8a65", "#81c784", "#ffd166", "#90a4ae", "#f06292"]
    ax.bar(range(len(labels)), means, yerr=stds, capsize=5,
           color=[colors[i % len(colors)] for i in range(len(labels))])
    ax.set_xticks(range(len(labels)))
    ax.set_xticklabels(labels, rotation=15)
    ax.set_ylabel(ylabel)
    ax.set_title(title)
    ax.grid(axis="y", alpha=0.25)
    fig.tight_layout()
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, dpi=140)
    plt.close(fig)
    return str(out)


def scatter_fronts(
    fronts: dict[str, Sequence[Sequence[float]]],
    reference: Sequence[Sequence[float]] | None,
    title: str,
    out_path: str | Path,
) -> str | None:
    try:
        plt = _mpl()
    except Exception:
        return None
    fig, ax = plt.subplots(figsize=(7, 5))
    markers = ["o", "s", "^", "D", "v", "P", "X"]
    for i, (label, pts) in enumerate(fronts.items()):
        if not pts:
            continue
        xs = [p[0] for p in pts]
        ys = [-p[1] for p in pts]  # plot exposure (positive) on y-axis
        ax.scatter(xs, ys, s=40, marker=markers[i % len(markers)], label=label, alpha=0.8)
    if reference:
        rx = [p[0] for p in reference]
        ry = [-p[1] for p in reference]
        ax.plot(rx, ry, "k--", lw=1, alpha=0.5, label="pooled reference front")
    ax.set_xlabel("f1 = |base HP - 20|  (minimise)")
    ax.set_ylabel("exposure E  (minimise -E)")
    ax.set_title(title)
    ax.grid(alpha=0.25)
    ax.legend(fontsize=8)
    fig.tight_layout()
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, dpi=140)
    plt.close(fig)
    return str(out)


def line_series(
    series: dict[str, Sequence[Sequence[float]]],
    xlabel: str,
    ylabel: str,
    title: str,
    out_path: str | Path,
) -> str | None:
    try:
        plt = _mpl()
    except Exception:
        return None
    fig, ax = plt.subplots(figsize=(7, 4))
    for label, pts in series.items():
        if not pts:
            continue
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        ax.plot(xs, ys, marker="o", label=label)
    ax.set_xlabel(xlabel)
    ax.set_ylabel(ylabel)
    ax.set_title(title)
    ax.grid(alpha=0.25)
    ax.legend(fontsize=8)
    fig.tight_layout()
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, dpi=140)
    plt.close(fig)
    return str(out)
