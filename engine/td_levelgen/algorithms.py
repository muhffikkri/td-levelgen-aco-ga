"""Optimization algorithms and ablations for the pilot study.

The primary method is a loose ACO-GA-NSGA-II hybrid:
* ACO constructs the path,
* GA evolves the 5x3 batch genome,
* NSGA-II selects the joint path+wave solutions,
* pheromone is deposited from the nondominated archive paths.

Comparison and ablation methods share the same simulator, budget, initial
population and feasibility rules.
"""

from __future__ import annotations

import random
from typing import Any, Callable, Sequence

from .aco import ACOPathBuilder
from .archive import Individual, NondominatedArchive
from .domain import Batch, Cell
from .evaluator import ResearchEvaluator
from .ga import (
    crossover_waves,
    mutate_waves,
    random_waves,
    waves_to_json,
)
from .metrics import hypervolume_2d
from .nsga2 import (
    assign_rank_crowding,
    environmental_selection,
    tournament,
)
from .path import PathSpace
from .spea2 import spea2_environmental_selection, spea2_fitness, spea2_tournament


def _initial_paths(space: PathSpace, rng: random.Random, size: int) -> list[tuple[Cell, ...]]:
    paths: list[tuple[Cell, ...]] = []
    seen: set[tuple[Cell, ...]] = set()
    attempts = 0
    while len(paths) < size and attempts < size * 30:
        attempts += 1
        path = space.random_path(rng)
        if path in seen:
            continue
        seen.add(path)
        paths.append(path)
    while len(paths) < size:
        paths.append(space.random_path(rng))
    return paths


def initial_population(
    evaluator: ResearchEvaluator,
    space: PathSpace,
    rng: random.Random,
    size: int,
    config: dict[str, Any],
    path_sampler: Callable[[int], list[tuple[Cell, ...]]] | None = None,
) -> list[Individual]:
    """Generation-0 population from one-to-one shuffled path/composition pairs."""
    size = min(size, evaluator.remaining())
    if size <= 0:
        return []
    if path_sampler is None:
        paths = _initial_paths(space, rng, size)
    else:
        paths = path_sampler(size)
    compositions = [random_waves(rng, config) for _ in range(size)]
    order = list(range(min(len(paths), len(compositions))))
    rng.shuffle(order)
    pop: list[Individual] = []
    for index in order:
        if not evaluator.can_evaluate():
            break
        pop.append(evaluator.evaluate(paths[index], compositions[index], generation=0))
    return pop


def _generation_record(
    generation: int,
    population: Sequence[Individual],
    archive: NondominatedArchive,
    evaluator: ResearchEvaluator,
    reference_point: tuple[float, float],
) -> dict[str, Any]:
    feasible = [ind for ind in population if ind.feasible]
    return {
        "generation": generation,
        "evaluations": evaluator.evaluations,
        "population_size": len(population),
        "archive_size": len(archive),
        "best_f1": min((ind.f1 for ind in feasible), default=None),
        "best_f2": min((ind.f2 for ind in feasible), default=None),
        "archive_hypervolume": hypervolume_2d(archive.items, reference_point),
        "feasibility_rate": evaluator.feasibility_rate(),
    }


def _run_hybrid_like(
    evaluator: ResearchEvaluator,
    config: dict[str, Any],
    params: dict[str, Any],
    seed: int,
    use_aco: bool,
    use_ga: bool,
    selection: str,
) -> dict[str, Any]:
    space = PathSpace(config)
    rng_init = random.Random(seed * 1000 + 11)
    rng = random.Random(seed * 1000 + 23)
    mu = max(2, min(int(params["population_size"]), evaluator.budget))
    aco = ACOPathBuilder(
        space,
        config,
        rng,
        alpha=float(params["aco_alpha"]),
        beta=float(params["aco_beta"]),
        rho=float(params["aco_rho"]),
        q=float(params["aco_q"]),
    )
    if use_aco:
        pop = initial_population(
            evaluator, space, rng_init, mu, config, path_sampler=aco.construct_many
        )
    else:
        pop = initial_population(evaluator, space, rng_init, mu, config)
    archive = NondominatedArchive(int(params["archive_max_size"]))
    archive.update(pop)
    generations: list[dict[str, Any]] = []
    gen = 0
    max_generations = int(params.get("max_generations", 50))
    while evaluator.can_evaluate() and pop and gen < max_generations:
        gen += 1
        n = min(mu, evaluator.remaining())
        if n <= 0:
            break
        ranks, crowding = assign_rank_crowding(pop)
        spea2_scores = spea2_fitness(pop) if selection == "spea2" else None

        def pick_parent() -> Individual:
            if selection == "spea2":
                return spea2_tournament(pop, spea2_scores or {}, rng)
            if selection == "weighted":
                a = pop[rng.randrange(len(pop))]
                b = pop[rng.randrange(len(pop))]
                return a if _scalar(a, params) <= _scalar(b, params) else b
            return tournament(pop, ranks, crowding, rng)

        if use_aco:
            aco.update_pheromone(archive.items)
            paths = aco.construct_many(n)
        else:
            paths = [space.random_path(rng) for _ in range(n)]
        rng.shuffle(paths)
        offspring: list[Individual] = []
        for i in range(n):
            if not evaluator.can_evaluate():
                break
            if use_ga:
                p1 = pick_parent()
                p2 = pick_parent()
                if rng.random() < float(params.get("ga_crossover", 0.8)):
                    child_waves = crossover_waves(p1.waves, p2.waves, rng)
                else:
                    child_waves = tuple(p1.waves)
                child_waves = mutate_waves(
                    child_waves,
                    config,
                    rng,
                    p_type=float(params["ga_mutation_type"]),
                    p_count=float(params["ga_mutation_count"]),
                )
            else:
                child_waves = random_waves(rng, config)
            offspring.append(evaluator.evaluate(paths[i], child_waves, generation=gen))
        if not offspring:
            break
        archive.update(offspring)
        combined = list(pop) + list(offspring)
        if selection == "nsga2":
            pop = environmental_selection(combined, mu)
        elif selection == "spea2":
            pop = spea2_environmental_selection(combined, mu)
        elif selection == "weighted":
            pop = sorted(combined, key=lambda ind: _scalar(ind, params))[:mu]
        else:
            raise ValueError(f"unknown selection: {selection}")
        generations.append(
            _generation_record(gen, pop, archive, evaluator, params["reference_point"])
        )
    archive.update(pop)
    return {
        "method": evaluator.method,
        "seed": seed,
        "evaluations": evaluator.evaluations,
        "feasibility_rate": evaluator.feasibility_rate(),
        "generations": generations,
        "archive": archive.to_json(),
        "evaluation_log": evaluator.log,
    }


