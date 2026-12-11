# Operational assumptions (temporary, not confirmed decisions)

This file records every value that the specification leaves **TBD** but that the
prototype and pilot experiments must nonetheless fix in order to run. None of
the *provisional* entries below are *Dikonfirmasi* decisions. Each entry states
the chosen operational value, why it was chosen, and the expected impact / how
to revisit it before a formal study. The machine-readable copy lives in
`engine/configs/frozen_config.json` under `decision_status`.

## Confirmed decisions (do not change)

- Spawn `S = (0, 7)`, Base `G = (14, 7)` on a 15×15 grid (indices 0–14).
- Nine towers: Basic ×3, Sniper ×3, Splash ×3, selected once via a path-coverage
  heatmap and frozen for all runs.
- Enemy spawn interval inside a batch is **1.0 s**.
- The next batch starts after **all enemies of the previous batch have been
  spawned**; it does **not** wait for them to die or reach the Base. Empty
  batches are skipped without added delay.
- The path must pass at least **two unique in-range cells per tower**; one cell
  may satisfy the quota of several towers at once.
- Pheromone is deposited from **nondominated paths in the Pareto archive**, not
  from a single best path.
- Macro-regions may be **empty**; one tower per region is not required.
- Five waves × three batch slots.
- Two minimisation objectives: `f1 = |base_hp_final − 20|`, `f2 = −exposure`.

## Baseline values taken from the conversation record (not formally confirmed)

- 3×3 macro-regions of 5×5 cells.
- Enemy types B (Basic), F (Fast), T (Tank); baseline HP/speed/base-damage
  B = 100/1.0/1, F = 60/1.8/1, T = 200/0.6/3.

## Provisional pilot values (`pilot-v0.1`)

| Area | Operational value | Rationale | Impact / revisit |
| --- | --- | --- | --- |
| Tower coordinates | Deterministic path-coverage heatmap (400 seeded feasible paths) then path-aware placement off a fixed feasible path (3/3/3 roster) with a final quota-feasibility guard; frozen in `frozen_config.json` | Spec leaves placement TBD; must be constant across all runs for fair comparison. Splash range 1 forces placement at path corners to see two unique path cells | Re-derive if the final placement criterion changes. Coordinates are logged in `tower_layout_heatmap.json`. |
| Tower combat stats | Basic dmg 10 / range 2.0 / rate 1.0; Sniper 30 / 5.0 / 0.5; Splash 8 / range 1.0 / rate 0.8 / splash 1.0; hitscan | Concrete pilot numbers; short ranges keep exposure discriminating and force path-aware tower placement | Tune before formal study; stats directly affect both objectives and layout feasibility. |
| Waypoint bounds | `K_min = 1`, `K_max = 12` internal waypoints | Must bound the path genome; 12 allows rich detours without exploding the space | If near-saturation is observed, raise `K_max`. |
| Path space | General orthogonal waypoint graph (no monotone-east rule), self-intersection and revisits rejected, towers block cells, Base terminal | Confirmed design allows any orthogonal route that satisfies the coverage quota | If the space is too large, add a routing restriction only as a documented revision. |
| Coverage quota | At least 2 unique in-range cells per tower | Confirmed decision | Enforced in validation and path construction. |
| Batch count | 0–10 enemies per batch slot | Operational bound for the GA genome | Counts are wide enough to cover 25–100 total. |
| Wave total | 1–20 enemies per wave | Operational bound for the GA repair procedure | Enforced by GA repair. |
| Total enemies | 25–100 across all waves | Pilot range adopted with the new preset | Enforced by GA repair. |
| Batch transition | 1.0 s (same as spawn interval) | Keeps a continuous spawn cadence across batch borders | Confirmed rule only fixes intra-batch and *when* the next batch starts; the 1 s offset is the chosen cadence. |
| Wave gap | 5.0 s after the last spawn of a wave | Distinguishes wave transitions from batch transitions | TBD; revisit if pacing matters. |
| Timestep | `dt = 0.1 s` | Finer resolution for 1.8-speed Fast enemies | Only affects cost, not the model. |
| Timeout | 600 s simulation time; remaining alive enemies are reported as unresolved | Upper bound; early completion normally ends sooner | Only affects pathological stalls. |
| Early stop | Stop when Base HP ≤ 0 | Avoids simulating an already-destroyed Base | Confirmed objective uses the final HP; stopping at 0 is consistent. |
| Targeting | First Enemy on Path = highest path progress, tie → earliest spawn, then lowest enemy id | Deterministic and mirrorable in JS | If changed, re-run parity and experiments. |
| Overkill | Discarded (damage capped at remaining HP) | Standard, keeps `total_damage` meaningful | Diagnostics only. |
| Splash | Full damage to every alive enemy within splash radius of the primary target at fire time | Simple, deterministic | Splash is ignored by the exposure objective. |
| Exposure | Mean DPS-weighted single-target coverage over **unique post-spawn path-cell centres**, normalised by Manhattan path length; splash ignored | Geometric objective must not be conflated with combat damage | Formula is documented in config; changes require parity regeneration. |
| ACO parameters | ants 30, α=1 β=2 ρ=0.2 q=1, τ₀=1 clamped [1e-6, 10], η=1/(1+d_M(j,G)), 100-step attempt cap, deposit Q/|A| from the nondominated archive | Pilot defaults | Part of sensitivity analysis (Experiment C). |
| GA parameters | crossover 0.8, mutation type 0.1 / count 0.1, count deltas {−3,−2,−1,+1,+2,+3}, uniform batch-block crossover | Pilot defaults | Part of sensitivity analysis (Experiment C). |
| Population / budget | population 30, offspring 30, max 50 generations, 1530-evaluation cap, archive ≤ 100 | 30 initial + 50 × 30 = 1530 | Final budget/seeds are TBD; adjust after the benchmark. |
| Seeds / reference point | seeds 0, 1, 2; reference point (81, 1); weighted-sum scales f1 80 / f2 94.2 | Pilot constants frozen before runs | Reference front and final seeds remain TBD. |

## Remaining TBD (must be resolved before a formal study)

- Statistical test, effect size, alpha and multiple-comparison correction.
- Final number of seeds and final evaluation budget.
- Reference front / reference point confirmation.
- Final comparison-method list and final ablation replacements.
- Final sensitivity grid and adequacy criteria.
- Tower placement selection criteria and final coordinates.
- Final wave-gap and battle-pacing values.
