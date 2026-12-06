"""Record the code version and environment used for the pilot results.

Writes `artifacts/verification/code-version.json`.  The experiment `meta.json`
files record the Python/platform/config fingerprint at run time; this file adds
the git commit and tool versions so a reader can locate the exact source.

Run from the repository root:

    python engine/scripts/record_provenance.py
"""

from __future__ import annotations

import json
import platform
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from td_levelgen.config import config_fingerprint, load_config  # noqa: E402

OUT = ROOT / "artifacts" / "verification" / "code-version.json"


def _git(*args: str) -> str | None:
    try:
        return subprocess.run(
            ["git", *args], cwd=str(ROOT), capture_output=True, text=True, check=True
        ).stdout.strip()
    except Exception:
        return None


def _node_version() -> str | None:
    try:
        return subprocess.run(
            ["node", "--version"], capture_output=True, text=True, check=True
        ).stdout.strip()
    except Exception:
        return None


def _matplotlib_version() -> str | None:
    try:
        import matplotlib

        return matplotlib.__version__
    except Exception:
        return None


def main() -> None:
    config = load_config()
    payload = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "git_head": _git("rev-parse", "HEAD"),
        "git_branch": _git("rev-parse", "--abbrev-ref", "HEAD"),
        "git_head_subject": _git("log", "-1", "--pretty=%s"),
        "config_fingerprint": config_fingerprint(config),
        "prototype_version": config.get("prototype_version"),
        "config_status": config.get("status"),
        "python_version": platform.python_version(),
        "platform": platform.platform(),
        "node_version": _node_version(),
        "matplotlib_version": _matplotlib_version(),
        "note": (
            "Experiment raw/summary artifacts were produced by the tracked Python "
            "search code (including the GA crossover fix). The interactive browser "
            "prototype and verification logs are additive: they do not change the "
            "search code or the recorded A-D results."
        ),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