def _scalar(ind: Individual, params: dict[str, Any]) -> float:
    w1 = float(params["weighted_sum_w1"])
    w2 = float(params["weighted_sum_w2"])
    f1_scale = float(params["weighted_sum_f1_scale"])
    f2_scale = float(params["weighted_sum_f2_scale"])
    f1, f2 = ind.objectives
    return w1 * (f1 / f1_scale) + w2 * (f2 / f2_scale)


def run_hybrid(evaluator: ResearchEvaluator, config: dict[str, Any], params: dict[str, Any], seed: int) -> dict[str, Any]:
    return _run_hybrid_like(evaluator, config, params, seed, use_aco=True, use_ga=True, selection="nsga2")


def run_nsga2(evaluator: ResearchEvaluator, config: dict[str, Any], params: dict[str, Any], seed: int) -> dict[str, Any]:
    return _run_hybrid_like(evaluator, config, params, seed, use_aco=False, use_ga=True, selection="nsga2")


def run_spea2(evaluator: ResearchEvaluator, config: dict[str, Any], params: dict[str, Any], seed: int) -> dict[str, Any]:
    return _run_hybrid_like(evaluator, config, params, seed, use_aco=False, use_ga=True, selection="spea2")


def run_no_aco(evaluator: ResearchEvaluator, config: dict[str, Any], params: dict[str, Any], seed: int) -> dict[str, Any]:
    return _run_hybrid_like(evaluator, config, params, seed, use_aco=False, use_ga=True, selection="nsga2")


def run_no_ga(evaluator: ResearchEvaluator, config: dict[str, Any], params: dict[str, Any], seed: int) -> dict[str, Any]:
    return _run_hybrid_like(evaluator, config, params, seed, use_aco=True, use_ga=False, selection="nsga2")


def run_no_nsga2(evaluator: ResearchEvaluator, config: dict[str, Any], params: dict[str, Any], seed: int) -> dict[str, Any]:
    return _run_hybrid_like(evaluator, config, params, seed, use_aco=True, use_ga=True, selection="weighted")


def run_random(evaluator: ResearchEvaluator, config: dict[str, Any], params: dict[str, Any], seed: int) -> dict[str, Any]:
    space = PathSpace(config)
    rng_init = random.Random(seed * 1000 + 11)
    rng = random.Random(seed * 1000 + 23)
    mu = max(2, min(int(params["population_size"]), evaluator.budget))
    pop = initial_population(evaluator, space, rng_init, mu, config)
    archive = NondominatedArchive(int(params["archive_max_size"]))
    archive.update(pop)
    checkpoint = 0
    while evaluator.can_evaluate():
        path = space.random_path(rng)
        waves = random_waves(rng, config)
        ind = evaluator.evaluate(path, waves, generation=0)
        archive.update([ind])
        if evaluator.evaluations - checkpoint >= 50:
            checkpoint = evaluator.evaluations
            # Random search has no generations; emit periodic checkpoints.
    return {
        "method": evaluator.method,
        "seed": seed,
        "evaluations": evaluator.evaluations,
        "feasibility_rate": evaluator.feasibility_rate(),
        "generations": [
            _generation_record(0, pop, archive, evaluator, params["reference_point"])
        ],
        "archive": archive.to_json(),
        "evaluation_log": evaluator.log,
    }


ALGORITHMS: dict[str, Callable[[ResearchEvaluator, dict[str, Any], dict[str, Any], int], dict[str, Any]]] = {
    "hybrid": run_hybrid,
    "nsga2": run_nsga2,
    "spea2": run_spea2,
    "random": run_random,
    "no_aco": run_no_aco,
    "no_ga": run_no_ga,
    "no_nsga2": run_no_nsga2,
}


def run_algorithm(
    method: str,
    config: dict[str, Any],
    params: dict[str, Any],
    seed: int,
    budget: int,
) -> tuple[dict[str, Any], ResearchEvaluator]:
    if method not in ALGORITHMS:
        raise ValueError(f"unknown method {method!r}")
    evaluator = ResearchEvaluator(config, budget=budget, method=method, seed=seed)
    result = ALGORITHMS[method](evaluator, config, params, seed)
    return result, evaluator
