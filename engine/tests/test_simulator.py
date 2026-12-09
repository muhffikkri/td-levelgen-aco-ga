"""Acceptance tests: the frozen simulation contract."""

from __future__ import annotations

import unittest

from helpers import config_without_towers, frozen_config

from td_levelgen.domain import Batch, normalize_waves
from td_levelgen.path import PathSpace
from td_levelgen.simulator import build_spawn_schedule, simulate

TURN = [(0, 7), (0, 6), (14, 6), (14, 7)]


def waves(rows):
    out = [[Batch("B", 0) for _ in range(3)] for _ in range(5)]
    for wi, row in enumerate(rows):
        for bi, (etype, count) in enumerate(row):
            out[wi][bi] = Batch(etype, count)
    return normalize_waves(out)


class TestSpawnSchedule(unittest.TestCase):
    def test_one_second_between_enemies_in_batch(self) -> None:
        cfg = config_without_towers(frozen_config())
        schedule = build_spawn_schedule(waves([ [("B", 3)] ]), cfg)
        self.assertEqual([e.time for e in schedule], [0.0, 1.0, 2.0])

    def test_next_batch_starts_after_prior_batch_spawned(self) -> None:
        cfg = config_without_towers(frozen_config())
        # Tank batch 1 (slow, will still be alive) then Fast batch 2.
        schedule = build_spawn_schedule(waves([ [("T", 3), ("F", 3)] ]), cfg)
        by_batch = {}
        for e in schedule:
            by_batch.setdefault(e.batch, []).append(e.time)
        self.assertEqual(by_batch[0], [0.0, 1.0, 2.0])
        # Batch 2 begins at 3.0 s regardless of the tanks' survival.
        self.assertEqual(by_batch[1], [3.0, 4.0, 5.0])

    def test_empty_batch_skipped_without_delay(self) -> None:
        cfg = config_without_towers(frozen_config())
        schedule = build_spawn_schedule(waves([ [("B", 2), ("B", 0), ("F", 2)] ]), cfg)
        by_batch = {}
        for e in schedule:
            by_batch.setdefault(e.batch, []).append(e.time)
        self.assertNotIn(1, by_batch)
        # Slot 3 follows slot 1 directly; empty slot adds no gap.
        self.assertEqual(by_batch[2], [2.0, 3.0])

    def test_wave_gap_is_five_seconds_after_last_spawn(self) -> None:
        cfg = config_without_towers(frozen_config())
        schedule = build_spawn_schedule(
            waves([ [("B", 2)], [("B", 1)] ]), cfg
        )
        times = {e.wave: [x.time for x in schedule if x.wave == e.wave] for e in schedule}
        self.assertEqual(times[0], [0.0, 1.0])
        # Wave 0 last spawn at 1.0 + wave_gap 5.0 = 6.0.
        self.assertEqual(times[1], [6.0])

    def test_empty_wave_adds_no_time(self) -> None:
        cfg = config_without_towers(frozen_config())
        schedule = build_spawn_schedule(
            waves([ [], [("B", 1)] ]), cfg
        )
        self.assertEqual(schedule[0].time, 0.0)


class TestSimulation(unittest.TestCase):
    def test_empty_level_keeps_base_hp(self) -> None:
        cfg = config_without_towers(frozen_config())
        result = simulate(TURN, waves([]), cfg)
        self.assertTrue(result["feasible"])
        self.assertEqual(result["spawned"], 0)
        self.assertEqual(result["base_hp_final"], 100)
        self.assertEqual(result["end_reason"], "completed")

    def test_leak_reduces_base_hp_by_base_damage(self) -> None:
        cfg = config_without_towers(frozen_config())
        result = simulate(TURN, waves([ [("B", 5)] ]), cfg)
        self.assertEqual(result["spawned"], 5)
        self.assertEqual(result["leaked"], 5)
        self.assertEqual(result["killed"], 0)
        self.assertEqual(result["base_hp_final"], 100 - 5)

    def test_tank_base_damage_is_three(self) -> None:
        cfg = config_without_towers(frozen_config())
        result = simulate(TURN, waves([ [("T", 2)] ]), cfg)
        self.assertEqual(result["leaked"], 2)
        self.assertEqual(result["base_hp_final"], 100 - 2 * 3)

    def test_batches_overlap_without_waiting_for_death(self) -> None:
        cfg = config_without_towers(frozen_config())
        result = simulate(TURN, waves([ [("T", 3), ("F", 3)] ]), cfg)
        # All six spawn; fast enemies must spawn (and move) even while tanks live.
        self.assertEqual(result["spawned"], 6)

    def test_towers_kill_enemies(self) -> None:
        cfg = frozen_config()
        path = PathSpace(cfg).canonical_path()
        result = simulate(path, waves([ [("B", 5)] ]), cfg)
        self.assertGreater(result["killed"], 0)
        self.assertGreater(result["total_damage"], 0.0)

    def test_splash_hits_multiple_enemies(self) -> None:
        cfg = frozen_config()
        path = PathSpace(cfg).canonical_path()
        # Tanks survive long enough to reach the Splash cluster on the right.
        result = simulate(path, waves([ [("T", 10), ("T", 10), ("T", 10)] ]), cfg)
        splash = [t for t in result["tower_stats"] if t["type"] == "splash"]
        self.assertTrue(any(t["shots"] > 0 for t in splash))

    def test_simulation_is_deterministic(self) -> None:
        cfg = frozen_config()
        path = PathSpace(cfg).canonical_path()
        wv = waves([ [("B", 5), ("F", 4), ("T", 2)] ])
        a = simulate(path, wv, cfg, seed=0)
        b = simulate(path, wv, cfg, seed=999)
        self.assertEqual(a["base_hp_final"], b["base_hp_final"])
        self.assertEqual(a["killed"], b["killed"])
        self.assertEqual(a["leaked"], b["leaked"])
        self.assertEqual(a["duration"], b["duration"])

    def test_infeasible_path_reported(self) -> None:
        cfg = frozen_config()
        result = simulate([(0, 7), (14, 7)], waves([[("B", 1)]]), cfg)
        self.assertFalse(result["feasible"])
        self.assertEqual(result["end_reason"], "infeasible_path")

    def test_early_stop_on_base_destroyed(self) -> None:
        cfg = config_without_towers(frozen_config())
        cfg["environment"]["base_hp"] = 2
        result = simulate(TURN, waves([ [("B", 10)] ]), cfg)
        self.assertEqual(result["base_hp_final"], 0)
        self.assertEqual(result["end_reason"], "base_destroyed")

    def test_timeout_reports_unresolved_enemies(self) -> None:
        cfg = config_without_towers(frozen_config())
        cfg["simulation"]["timeout"] = 2.0
        result = simulate(TURN, waves([ [("T", 3), ("T", 3), ("T", 3)] ]), cfg)
        self.assertEqual(result["end_reason"], "timeout")
        self.assertTrue(result["timed_out"])
        self.assertGreater(result["unresolved"], 0)
        self.assertEqual(result["unresolved"], result["alive_at_end"])
        self.assertEqual(result["leaked"], 0)

    def test_trace_records_alive_enemies(self) -> None:
        cfg = config_without_towers(frozen_config())
        result = simulate(TURN, waves([ [("B", 2)] ]), cfg, record_trace=True)
        self.assertIsNotNone(result["trace"])
        self.assertTrue(any(frame["enemies"] for frame in result["trace"]))


if __name__ == "__main__":
    unittest.main()
