"""Deterministic tick-based Tower Defense simulator.

The update order is fixed and mirrored by ``prototype/sim-core.js``:

1. spawn all enemies whose spawn timestamp is due,
2. each ready tower (layout order) selects and damages a target,
3. alive enemies move by ``speed * dt`` and may leak,
4. advance the clock; stop on base destruction, completion or timeout.

Towers use *First Enemy on Path* (highest path progress, lowest id as tie
break).  Splash damage is applied to every alive enemy within the splash
radius of the primary target at fire time.  These rules are temporary
operational assumptions where the specification leaves the detail TBD.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Sequence

from .domain import Batch, Cell, PathInfo, normalize_waves
from .path import EPS, build_path_info, position_at, validate_path

INF = float("inf")


@dataclass(frozen=True)
class SpawnEvent:
    time: float
    wave: int
    batch: int
    enemy_type: str


class EnemyState:
    __slots__ = (
        "id",
        "type",
        "hp",
        "max_hp",
        "speed",
        "base_damage",
        "spawn_time",
        "progress",
        "alive",
        "killed",
        "leaked",
        "death_time",
        "x",
        "y",
    )

    def __init__(self, enemy_id: int, etype: str, stats: dict[str, Any], spawn_time: float):
        self.id = enemy_id
        self.type = etype
        self.hp = float(stats["hp"])
        self.max_hp = float(stats["hp"])
        self.speed = float(stats["speed"])
        self.base_damage = int(stats["base_damage"])
        self.spawn_time = float(spawn_time)
        self.progress = 0.0
        self.alive = True
        self.killed = False
        self.leaked = False
        self.death_time: float | None = None
        self.x = 0.0
        self.y = 0.0


class TowerState:
    __slots__ = (
        "index",
        "type",
        "x",
        "y",
        "damage",
        "range",
        "fire_rate",
        "period",
        "kind",
        "splash_radius",
        "next_fire",
        "shots",
        "damage_done",
        "kills",
    )

    def __init__(self, index: int, raw: dict[str, Any], stats: dict[str, Any]):
        self.index = index
        self.type = raw["type"]
        self.x = int(raw["cell"][0])
        self.y = int(raw["cell"][1])
        self.damage = float(stats["damage"])
        self.range = float(stats["range"])
        self.fire_rate = float(stats["fire_rate"])
        self.period = 1.0 / self.fire_rate if self.fire_rate > 0 else INF
        self.kind = str(stats.get("kind", "single"))
        self.splash_radius = float(stats.get("splash_radius", 0.0))
        self.next_fire = 0.0
        self.shots = 0
        self.damage_done = 0.0
        self.kills = 0


def build_spawn_schedule(
    waves: Sequence[Sequence[Batch]],
    config: dict[str, Any],
) -> list[SpawnEvent]:
    """Build the confirmed spawn timetable.

    Confirmed rule: 1.0 s between enemies inside a batch; the next batch starts
    only after every enemy of the previous batch has been spawned (it does not
    wait for those enemies to die or leak).  Empty batches are skipped without
    adding delay.  A distinct wave gap is a temporary assumption (TBD).
    """
    interval = float(config["simulation"]["spawn_interval"])
    wave_gap = float(config["simulation"]["wave_gap"])
    events: list[SpawnEvent] = []
    clock = 0.0
    for wi, wave in enumerate(waves):
        if not any(b.count > 0 for b in wave):
            continue
        batch_start = clock
        wave_last_spawn: float | None = None
        for bi, batch in enumerate(wave):
            count = int(batch.count)
            if count <= 0:
                continue
            for j in range(count):
                events.append(
                    SpawnEvent(
                        time=batch_start + j * interval,
                        wave=wi,
                        batch=bi,
                        enemy_type=batch.type,
                    )
                )
            wave_last_spawn = batch_start + (count - 1) * interval
            # Next batch waits one spawn interval after the previous batch's
            # last spawn; this preserves the 1 s cadence across batch borders.
            batch_start = wave_last_spawn + interval
        if wave_last_spawn is not None:
            # Wave transition is deliberately different from a batch transition.
            clock = wave_last_spawn + wave_gap
    events.sort(key=lambda e: (e.time, e.wave, e.batch))
    return events


def _enemy_coverage_distance(enemy: EnemyState, info: PathInfo) -> tuple[float, float]:
    px, py = position_at(info, enemy.progress)
    enemy.x, enemy.y = px, py
    return px, py


def _select_target(tower: TowerState, enemies: Sequence[EnemyState], info: PathInfo) -> EnemyState | None:
    best: EnemyState | None = None
    for enemy in enemies:
        if not enemy.alive:
            continue
        px, py = position_at(info, enemy.progress)
        enemy.x, enemy.y = px, py
        dx = px - tower.x
        dy = py - tower.y
        if (dx * dx + dy * dy) ** 0.5 <= tower.range + EPS:
            if best is None or enemy.progress > best.progress + EPS:
                best = enemy
            elif abs(enemy.progress - best.progress) <= EPS:
                if enemy.spawn_time < best.spawn_time - EPS:
                    best = enemy
                elif abs(enemy.spawn_time - best.spawn_time) <= EPS and enemy.id < best.id:
                    best = enemy
    return best


def _apply_damage(enemy: EnemyState, damage: float, tower: TowerState, now: float) -> None:
    if not enemy.alive:
        return
    actual = min(enemy.hp, damage)
    enemy.hp -= damage
    tower.damage_done += actual
    if enemy.hp <= EPS:
        enemy.hp = 0.0
        enemy.alive = False
        enemy.killed = True
        enemy.death_time = now
        tower.kills += 1


def simulate(
    path: Sequence[Cell],
    waves: Sequence[Sequence[Batch]],
    config: dict[str, Any],
    seed: int = 0,
    record_trace: bool = False,
) -> dict[str, Any]:
    del seed  # the frozen simulation is deterministic; seed is retained for logs
    feasible, errors, info = validate_path(path, config)
    if not feasible or info is None:
        return {
            "feasible": False,
            "validation_errors": errors,
            "base_hp_final": None,
            "spawned": 0,
            "killed": 0,
            "leaked": 0,
            "alive_at_end": 0,
            "unresolved": 0,
            "timed_out": False,
            "duration": 0.0,
            "end_reason": "infeasible_path",
            "total_damage": 0.0,
            "tower_stats": [],
            "per_type": {},
            "trace": [] if record_trace else None,
        }

    waves = normalize_waves(waves)
    schedule = build_spawn_schedule(waves, config)
    enemies: list[EnemyState] = []
    enemies_cfg = config["enemies"]
    tower_types = config["towers"]["types"]
    towers = [
        TowerState(i, raw, tower_types[raw["type"]])
        for i, raw in enumerate(config["towers"]["layout"])
    ]
    base_hp = float(config["environment"]["base_hp"])
    target_hp = float(config["simulation"]["base_hp_target"])
    dt = float(config["simulation"]["dt"])
    timeout = float(config["simulation"]["timeout"])
    early_stop = bool(config["simulation"].get("early_stop_on_base_destroyed", True))
    total_length = info.total_length

    spawned = 0
    killed = 0
    leaked = 0
    spawned_by_type = {k: 0 for k in enemies_cfg}
    killed_by_type = {k: 0 for k in enemies_cfg}
    leaked_by_type = {k: 0 for k in enemies_cfg}

    next_spawn = 0
    now = 0.0
    end_reason = "timeout"
    trace: list[dict[str, Any]] = []
    max_steps = int(timeout / dt) + 10
    step = 0

    while step < max_steps:
        step += 1
        # 1) Spawn due enemies.
        while next_spawn < len(schedule) and schedule[next_spawn].time <= now + EPS:
            event = schedule[next_spawn]
            enemy = EnemyState(spawned, event.enemy_type, enemies_cfg[event.enemy_type], event.time)
            enemies.append(enemy)
            spawned += 1
            spawned_by_type[event.enemy_type] = spawned_by_type.get(event.enemy_type, 0) + 1
            next_spawn += 1

        # 2) Towers fire in layout order.
        for tower in towers:
            if now + EPS < tower.next_fire:
                continue
            target = _select_target(tower, enemies, info)
            if target is None:
                continue
            tower.shots += 1
            if tower.kind == "splash" and tower.splash_radius > 0:
                tx, ty = target.x, target.y
                for enemy in enemies:
                    if not enemy.alive:
                        continue
                    ex, ey = position_at(info, enemy.progress)
                    enemy.x, enemy.y = ex, ey
                    dx = ex - tx
                    dy = ey - ty
                    if (dx * dx + dy * dy) ** 0.5 <= tower.splash_radius + EPS:
                        _apply_damage(enemy, tower.damage, tower, now)
            else:
                _apply_damage(target, tower.damage, tower, now)
            tower.next_fire = now + tower.period

        # 3) Move alive enemies and resolve leaks.
        for enemy in enemies:
            if not enemy.alive:
                continue
            enemy.progress += enemy.speed * dt
            if enemy.progress + EPS >= total_length:
                enemy.progress = total_length
                enemy.x, enemy.y = position_at(info, total_length)
                enemy.alive = False
                enemy.leaked = True
                enemy.death_time = now + dt
                leaked += 1
                leaked_by_type[enemy.type] = leaked_by_type.get(enemy.type, 0) + 1
                base_hp = max(0.0, base_hp - enemy.base_damage)

        # Recompute kill counters from flags (cheap and robust against any future
        # change in damage application order).
        killed = sum(1 for e in enemies if e.killed)
        killed_by_type = {
            k: sum(1 for e in enemies if e.killed and e.type == k) for k in enemies_cfg
        }

        if record_trace:
            trace.append(
                {
                    "t": now,
                    "base_hp": base_hp,
                    "enemies": [
                        [round(e.x, 6), round(e.y, 6), e.type, round(e.hp, 6), e.max_hp]
                        for e in enemies
                        if e.alive
                    ],
                }
            )

        now += dt

        # 4) Termination.
        if early_stop and base_hp <= 0:
            end_reason = "base_destroyed"
            break
        if next_spawn >= len(schedule) and not any(e.alive for e in enemies):
            end_reason = "completed"
            break
        if now > timeout + EPS:
            end_reason = "timeout"
            break
    else:
        end_reason = "max_steps"

    alive_at_end = sum(1 for e in enemies if e.alive)
    duration = now
    total_damage = sum(t.damage_done for t in towers)
    unresolved = alive_at_end if end_reason == "timeout" else 0
    per_type = {
        k: {
            "spawned": spawned_by_type.get(k, 0),
            "killed": killed_by_type.get(k, 0),
            "leaked": leaked_by_type.get(k, 0),
            "alive": sum(1 for e in enemies if e.alive and e.type == k),
        }
        for k in enemies_cfg
    }

    return {
        "feasible": True,
        "validation_errors": [],
        "base_hp_final": base_hp,
        "base_hp_target": target_hp,
        "path_length": total_length,
        "internal_waypoints": info.internal_waypoints,
        "scheduled_total": len(schedule),
        "spawned": spawned,
        "killed": killed,
        "leaked": leaked,
        "alive_at_end": alive_at_end,
        "unresolved": unresolved,
        "timed_out": end_reason == "timeout",
        "duration": duration,
        "end_reason": end_reason,
        "total_damage": total_damage,
        "tower_stats": [
            {
                "index": t.index,
                "type": t.type,
                "cell": [t.x, t.y],
                "shots": t.shots,
                "damage": t.damage_done,
                "kills": t.kills,
            }
            for t in towers
        ],
        "per_type": per_type,
        "waves_total": sum(b.count for wave in waves for b in wave),
        "trace": trace if record_trace else None,
    }
