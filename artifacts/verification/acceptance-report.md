# Acceptance gate evidence

Generated: 2026-12-09T15:59:17.546606+00:00

Overall: **PASS**

| Gate | Check | Evidence | Result |
| --- | --- | --- | --- |
| 1 | Path connects S->G, orthogonal, feasible, within waypoint bounds | `engine/tests/test_path.py` | PASS |
| 2 | Empty batches skipped; active batches use 1 s intra-batch interval | `engine/tests/test_simulator.py` | PASS |
| 3 | Next batch starts after prior batch spawned even if enemies alive | `engine/tests/test_simulator.py` | PASS |
| 4 | Targeting, damage, splash, leak and Base HP consistent | `engine/tests/test_simulator.py` | PASS |
| 5 | Two objectives computed with correct (minimisation) direction | `engine/tests/test_objectives_algorithms.py` | PASS |
| 6 | NSGA-II dominance/crowding/archive nondominated; pheromone from archive | `engine/tests/test_objectives_algorithms.py + engine/td_levelgen/algorithms.py` | PASS |
| 7 | Same seed+config deterministic | `engine/tests/test_objectives_algorithms.py` | PASS |
| 8 | HTML and Python reference cases align | `engine/tests/reference_cases.json + engine/scripts/parity_check.mjs` | PASS (9/9 cases) |

## Command results

- Python tests: return code 0 — log `artifacts/verification/unittest.log`
- HTML/Python parity: return code 0 — log `artifacts/verification/parity.log`
- Prototype smoke: return code 0 — log `artifacts/verification/prototype-smoke.log`
- Evolution engine smoke: return code 0 — log `artifacts/verification/evolution-smoke.log`
- Browser UI E2E (headless Chromium): return code 0 — log `artifacts/verification/browser-e2e.log`
