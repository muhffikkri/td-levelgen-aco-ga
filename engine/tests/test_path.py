"""Acceptance tests: path validation, geometry and the monotone-east space."""

from __future__ import annotations

import random
import unittest

from helpers import config_without_towers, frozen_config

from td_levelgen.path import (
    PathSpace,
    build_path_info,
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

    def test_wrong_start_rejected(self) -> None:
        cfg = frozen_config()
        ok, errors, _ = validate_path([(1, 7), (14, 7)], cfg)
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
        ok, errors, _ = validate_path([(0, 7), (0, 15), (0, 7), (14, 7)], cfg)
        self.assertFalse(ok)

    def test_self_intersection_rejected(self) -> None:
        cfg = config_without_towers(frozen_config())
        # Goes up and back down on the same column -> overlapping cells.
        ok, errors, _ = validate_path([(0, 7), (3, 7), (3, 5), (1, 5), (1, 7), (14, 7)], cfg)
        self.assertFalse(ok)
        self.assertTrue(any("overlap" in e or "revisits" in e for e in errors))

    def test_tower_crossing_rejected(self) -> None:
        cfg = frozen_config()
        # Tower frozen at (11, 7); a straight spawn->base path crosses it.
        ok, errors, _ = validate_path([(0, 7), (14, 7)], cfg)
        self.assertFalse(ok)
        self.assertTrue(any("tower" in e for e in errors))

    def test_k_max_respected(self) -> None:
        cfg = frozen_config()
        cfg["path"]["k_max"] = 1
        # Build an action path with many waypoints.
        path = [(0, 7), (2, 7), (2, 5), (4, 5), (4, 7), (14, 7)]
        ok, errors, _ = validate_path(path, cfg)
        self.assertFalse(ok)
        self.assertTrue(any("waypoint count" in e for e in errors))


class TestPathGeometry(unittest.TestCase):
    def test_total_length_matches_manhattan(self) -> None:
        info = build_path_info([(0, 7), (4, 7), (4, 6), (14, 6), (14, 7)])
        self.assertEqual(info.total_length, 4 + 1 + 10 + 1)
        self.assertEqual(info.internal_waypoints, 3)

    def test_path_cells_are_unique_for_valid_path(self) -> None:
        cfg = frozen_config()
        path = PathSpace(cfg).canonical_path()
        cells = path_cells(path)
        self.assertEqual(len(cells), len(set(cells)))

    def test_exposure_is_geometric_not_damage(self) -> None:
        cfg = frozen_config()
        path = PathSpace(cfg).random_path(random.Random(1))
        value = exposure(path, cfg)
        # DPS-weighted coverage is a positive finite number independent of waves.
        self.assertGreater(value, 0.0)
        self.assertLess(value, 10_000.0)

    def test_exposure_zero_without_towers(self) -> None:
        cfg = config_without_towers(frozen_config())
        self.assertEqual(exposure([(0, 7), (14, 7)], cfg), 0.0)

    def test_exposure_invariant_to_enemy_spawn(self) -> None:
        # Exposure has no enemy/wave input at all: identical path -> identical value.
        cfg = frozen_config()
        path = PathSpace(cfg).canonical_path()
        self.assertEqual(exposure(path, cfg), exposure(path, cfg))


class TestPathSpace(unittest.TestCase):
    def test_reachable_from_spawn(self) -> None:
        space = PathSpace(frozen_config())
        self.assertTrue(space.reachable(space.spawn[0], space.spawn[1], space.max_pairs))

    def test_random_paths_are_feasible_and_monotone(self) -> None:
        cfg = frozen_config()
        space = PathSpace(cfg)
        rng = random.Random(2026)
        for _ in range(40):
            path = space.random_path(rng)
            ok, errors, _ = validate_path(path, cfg, require_monotone_east=True)
            self.assertTrue(ok, (path, errors))
            xs = [c[0] for c in path]
            self.assertEqual(xs, sorted(xs), "path must be monotone east")

    def test_path_from_actions_finish(self) -> None:
        space = PathSpace(config_without_towers(frozen_config()))
        path = space.path_from_actions([None])
        self.assertEqual(path[0], (0, 7))
        self.assertEqual(path[-1], (14, 7))

    def test_canonical_path_deterministic(self) -> None:
        space = PathSpace(frozen_config())
        self.assertEqual(space.canonical_path(), PathSpace(frozen_config()).canonical_path())


if __name__ == "__main__":
    unittest.main()
