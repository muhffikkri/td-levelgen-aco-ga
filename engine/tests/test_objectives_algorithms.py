"""Acceptance tests: objectives, algorithms, metrics and parity data."""

from __future__ import annotations

import json
import math
import random
import unittest

from helpers import config_without_towers, frozen_config, reference_cases, reference_expected

from td_levelgen.algorithms import run_algorithm
from td_levelgen.aco import ACOPathBuilder
from td_levelgen.archive import Individual, NondominatedArchive
from td_levelgen.domain import Batch, normalize_waves
from td_levelgen.ga import (
    COUNT_DELTAS,
    crossover_waves,
    random_waves,
    repair_waves,
    waves_total,
)
from td_levelgen.metrics import gd, hypervolume_2d, igd, pareto_filter, reference_front, spacing
from td_levelgen.nsga2 import dominates, environmental_selection, fast_nondominated_sort
from td_levelgen.objectives import evaluate_level
from td_levelgen.path import PathSpace, validate_path
from td_levelgen.simulator import simulate


def _params(cfg):
    r = cfg["research"]
    return {
        "population_size": r["population_size"],
        "max_generations": r["max_generations"],
        "aco_alpha": r["aco_alpha"],
        "aco_beta": r["aco_beta"],
        "aco_rho": r["aco_rho"],
        "aco_q": r["aco_q"],
        "ga_crossover": r["ga_crossover"],
        "ga_mutation_type": r["ga_mutation_type"],
        "ga_mutation_count": r["ga_mutation_count"],
        "archive_max_size": r["archive_max_size"],
        "reference_point": list(r["reference_point"]),
        "weighted_sum_w1": r["weighted_sum_w1"],
        "weighted_sum_w2": r["weighted_sum_w2"],
        "weighted_sum_f1_scale": r["weighted_sum_f1_scale"],
        "weighted_sum_f2_scale": r["weighted_sum_f2_scale"],
    }


class TestObjectives(unittest.TestCase):
    def test_f1_is_abs_hp_deviation_from_target(self) -> None:
        cfg = config_without_towers(frozen_config())
        path = [(0, 7), (0, 6), (14, 6), (14, 7)]
        wv = normalize_waves([[Batch("B", 5), Batch("B", 0), Batch("B", 0)]] + [[]] * 4)
        result = evaluate_level(path, wv, cfg)
        self.assertEqual(result["simulation"]["base_hp_final"], 95)
        self.assertEqual(result["objectives"]["f1"], abs(95 - 20))

    def test_f2_is_negative_exposure(self) -> None:
        cfg = frozen_config()
        path = PathSpace(cfg).canonical_path()
        wv = normalize_waves([[Batch("B", 3), Batch("B", 0), Batch("B", 0)]] + [[]] * 4)
        result = evaluate_level(path, wv, cfg)
        self.assertAlmostEqual(result["objectives"]["f2"], -result["objectives"]["exposure"])

    def test_exposure_does_not_equal_combat_damage(self) -> None:
        cfg = frozen_config()
        path = PathSpace(cfg).canonical_path()
        wv = normalize_waves([[Batch("B", 5), Batch("B", 0), Batch("B", 0)]] + [[]] * 4)
        result = evaluate_level(path, wv, cfg)
        exposure = result["objectives"]["exposure"]
        damage = result["simulation"]["total_damage"]
        # Damage is cumulative combat output; exposure is a per-length geometric rate.
        self.assertNotAlmostEqual(exposure, damage)
        self.assertGreater(damage, 0.0)

    def test_infeasible_objectives_are_infinite(self) -> None:
        cfg = frozen_config()
        result = evaluate_level([(0, 7), (14, 7)], normalize_waves([]), cfg)
        self.assertFalse(result["feasible"])
        self.assertTrue(math.isinf(result["objectives"]["f1"]))
        self.assertTrue(math.isinf(result["objectives"]["f2"]))


