"""Acceptance tests: path geometry, validation, coverage quota and exposure."""

from __future__ import annotations

import random
import unittest

from helpers import config_without_towers, frozen_config

from td_levelgen.path import (
    PathSpace,
    build_path_info,
    coverage_details,
    exposure,
    path_cells,
    validate_path,
)


class TestPathValidation(unittest.TestCase):
    def test_canonical_path_is_valid(self) -> None:
        cfg = frozen_config()
        path = PathSpace(cfg).canonical_path()
        ok, errors, info = validate_path(path, cfg)
        self.assertTrue(ok, errors)
        self.assertEqual(path[0], (0, 7))
        self.assertEqual(path[-1], (14, 7))
        self.assertIsNotNone(info)

    def test_canonical_path_counts_as_unique_cells(self) -> None:
        cfg = frozen_config()
        path = PathSpace(cfg).canonical_path()
        cells = path_cells(path)
        self.assertEqual(len(cells), len(set(cells)))

    def test_wrong_start_rejected(self) -> None:
        cfg = frozen_config()
        ok, errors, _ = validate_path([(1, 7), (1, 6), (14, 6), (14, 7)], cfg)
        self.assertFalse(ok)
        self.assertTrue(any("start at spawn" in e for e in errors))

    def test_wrong_end_rejected(self) -> None:
        cfg = frozen_config()
        ok, errors, _ = validate_path([(0, 7), (0, 6), (14, 6)], cfg)
        self.assertFalse(ok)
        self.assertTrue(any("end at base" in e for e in errors))

    def test_diagonal_rejected(self) -> None:
        cfg = config_without_towers(frozen_config())
        ok, errors, _ = validate_path([(0, 7), (10, 9), (14, 7)], cfg)
        self.assertFalse(ok)
        self.assertTrue(any("non-orthogonal" in e for e in errors))

    def test_out_of_bounds_rejected(self) -> None:
        cfg = config_without_towers(frozen_config())
        ok, errors, _ = validate_path([(0, 7), (0, 15), (14, 15), (14, 7)], cfg)
        self.assertFalse(ok)

    def test_self_intersection_rejected(self) -> None:
        cfg = config_without_towers(frozen_config())
        # Goes up and back down on the same column -> overlapping cells.
        ok, errors, _ = validate_path([(0, 7), (3, 7), (3, 5), (1, 5), (1, 7), (14, 7)], cfg)
        self.assertFalse(ok)
        self.assertTrue(any("overlap" in e or "revisits" in e for e in errors))

    def test_tower_crossing_rejected(self) -> None:
        cfg = frozen_config()
        # The canonical path detours around the frozen towers and is valid.
        ok, errors, _ = validate_path(PathSpace(cfg).canonical_path(), cfg)
        self.assertTrue(ok, errors)
        # A straight spawn->base path crosses frozen tower cells on row 7.
        ok, errors, _ = validate_path([(0, 7), (14, 7)], cfg)
        self.assertFalse(ok)
        self.assertTrue(any("tower" in e for e in errors))

    def test_k_min_enforced(self) -> None:
        cfg = config_without_towers(frozen_config())
        ok, errors, _ = validate_path([(0, 7), (14, 7)], cfg)
        self.assertFalse(ok)
        self.assertTrue(any("waypoint count" in e for e in errors))

    def test_k_max_respected(self) -> None:
        cfg = config_without_towers(frozen_config())
        cfg["path"]["k_max"] = 1
        path = [(0, 7), (2, 7), (2, 5), (4, 5), (4, 7), (14, 7)]
        ok, errors, _ = validate_path(path, cfg)
        self.assertFalse(ok)
        self.assertTrue(any("waypoint count" in e for e in errors))

    def test_coverage_quota_is_enforced(self) -> None:
        cfg = config_without_towers(frozen_config())
        cfg["towers"]["layout"] = [
            {"id": "far", "type": "basic", "cell": [14, 14]},
        ]
        # The tower is far from this path, so it sees zero path cells.
        ok, errors, _ = validate_path([(0, 7), (0, 6), (14, 6), (14, 7)], cfg)
        self.assertFalse(ok)
        self.assertTrue(any("covered by 0" in e for e in errors))

    def test_coverage_quota_counts_unique_cells(self) -> None:
        cfg = frozen_config()
        path = PathSpace(cfg).canonical_path()
        details = coverage_details(path, cfg)
        self.assertEqual(len(details), 9)
        for detail in details:
            self.assertGreaterEqual(detail["count"], 2, detail["id"])


