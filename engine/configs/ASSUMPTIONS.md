# Operational assumptions (temporary, not confirmed decisions)

This file records every value that the specification leaves **TBD** but that the
prototype and pilot experiments must nonetheless fix in order to run. None of
these are *Dikonfirmasi* decisions. Each entry states the chosen operational
value, why it was chosen, and the expected impact / how to revisit it before a
formal study. The machine-readable copy lives in
`engine/configs/frozen_config.json` under `decision_status`.

## Confirmed decisions (do not change)

- Spawn `S = (0, 7)`, Base `G = (14, 7)` on a 15×15 grid (indices 0–14).
- Enemy spawn interval inside a batch is **1.0 s**.
- The next batch starts after **all enemies of the previous batch have been
  spawned**; it does **not** wait for them to die or reach the Base. Empty
  batches are skipped without added delay.
- Pheromone is deposited from **nondominated paths in the Pareto archive**, not
  from a single best path.
- Macro-regions may be **empty**; one tower per region is not required.

## Baseline values taken from the conversation record (not formally confirmed)

- 3×3 macro-regions of 5×5 cells.
- Tower roster: Basic ×2, Sniper ×3, Splash ×3 (8 towers).
- Five waves × three batch slots.
- Enemy types B (Basic), F (Fast), T (Tank); baseline HP/speed/base-damage
  B = 100/1.0/1, F = 60/1.8/1, T = 350/0.6/3.
- Two minimisation objectives: `f1 = |base_hp_final − 20|`, `f2 = −exposure`.

## Temporary assumptions chosen for the pilot

| Area | Operational value | Rationale | Impact / revisit |
| --- | --- | --- | --- |
| Tower coordinates | Deterministic path-coverage heatmap (400 seeded feasible paths) then greedy DPS-weighted placement with a feasibility guard; frozen in `frozen_config.json` | Spec leaves placement TBD; must be constant across all runs for fair comparison | Re-derive if the final placement criterion changes. Coordinates are logged in `tower_layout_heatmap.json`. |
| Tower combat stats | Basic dmg 10 / range 2.0 / rate 1.0; Sniper 35 / 3.5 / 0.5; Splash 15 / 1.8 / 0.8 / splash 1.0; hitscan | Need concrete numbers; ranges kept short enough that exposure still discriminates paths | Tune before formal study; stats directly affect both objectives. |
| Waypoint bounds | `K_min = 0`, `K_max = 10` internal waypoints | Must bound the path genome; 10 allows rich detours without exploding the space | If near-saturation is observed, raise `K_max`. |
| Path space | Monotone-east orthogonal staircases (x non-decreasing), self-intersection and revisits rejected, towers block cells | Guarantees a constructible path for ACO and keeps validation tractable | **Limitation:** excludes west/north-detour routes; document in report. |
| Batch count | 0–10 enemies per batch slot | Operational bound for the GA genome | Counts are wide enough to cover 10–100 total. |
| Total enemies | 10–100 across all waves | Matches the baseline conversation | Enforced by GA repair. |
| Batch transition | 1.0 s (same as spawn interval) | Keeps a continuous spawn cadence across batch borders | Confirmed rule only fixes intra-batch and *when* the next batch starts; the 1 s offset is the chosen cadence. |
| Wave gap | 3.0 s after the last spawn of a wave | Distinguishes wave transitions from batch transitions | TBD; revisit if pacing matters. |
| Timestep | `dt = 0.2 s` | Cheap enough for large budgets; fine enough for 1.8-speed Fast enemies | Halving `dt` should not change qualitative results. |
| Timeout | 600 s simulation time | Upper bound; early completion normally ends sooner | Only affects pathological stalls. |
| Early stop | Stop when Base HP ≤ 0 | Avoids simulating an already-destroyed Base | Confirmed objective uses the final HP; stopping at 0 is consistent. |
| Targeting | First Enemy on Path = highest path progress, tie → lowest enemy id | Deterministic and mirrorable in JS | If changed, re-run parity and experiments. |
| Overkill | Discarded (damage capped at remaining HP) | Standard, keeps `total_damage` meaningful | Diagnostics only. |
| Splash | Full damage to every alive enemy within splash radius of the primary target at fire time | Simple, deterministic | Splash is ignored by the exposure objective. |
| Exposure | Mean DPS-weighted single-target coverage sampled at midpoints of a uniform 0.25-cell step, normalised by path length; splash ignored | Geometric objective must not be conflated with combat damage | Formula is documented in config; changes require parity regeneration. |
| Algorithm parameters | population 20, ACO ants 20, α=1 β=2 ρ=0.2 q=1, GA crossover 0.8, mutation type 0.05 / count 0.1, archive ≤ 200 | Reasonable pilot defaults | Part of sensitivity analysis (Experiment C). |
| Pilot budget / seeds | ~400 evaluations per run, 5 seeds (0–4) | Benchmark shows ≈20 ms/eval, so ~8 s per run | Final budget/seeds are TBD; adjust after the benchmark. |

## Remaining TBD (must be resolved before a formal study)

- Statistical test, effect size, alpha and multiple-comparison correction.
- Final number of seeds and final evaluation budget.
- Reference front / reference point confirmation.
- Final comparison-method list and final ablation replacements.
- Final sensitivity grid and adequacy criteria.
- Tower placement selection criteria and final coordinates.