class TestGA(unittest.TestCase):
    def test_crossover_preserves_batch_blocks(self) -> None:
        cfg = frozen_config()
        rng = random.Random(0)
        a = random_waves(rng, cfg)
        b = random_waves(rng, cfg)
        child = crossover_waves(a, b, rng)
        a_blocks = {(x.type, x.count) for wave in a for x in wave}
        b_blocks = {(x.type, x.count) for wave in b for x in wave}
        for wave in child:
            for batch in wave:
                self.assertIn((batch.type, batch.count), a_blocks | b_blocks)

    def test_repair_enforces_total_bounds(self) -> None:
        cfg = frozen_config()
        cfg["waves"]["max_total_enemies"] = 20
        cfg["waves"]["min_total_enemies"] = 5
        rng = random.Random(3)
        huge = [[Batch("B", 10) for _ in range(3)] for _ in range(5)]
        repaired = repair_waves(huge, cfg, rng)
        self.assertLessEqual(waves_total(repaired), 20)
        self.assertGreaterEqual(waves_total(repaired), 5)

    def test_random_waves_shape(self) -> None:
        cfg = frozen_config()
        wv = random_waves(random.Random(1), cfg)
        self.assertEqual(len(wv), 5)
        self.assertTrue(all(len(w) == 3 for w in wv))

    def test_repair_enforces_wave_and_level_bounds(self) -> None:
        cfg = frozen_config()
        rng = random.Random(5)
        for _ in range(20):
            wv = random_waves(rng, cfg)
            self.assertGreaterEqual(waves_total(wv), cfg["waves"]["min_total_enemies"])
            self.assertLessEqual(waves_total(wv), cfg["waves"]["max_total_enemies"])
            for wave in wv:
                total = sum(b.count for b in wave)
                self.assertGreaterEqual(total, cfg["waves"]["min_total_per_wave"])
                self.assertLessEqual(total, cfg["waves"]["max_total_per_wave"])

    def test_count_deltas_match_spec(self) -> None:
        self.assertEqual(tuple(COUNT_DELTAS), (-3, -2, -1, 1, 2, 3))


class TestACO(unittest.TestCase):
    def test_constructs_feasible_paths(self) -> None:
        cfg = frozen_config()
        space = PathSpace(cfg)
        aco = ACOPathBuilder(space, cfg, random.Random(0))
        for path in aco.construct_many(5):
            ok, errors, _ = validate_path(path, cfg)
            self.assertTrue(ok, errors)

    def test_pheromone_clamped_and_deposited_from_archive(self) -> None:
        cfg = frozen_config()
        space = PathSpace(cfg)
        aco = ACOPathBuilder(space, cfg, random.Random(1))
        path = space.canonical_path()
        first, second, third = path[0], path[1], path[2]
        ind = Individual(path, tuple(), (10.0, -5.0), {}, True)
        aco.update_pheromone([ind])
        value = aco.tau[(first, second)]
        self.assertGreater(value, 0.0)
        self.assertLessEqual(value, aco.tau_max)
        self.assertGreaterEqual(value, aco.tau_min)
        self.assertEqual(value, aco.tau[(second, third)])


class TestNSGA2(unittest.TestCase):
    def test_dominance(self) -> None:
        a = Individual((), (), (1.0, 1.0), {}, True)
        b = Individual((), (), (2.0, 2.0), {}, True)
        self.assertTrue(dominates(a, b))
        self.assertFalse(dominates(b, a))
        self.assertFalse(dominates(a, a))

    def test_fast_nondominated_sort_ranks(self) -> None:
        p1 = Individual((), (), (1.0, 3.0), {}, True)
        p2 = Individual((), (), (2.0, 2.0), {}, True)
        p3 = Individual((), (), (3.0, 3.0), {}, True)
        fronts = fast_nondominated_sort([p1, p2, p3])
        self.assertEqual(len(fronts[0]), 2)  # p1, p2 nondominated
        self.assertIn(p3, fronts[1])

    def test_environmental_selection_respects_size(self) -> None:
        inds = [Individual((), (), (float(i), float(10 - i)), {}, True) for i in range(10)]
        selected = environmental_selection(inds, 4)
        self.assertEqual(len(selected), 4)

    def test_archive_stays_nondominated(self) -> None:
        archive = NondominatedArchive(50)
        inds = [
            Individual(((0, 0),), (), (1.0, 5.0), {}, True),
            Individual(((1, 0),), (), (2.0, 2.0), {}, True),
            Individual(((2, 0),), (), (5.0, 1.0), {}, True),
            Individual(((3, 0),), (), (3.0, 3.0), {}, True),  # dominated
        ]
        archive.update(inds)
        self.assertEqual(len(archive), 3)