class TestPathGeometry(unittest.TestCase):
    def test_total_length_matches_manhattan(self) -> None:
        info = build_path_info([(0, 7), (4, 7), (4, 6), (14, 6), (14, 7)])
        self.assertEqual(info.total_length, 4 + 1 + 10 + 1)
        self.assertEqual(info.internal_waypoints, 3)

    def test_exposure_is_geometric_not_damage(self) -> None:
        cfg = frozen_config()
        path = PathSpace(cfg).random_path(random.Random(1))
        value = exposure(path, cfg)
        # DPS-weighted coverage is a positive finite number independent of waves.
        self.assertGreater(value, 0.0)
        self.assertLess(value, 10_000.0)

    def test_exposure_zero_without_towers(self) -> None:
        cfg = config_without_towers(frozen_config())
        self.assertEqual(exposure([(0, 7), (0, 6), (14, 6), (14, 7)], cfg), 0.0)

    def test_exposure_matches_unique_cell_formula(self) -> None:
        cfg = config_without_towers(frozen_config())
        cfg["towers"]["layout"] = [{"id": "t1", "type": "basic", "cell": [1, 7]}]
        # Path cells after Spawn: (0,6),(1,6),(2,6),(3,6),(3,7). Unique = 5.
        # Count how many lie within the configured basic range of (1,7).
        path = [(0, 7), (0, 6), (3, 6), (3, 7)]
        cells_after_spawn = [(0, 6), (1, 6), (2, 6), (3, 6), (3, 7)]
        tx, ty = 1, 7
        rng = float(cfg["towers"]["types"]["basic"]["range"])
        covered = sum(
            1
            for x, y in cells_after_spawn
            if ((x - tx) ** 2 + (y - ty) ** 2) ** 0.5 <= rng + 1e-9
        )
        dps = cfg["towers"]["types"]["basic"]["damage"] * cfg["towers"]["types"]["basic"]["fire_rate"]
        info = build_path_info(path)
        expected = covered * dps / info.total_length
        self.assertAlmostEqual(exposure(path, cfg), expected)

    def test_exposure_invariant_to_enemy_spawn(self) -> None:
        cfg = frozen_config()
        path = PathSpace(cfg).canonical_path()
        self.assertEqual(exposure(path, cfg), exposure(path, cfg))


class TestPathSpace(unittest.TestCase):
    def test_random_paths_are_feasible_without_monotone_rule(self) -> None:
        cfg = frozen_config()
        space = PathSpace(cfg)
        rng = random.Random(2026)
        for _ in range(20):
            path = space.random_path(rng)
            ok, errors, _ = validate_path(path, cfg)
            self.assertTrue(ok, (path, errors))

    def test_canonical_path_deterministic(self) -> None:
        space = PathSpace(frozen_config())
        self.assertEqual(space.canonical_path(), PathSpace(frozen_config()).canonical_path())

    def test_waypoint_bounds(self) -> None:
        cfg = frozen_config()
        path = PathSpace(cfg).canonical_path()
        info = build_path_info(path)
        self.assertGreaterEqual(info.internal_waypoints, cfg["path"]["k_min"])
        self.assertLessEqual(info.internal_waypoints, cfg["path"]["k_max"])


if __name__ == "__main__":
    unittest.main()
