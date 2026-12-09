"""Acceptance tests: frozen configuration and domain normalisation."""

from __future__ import annotations

import unittest

from helpers import config_without_towers, frozen_config

from td_levelgen.config import config_fingerprint, validate_config
from td_levelgen.domain import (
    Batch,
    normalize_wave,
    normalize_waves,
    segment_cells,
    wave_total,
)


class TestConfig(unittest.TestCase):
    def test_frozen_config_is_valid(self) -> None:
        self.assertEqual(validate_config(frozen_config()), [])

    def test_spawn_and_base_are_confirmed(self) -> None:
        cfg = frozen_config()
        self.assertEqual(cfg["environment"]["spawn"], [0, 7])
        self.assertEqual(cfg["environment"]["base"], [14, 7])
        self.assertEqual(cfg["environment"]["grid"], {"width": 15, "height": 15})

    def test_nine_tower_roster(self) -> None:
        cfg = frozen_config()
        self.assertEqual(cfg["towers"]["roster"], {"basic": 3, "sniper": 3, "splash": 3})
        counts = {}
        for tower in cfg["towers"]["layout"]:
            counts[tower["type"]] = counts.get(tower["type"], 0) + 1
        self.assertEqual(counts, cfg["towers"]["roster"])

    def test_path_waypoint_and_quota_bounds(self) -> None:
        cfg = frozen_config()
        self.assertEqual(cfg["path"]["k_min"], 1)
        self.assertEqual(cfg["path"]["k_max"], 12)
        self.assertFalse(cfg["path"]["monotone_east"])
        self.assertEqual(cfg["path"]["coverage_min_cells_per_tower"], 2)

    def test_wave_bounds(self) -> None:
        cfg = frozen_config()
        self.assertEqual(cfg["waves"]["max_count_per_batch"], 10)
        self.assertEqual(cfg["waves"]["min_total_per_wave"], 1)
        self.assertEqual(cfg["waves"]["max_total_per_wave"], 20)
        self.assertEqual(cfg["waves"]["min_total_enemies"], 25)
        self.assertEqual(cfg["waves"]["max_total_enemies"], 100)

    def test_spawn_interval_must_be_one_second(self) -> None:
        cfg = frozen_config()
        cfg["simulation"]["spawn_interval"] = 2.0
        self.assertTrue(any("spawn_interval" in e for e in validate_config(cfg)))

    def test_roster_mismatch_is_detected(self) -> None:
        cfg = frozen_config()
        cfg["towers"]["roster"]["basic"] += 1
        self.assertTrue(any("roster" in e for e in validate_config(cfg)))

    def test_fingerprint_is_stable(self) -> None:
        cfg = frozen_config()
        self.assertEqual(config_fingerprint(cfg), config_fingerprint(frozen_config()))

    def test_no_tower_variant_stays_valid_except_roster(self) -> None:
        cfg = config_without_towers(frozen_config())
        self.assertEqual(validate_config(cfg), [])


class TestDomain(unittest.TestCase):
    def test_segment_cells_horizontal_inclusive(self) -> None:
        self.assertEqual(segment_cells((0, 7), (3, 7)), [(0, 7), (1, 7), (2, 7), (3, 7)])

    def test_segment_cells_vertical_descending(self) -> None:
        self.assertEqual(segment_cells((2, 3), (2, 0)), [(2, 3), (2, 2), (2, 1), (2, 0)])

    def test_segment_cells_rejects_diagonal(self) -> None:
        with self.assertRaises(ValueError):
            segment_cells((0, 0), (1, 1))

    def test_normalize_wave_pads_and_truncates(self) -> None:
        row = normalize_wave([{"type": "F", "count": 3}])
        self.assertEqual(len(row), 3)
        self.assertEqual(row[0], Batch("F", 3))
        self.assertEqual(row[1], Batch("B", 0))

    def test_normalize_wave_unknown_type_defaults_basic(self) -> None:
        row = normalize_wave([{"type": "Z", "count": 2}])
        self.assertEqual(row[0], Batch("B", 2))

    def test_normalize_waves_five_by_three(self) -> None:
        waves = normalize_waves([])
        self.assertEqual(len(waves), 5)
        self.assertTrue(all(len(w) == 3 for w in waves))
        self.assertEqual(wave_total(waves), 0)

    def test_empty_batch_serialises_as_basic(self) -> None:
        self.assertEqual(Batch("F", 0).to_json(), {"type": "B", "count": 0})


if __name__ == "__main__":
    unittest.main()