class TestMetrics(unittest.TestCase):
    def test_pareto_filter(self) -> None:
        front = pareto_filter([(1, 5), (2, 2), (5, 1), (3, 3)])
        self.assertEqual(front, [(1, 5), (2, 2), (5, 1)])

    def test_hypervolume_known_value(self) -> None:
        # Single point (2,3) with reference (10,10) => 8*7.
        self.assertAlmostEqual(hypervolume_2d([(2, 3)], (10, 10)), 56.0)

    def test_hypervolume_two_points(self) -> None:
        # Front (1,4),(3,2); ref (10,10): 9*6 + 7*2 = 54 + 14 = 68.
        self.assertAlmostEqual(hypervolume_2d([(1, 4), (3, 2)], (10, 10)), 68.0)

    def test_igd_zero_on_identical_front(self) -> None:
        front = [(1, 4), (3, 2)]
        self.assertAlmostEqual(igd(front, front), 0.0)
        self.assertAlmostEqual(gd(front, front), 0.0)

    def test_spacing_zero_for_uniform(self) -> None:
        self.assertAlmostEqual(spacing([(0, 2), (1, 1), (2, 0)]), 0.0)

    def test_reference_front_merges(self) -> None:
        ref = reference_front([[(1, 5)], [(5, 1), (2, 2)]])
        self.assertEqual(ref, [(1, 5), (2, 2), (5, 1)])


class TestAlgorithms(unittest.TestCase):
    def test_budget_respected(self) -> None:
        cfg = frozen_config()
        p = _params(cfg)
        for method in ("hybrid", "nsga2", "spea2", "random", "no_aco", "no_ga", "no_nsga2"):
            result, _ev = run_algorithm(method, cfg, p, seed=0, budget=30)
            self.assertLessEqual(result["evaluations"], 30, method)
            self.assertGreaterEqual(result["evaluations"], 20, method)

    def test_hybrid_archive_nondominated(self) -> None:
        cfg = frozen_config()
        result, _ = run_algorithm("hybrid", cfg, _params(cfg), seed=1, budget=40)
        archive = NondominatedArchive(200)
        inds = [
            Individual(
                tuple(tuple(c) for c in item["path"]),
                tuple(
                    tuple(Batch(b["type"], b["count"]) for b in wave)
                    for wave in item["waves"]
                ),
                tuple(item["objectives"]),
                {},
                True,
            )
            for item in result["archive"]
        ]
        archive.update(inds)
        self.assertEqual(len(archive), len(inds))

    def test_determinism_same_seed(self) -> None:
        cfg = frozen_config()
        p = _params(cfg)
        r1, _ = run_algorithm("hybrid", cfg, p, seed=7, budget=30)
        r2, _ = run_algorithm("hybrid", cfg, p, seed=7, budget=30)
        self.assertEqual(
            json.dumps(r1["archive"], sort_keys=True),
            json.dumps(r2["archive"], sort_keys=True),
        )


class TestReferenceCases(unittest.TestCase):
    def test_reference_cases_feasibility_matches_python(self) -> None:
        cases = reference_cases()
        expected = reference_expected()
        for case in cases:
            cfg = case["config"]
            path = [tuple(c) for c in case["path"]]
            wv = normalize_waves(case["waves"])
            result = evaluate_level(path, wv, cfg)
            exp = expected[case["id"]]
            self.assertEqual(result["feasible"], exp["validation"]["ok"], case["id"])
            if exp["validation"]["ok"]:
                self.assertAlmostEqual(result["objectives"]["f1"], exp["objectives"]["f1"], places=5)
                self.assertAlmostEqual(
                    result["objectives"]["f2"] or 0.0, exp["objectives"]["f2"] or 0.0, places=5
                )


if __name__ == "__main__":
    unittest.main()
