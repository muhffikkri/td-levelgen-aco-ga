"""Run the implementation acceptance gates and record evidence.

Executes the Python test suite, the Node HTML/Python parity check, the headless
prototype smoke test, the browser evolution smoke test and (when a Chromium
browser is available) the real-UI E2E check, then writes a consolidated report.
This is evidence generation, not a substitute for reading the underlying logs.

Run from the repository root:

    python engine/scripts/run_acceptance.py
"""

from __future__ import annotations

import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
VERIFY = ROOT / "artifacts" / "verification"

GATES = [
    (1, "Path connects S->G, orthogonal, feasible, within waypoint bounds",
     "engine/tests/test_path.py"),
    (2, "Empty batches skipped; active batches use 1 s intra-batch interval",
     "engine/tests/test_simulator.py"),
    (3, "Next batch starts after prior batch spawned even if enemies alive",
     "engine/tests/test_simulator.py"),
    (4, "Targeting, damage, splash, leak and Base HP consistent",
     "engine/tests/test_simulator.py"),
    (5, "Two objectives computed with correct (minimisation) direction",
     "engine/tests/test_objectives_algorithms.py"),
    (6, "NSGA-II dominance/crowding/archive nondominated; pheromone from archive",
     "engine/tests/test_objectives_algorithms.py + engine/td_levelgen/algorithms.py"),
    (7, "Same seed+config deterministic",
     "engine/tests/test_objectives_algorithms.py"),
    (8, "HTML and Python reference cases align",
     "engine/tests/reference_cases.json + engine/scripts/parity_check.mjs"),
]


def run(cmd: list[str], log_path: Path) -> dict:
    proc = subprocess.run(cmd, cwd=str(ROOT), capture_output=True, text=True)
    log_path.parent.mkdir(parents=True, exist_ok=True)
    log_path.write_text(
        "$ " + " ".join(cmd) + "\n\n" + (proc.stdout or "") + (proc.stderr or ""),
        encoding="utf-8",
    )
    return {
        "command": " ".join(cmd),
        "returncode": proc.returncode,
        "log": str(log_path.relative_to(ROOT)).replace("\\", "/"),
        "tail": (proc.stdout or proc.stderr or "").strip().splitlines()[-6:],
    }


def main() -> None:
    VERIFY.mkdir(parents=True, exist_ok=True)

    unittest = run(
        [sys.executable, "-m", "unittest", "discover", "-s", "engine/tests", "-v"],
        VERIFY / "unittest.log",
    )
    parity = run(["node", "engine/scripts/parity_check.mjs"], VERIFY / "parity.log")
    smoke = run(["node", "engine/scripts/prototype_smoke.mjs"], VERIFY / "prototype-smoke.log")
    evolution_smoke = run(
        ["node", "engine/scripts/evolution_smoke.mjs"], VERIFY / "evolution-smoke.log"
    )
    browser_e2e = run(
        ["node", "engine/scripts/browser_e2e.mjs"], VERIFY / "browser-e2e.log"
    )
    extras = [
        ("Evolution engine smoke", evolution_smoke),
        ("Browser UI E2E (headless Chromium)", browser_e2e),
    ]

    parity_report = {}
    parity_path = VERIFY / "parity-report.json"
    if parity_path.exists():
        parity_report = json.loads(parity_path.read_text(encoding="utf-8"))

    gates = []
    for number, description, evidence in GATES:
        passed = unittest["returncode"] == 0
        detail = ""
        if number == 8:
            passed = parity["returncode"] == 0 and parity_report.get("failed", 1) == 0
            detail = f"{parity_report.get('passed', '?')}/{parity_report.get('cases', '?')} cases"
        gates.append(
            {
                "gate": number,
                "description": description,
                "evidence": evidence,
                "passed": passed,
                "detail": detail,
            }
        )

    all_passed = (
        all(g["passed"] for g in gates)
        and smoke["returncode"] == 0
        and all(info["returncode"] == 0 for _, info in extras)
    )
    report = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "all_gates_passed": all_passed,
        "gates": gates,
        "commands": {
            "unittest": unittest,
            "parity": parity,
            "prototype_smoke": smoke,
            "evolution_smoke": evolution_smoke,
            "browser_e2e": browser_e2e,
        },
        "extras": [
            {"name": name, "returncode": info["returncode"], "log": info["log"]}
            for name, info in extras
        ],
        "parity_report": parity_report,
    }
    (VERIFY / "acceptance-report.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8"
    )

    lines = [
        "# Acceptance gate evidence",
        "",
        f"Generated: {report['generated_at_utc']}",
        "",
        f"Overall: **{'PASS' if all_passed else 'FAIL'}**",
        "",
        "| Gate | Check | Evidence | Result |",
        "| --- | --- | --- | --- |",
    ]
    for g in gates:
        result = "PASS" if g["passed"] else "FAIL"
        detail = f" ({g['detail']})" if g["detail"] else ""
        lines.append(f"| {g['gate']} | {g['description']} | `{g['evidence']}` | {result}{detail} |")
    lines += [
        "",
        "## Command results",
        "",
        f"- Python tests: return code {unittest['returncode']} — log `{unittest['log']}`",
        f"- HTML/Python parity: return code {parity['returncode']} — log `{parity['log']}`",
        f"- Prototype smoke: return code {smoke['returncode']} — log `{smoke['log']}`",
    ]
    for name, info in extras:
        lines.append(f"- {name}: return code {info['returncode']} — log `{info['log']}`")
    lines.append("")
    (VERIFY / "acceptance-report.md").write_text("\n".join(lines), encoding="utf-8")

    print("\n".join(lines))
    if not all_passed:
        sys.exit(1)


if __name__ == "__main__":
    main()
