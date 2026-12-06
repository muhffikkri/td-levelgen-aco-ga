/*
 * Tower Defense simulator core shared by the browser prototype and Node parity
 * checks.  The update order, spawn timetable, targeting, splash handling and
 * exposure formula deliberately mirror engine/td_levelgen/simulator.py.
 *
 * No external dependencies.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.TDSim = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const EPS = 1e-9;
  const INF = Infinity;

  function normalizeWaves(waves, wavesCount, slots) {
    wavesCount = wavesCount || 5;
    slots = slots || 3;
    const out = [];
    for (let wi = 0; wi < wavesCount; wi++) {
      const raw = waves && waves[wi] ? waves[wi] : [];
      const row = [];
      for (let bi = 0; bi < slots; bi++) {
        const item = raw[bi] || { type: "B", count: 0 };
        let type = String(item.type || "B").toUpperCase();
        if (["B", "F", "T"].indexOf(type) === -1) type = "B";
        let count = parseInt(item.count, 10);
        if (!Number.isFinite(count)) count = 0;
        row.push({ type: type, count: Math.max(0, count) });
      }
      out.push(row);
    }
    return out;
  }

  function cellKey(c) {
    return c[0] + "," + c[1];
  }

  function fmtCell(c) {
    return "(" + c[0] + ", " + c[1] + ")";
  }

  function segmentCells(a, b) {
    const ax = a[0], ay = a[1], bx = b[0], by = b[1];
    if (ax !== bx && ay !== by) throw new Error("non-orthogonal segment " + fmtCell(a) + "->" + fmtCell(b));
    const cells = [];
    if (ax === bx) {
      const step = by >= ay ? 1 : -1;
      for (let y = ay; ; y += step) {
        cells.push([ax, y]);
        if (y === by) break;
      }
    } else {
      const step = bx >= ax ? 1 : -1;
      for (let x = ax; ; x += step) {
        cells.push([x, ay]);
        if (x === bx) break;
      }
    }
    return cells;
  }

  function pathInfo(path) {
    if (!path || path.length < 2) throw new Error("path needs at least two cells");
    const waypoints = path.map(function (c) { return [Number(c[0]), Number(c[1])]; });
    const segments = [];
    const cumulative = [0];
    let total = 0;
    for (let i = 0; i + 1 < waypoints.length; i++) {
      const a = waypoints[i], b = waypoints[i + 1];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      if (dx !== 0 && dy !== 0) throw new Error("non-orthogonal segment " + fmtCell(a) + "->" + fmtCell(b));
      const length = Math.abs(dx) + Math.abs(dy);
      if (length <= 0) throw new Error("zero-length segment at " + fmtCell(a));
      segments.push([a, b, length]);
      total += length;
      cumulative.push(total);
    }
    return {
      waypoints: waypoints,
      segments: segments,
      cumulative: cumulative,
      total_length: total,
      internal_waypoints: Math.max(0, waypoints.length - 2)
    };
  }

  function pathCells(path) {
    if (!path || !path.length) return [];
    const cells = [[Number(path[0][0]), Number(path[0][1])]];
    for (let i = 0; i + 1 < path.length; i++) {
      const seg = segmentCells(path[i], path[i + 1]);
      for (let j = 1; j < seg.length; j++) cells.push(seg[j]);
    }
    return cells;
  }

  function pathLength(path) {
    return pathInfo(path).total_length;
  }

  function towerDps(stats) {
    return Number(stats.damage) * Number(stats.fire_rate);
  }

  function validatePath(path, config, requireMonotoneEast) {
    let info = null;
    const errors = [];
    try {
      info = pathInfo(path);
    } catch (err) {
      return { ok: false, errors: [String(err.message || err)], info: null };
    }
    const width = Number(config.environment.grid.width);
    const height = Number(config.environment.grid.height);
    const spawn = config.environment.spawn;
    const base = config.environment.base;
    const towers = {};
    (config.towers.layout || []).forEach(function (t) { towers[cellKey(t.cell)] = true; });
    const kMin = Number(config.path.k_min);
    const kMax = Number(config.path.k_max);

    if (path[0][0] !== spawn[0] || path[0][1] !== spawn[1]) {
      errors.push("path must start at spawn " + fmtCell(spawn) + ", got " + fmtCell(path[0]));
    }
    const last = path[path.length - 1];
    if (last[0] !== base[0] || last[1] !== base[1]) {
      errors.push("path must end at base " + fmtCell(base) + ", got " + fmtCell(last));
    }
    if (info.internal_waypoints < kMin || info.internal_waypoints > kMax) {
      errors.push("internal waypoint count " + info.internal_waypoints + " outside [" + kMin + ", " + kMax + "]");
    }

    const seenWaypoints = {};
    for (let i = 0; i < path.length; i++) {
      const c = path[i];
      const x = Number(c[0]), y = Number(c[1]);
      if (x < 0 || x >= width || y < 0 || y >= height) errors.push("waypoint " + i + " out of bounds: " + fmtCell(c));
      if (towers[cellKey([x, y])]) errors.push("waypoint " + i + " lies on tower cell " + fmtCell(c));
      if (seenWaypoints[cellKey([x, y])]) errors.push("path revisits cell " + fmtCell(c));
      seenWaypoints[cellKey([x, y])] = true;
    }

    let all = [];
    try {
      all = pathCells(path);
    } catch (err) {
      errors.push(String(err.message || err));
    }
    let blocked = false;
    for (let i = 0; i < all.length; i++) {
      const c = all[i];
      if (c[0] < 0 || c[0] >= width || c[1] < 0 || c[1] >= height) {
        errors.push("segment leaves grid at " + fmtCell(c));
        blocked = true;
        break;
      }
      if (towers[cellKey(c)]) {
        errors.push("segment crosses tower cell " + fmtCell(c));
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      const seenCells = {};
      for (let i = 0; i < all.length; i++) {
        const key = cellKey(all[i]);
        if (i === 0) {
          seenCells[key] = true;
          continue;
        }
        if (seenCells[key]) {
          errors.push("self-intersecting/overlapping path at " + fmtCell(all[i]));
          break;
        }
        seenCells[key] = true;
      }
    }

    if (requireMonotoneEast) {
      for (let i = 0; i + 1 < path.length; i++) {
        if (Number(path[i + 1][0]) < Number(path[i][0])) {
          errors.push("path violates monotone-east policy");
          break;
        }
      }
    }
    if (info.internal_waypoints === 0 && path.length !== 2) {
      errors.push("inconsistent internal waypoint count");
    }
    return { ok: errors.length === 0, errors: errors, info: info };
  }

  function positionAt(info, distance) {
    if (distance <= 0) {
      return [info.waypoints[0][0], info.waypoints[0][1]];
    }
    if (distance >= info.total_length) {
      const last = info.waypoints[info.waypoints.length - 1];
      return [last[0], last[1]];
    }
    for (let i = 0; i < info.segments.length; i++) {
      const seg = info.segments[i];
      const start = info.cumulative[i];
      const a = seg[0], b = seg[1], length = seg[2];
      if (distance <= start + length + EPS) {
        const t = (distance - start) / length;
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      }
    }
    const last = info.waypoints[info.waypoints.length - 1];
    return [last[0], last[1]];
  }

  function exposure(path, config, step) {
    const info = pathInfo(path);
    if (info.total_length <= 0) return 0;
    if (step == null) step = Number(config.objectives.exposure_sample_step);
    const n = Math.max(1, Math.ceil(info.total_length / step));
    const ds = info.total_length / n;
    const towers = [];
    (config.towers.layout || []).forEach(function (tower) {
      const stats = config.towers.types[tower.type];
      towers.push([tower.cell, Number(stats.range), towerDps(stats)]);
    });
    let total = 0;
    for (let i = 0; i < n; i++) {
      const p = positionAt(info, (i + 0.5) * ds);
      let cov = 0;
      for (let t = 0; t < towers.length; t++) {
        const tx = towers[t][0][0], ty = towers[t][0][1];
        const rng = towers[t][1], dps = towers[t][2];
        const dx = p[0] - tx, dy = p[1] - ty;
        if (Math.sqrt(dx * dx + dy * dy) <= rng + EPS) cov += dps;
      }
      total += cov;
    }
    return total / n;
  }

  function buildSpawnSchedule(waves, config) {
    const normalized = normalizeWaves(waves);
    const interval = Number(config.simulation.spawn_interval);
    const waveGap = Number(config.simulation.wave_gap);
    const events = [];
    let clock = 0;
    for (let wi = 0; wi < normalized.length; wi++) {
      const wave = normalized[wi];
      if (!wave.some(function (b) { return b.count > 0; })) continue;
      let batchStart = clock;
      let waveLast = null;
      for (let bi = 0; bi < wave.length; bi++) {
        const count = wave[bi].count;
        if (count <= 0) continue;
        for (let j = 0; j < count; j++) {
          events.push({ time: batchStart + j * interval, wave: wi, batch: bi, enemy_type: wave[bi].type });
        }
        waveLast = batchStart + (count - 1) * interval;
        batchStart = waveLast + interval;
      }
      if (waveLast !== null) clock = waveLast + waveGap;
    }
    events.sort(function (a, b) {
      if (a.time !== b.time) return a.time - b.time;
      if (a.wave !== b.wave) return a.wave - b.wave;
      return a.batch - b.batch;
    });
    return events;
  }

  function makeTowers(config) {
    const types = config.towers.types;
    return (config.towers.layout || []).map(function (raw, index) {
      const stats = types[raw.type];
      const period = Number(stats.fire_rate) > 0 ? 1 / Number(stats.fire_rate) : INF;
      return {
        index: index,
        type: raw.type,
        x: Number(raw.cell[0]),
        y: Number(raw.cell[1]),
        damage: Number(stats.damage),
        range: Number(stats.range),
        fire_rate: Number(stats.fire_rate),
        period: period,
        kind: stats.kind || "single",
        splash_radius: Number(stats.splash_radius || 0),
        next_fire: 0,
        shots: 0,
        damage_done: 0,
        kills: 0
      };
    });
  }

  function makeEnemy(id, type, stats, spawnTime) {
    return {
      id: id,
      type: type,
      hp: Number(stats.hp),
      max_hp: Number(stats.hp),
      speed: Number(stats.speed),
      base_damage: Number(stats.base_damage),
      spawn_time: spawnTime,
      progress: 0,
      alive: true,
      killed: false,
      leaked: false,
      death_time: null,
      x: 0,
      y: 0
    };
  }

  function selectTarget(tower, enemies, info) {
    let best = null;
    for (let i = 0; i < enemies.length; i++) {
      const enemy = enemies[i];
      if (!enemy.alive) continue;
      const p = positionAt(info, enemy.progress);
      enemy.x = p[0];
      enemy.y = p[1];
      const dx = p[0] - tower.x, dy = p[1] - tower.y;
      if (Math.sqrt(dx * dx + dy * dy) <= tower.range + EPS) {
        if (best === null || enemy.progress > best.progress + EPS ||
            (Math.abs(enemy.progress - best.progress) <= EPS && enemy.id < best.id)) {
          best = enemy;
        }
      }
    }
    return best;
  }

  function applyDamage(enemy, damage, tower, now) {
    if (!enemy.alive) return;
    const actual = Math.min(enemy.hp, damage);
    enemy.hp -= damage;
    tower.damage_done += actual;
    if (enemy.hp <= EPS) {
      enemy.hp = 0;
      enemy.alive = false;
      enemy.killed = true;
      enemy.death_time = now;
      tower.kills += 1;
    }
  }

  function round6(v) {
    return Math.round(v * 1e6) / 1e6;
  }

  function simulate(path, waves, config, opts) {
    opts = opts || {};
    const recordTrace = !!opts.record_trace;
    const validation = validatePath(path, config, false);
    if (!validation.ok) {
      return {
        feasible: false,
        validation_errors: validation.errors,
        base_hp_final: null,
        spawned: 0,
        killed: 0,
        leaked: 0,
        alive_at_end: 0,
        duration: 0,
        end_reason: "infeasible_path",
        total_damage: 0,
        tower_stats: [],
        per_type: {},
        trace: recordTrace ? [] : null
      };
    }
    const info = validation.info;
    const normalized = normalizeWaves(waves);
    const schedule = buildSpawnSchedule(normalized, config);
    const enemyTypes = config.enemies;
    const typeKeys = Object.keys(enemyTypes);
    const towers = makeTowers(config);
    let baseHp = Number(config.environment.base_hp);
    const targetHp = Number(config.simulation.base_hp_target);
    const dt = Number(config.simulation.dt);
    const timeout = Number(config.simulation.timeout);
    const earlyStop = config.simulation.early_stop_on_base_destroyed !== false;
    const totalLength = info.total_length;

    const enemies = [];
    const spawnedByType = {};
    const killedByType = {};
    const leakedByType = {};
    typeKeys.forEach(function (k) { spawnedByType[k] = 0; killedByType[k] = 0; leakedByType[k] = 0; });

    let spawned = 0;
    let killed = 0;
    let leaked = 0;
    let nextSpawn = 0;
    let now = 0;
    let endReason = "max_steps";
    const trace = [];
    const maxSteps = Math.floor(timeout / dt) + 10;
    let step = 0;

    while (step < maxSteps) {
      step += 1;
      while (nextSpawn < schedule.length && schedule[nextSpawn].time <= now + EPS) {
        const event = schedule[nextSpawn];
        const enemy = makeEnemy(spawned, event.enemy_type, enemyTypes[event.enemy_type], event.time);
        enemies.push(enemy);
        spawned += 1;
        spawnedByType[event.enemy_type] = (spawnedByType[event.enemy_type] || 0) + 1;
        nextSpawn += 1;
      }

      // Visual-only shot log (never consumed by parity checks).  The Python
      // engine remains the numeric reference; this exists so the browser can
      // draw projectiles for the exact ticks on which towers fired.
      const frameShots = recordTrace ? [] : null;

      for (let ti = 0; ti < towers.length; ti++) {
        const tower = towers[ti];
        if (now + EPS < tower.next_fire) continue;
        const target = selectTarget(tower, enemies, info);
        if (target === null) continue;
        tower.shots += 1;
        if (recordTrace) {
          frameShots.push({
            from: [tower.x, tower.y],
            to: [round6(target.x), round6(target.y)],
            type: tower.type,
            kind: tower.kind,
            splash: tower.kind === "splash" ? tower.splash_radius : 0
          });
        }
        if (tower.kind === "splash" && tower.splash_radius > 0) {
          const tx = target.x, ty = target.y;
          for (let ei = 0; ei < enemies.length; ei++) {
            const enemy = enemies[ei];
            if (!enemy.alive) continue;
            const p = positionAt(info, enemy.progress);
            enemy.x = p[0];
            enemy.y = p[1];
            const dx = p[0] - tx, dy = p[1] - ty;
            if (Math.sqrt(dx * dx + dy * dy) <= tower.splash_radius + EPS) {
              applyDamage(enemy, tower.damage, tower, now);
            }
          }
        } else {
          applyDamage(target, tower.damage, tower, now);
        }
        tower.next_fire = now + tower.period;
      }

      for (let ei = 0; ei < enemies.length; ei++) {
        const enemy = enemies[ei];
        if (!enemy.alive) continue;
        enemy.progress += enemy.speed * dt;
        if (enemy.progress + EPS >= totalLength) {
          enemy.progress = totalLength;
          const p = positionAt(info, totalLength);
          enemy.x = p[0];
          enemy.y = p[1];
          enemy.alive = false;
          enemy.leaked = true;
          enemy.death_time = now + dt;
          leaked += 1;
          leakedByType[enemy.type] = (leakedByType[enemy.type] || 0) + 1;
          baseHp = Math.max(0, baseHp - enemy.base_damage);
        }
      }

      killed = 0;
      typeKeys.forEach(function (k) { killedByType[k] = 0; });
      for (let ei = 0; ei < enemies.length; ei++) {
        const enemy = enemies[ei];
        if (enemy.killed) {
          killed += 1;
          killedByType[enemy.type] = (killedByType[enemy.type] || 0) + 1;
        }
      }

      if (recordTrace) {
        const frameEnemies = [];
        for (let ei = 0; ei < enemies.length; ei++) {
          const e = enemies[ei];
          if (!e.alive) continue;
          frameEnemies.push([round6(e.x), round6(e.y), e.type, round6(e.hp), e.max_hp, e.id]);
        }
        trace.push({ t: now, base_hp: baseHp, enemies: frameEnemies, shots: frameShots });
      }

      now += dt;

      if (earlyStop && baseHp <= 0) { endReason = "base_destroyed"; break; }
      if (nextSpawn >= schedule.length && !enemies.some(function (e) { return e.alive; })) {
        endReason = "completed";
        break;
      }
      if (now > timeout + EPS) { endReason = "timeout"; break; }
    }

    let aliveAtEnd = 0;
    for (let ei = 0; ei < enemies.length; ei++) if (enemies[ei].alive) aliveAtEnd += 1;
    const totalDamage = towers.reduce(function (s, t) { return s + t.damage_done; }, 0);
    const perType = {};
    typeKeys.forEach(function (k) {
      let alive = 0;
      for (let ei = 0; ei < enemies.length; ei++) {
        if (enemies[ei].alive && enemies[ei].type === k) alive += 1;
      }
      perType[k] = {
        spawned: spawnedByType[k] || 0,
        killed: killedByType[k] || 0,
        leaked: leakedByType[k] || 0,
        alive: alive
      };
    });

    return {
      feasible: true,
      validation_errors: [],
      base_hp_final: baseHp,
      base_hp_target: targetHp,
      path_length: totalLength,
      internal_waypoints: info.internal_waypoints,
      scheduled_total: schedule.length,
      spawned: spawned,
      killed: killed,
      leaked: leaked,
      alive_at_end: aliveAtEnd,
      duration: now,
      end_reason: endReason,
      total_damage: totalDamage,
      tower_stats: towers.map(function (t) {
        return {
          index: t.index,
          type: t.type,
          cell: [t.x, t.y],
          shots: t.shots,
          damage: t.damage_done,
          kills: t.kills
        };
      }),
      per_type: perType,
      waves_total: normalized.reduce(function (s, wave) {
        return s + wave.reduce(function (ss, b) { return ss + b.count; }, 0);
      }, 0),
      trace: recordTrace ? trace : null
    };
  }

  function evaluate(path, waves, config, opts) {
    opts = opts || {};
    const validation = validatePath(path, config, false);
    if (!validation.ok) {
      return {
        feasible: false,
        validation_errors: validation.errors,
        objectives: { feasible: false, f1: INF, f2: INF, exposure: null, base_hp_final: null },
        simulation: null,
        path: path,
        waves: normalizeWaves(waves)
      };
    }
    const sim = simulate(path, waves, config, opts);
    const exp = opts.exposure_value != null ? opts.exposure_value : exposure(path, config);
    const target = Number(config.simulation.base_hp_target);
    const f1 = Math.abs(sim.base_hp_final - target);
    const f2 = -exp;
    return {
      feasible: !!sim.feasible,
      validation_errors: [],
      objectives: {
        feasible: !!sim.feasible,
        f1: f1,
        f2: f2,
        exposure: exp,
        base_hp_final: sim.base_hp_final,
        target_hp: target
      },
      simulation: sim,
      path: path,
      waves: normalizeWaves(waves)
    };
  }

  /* ------------------------------------------------------------------ */
  /* Monotone-east feasible path space for the prototype editor.        */
  /* ------------------------------------------------------------------ */

  function PathSpace(config, rng) {
    this.config = config;
    this.rng = rng || Math.random;
    this.width = Number(config.environment.grid.width);
    this.height = Number(config.environment.grid.height);
    this.spawn = [Number(config.environment.spawn[0]), Number(config.environment.spawn[1])];
    this.base = [Number(config.environment.base[0]), Number(config.environment.base[1])];
    this.towers = {};
    const self = this;
    (config.towers.layout || []).forEach(function (t) { self.towers[cellKey(t.cell)] = true; });
    this.kMin = Number(config.path.k_min);
    this.kMax = Number(config.path.k_max);
    this.maxPairs = Math.max(0, Math.floor(this.kMax / 2));
    this._memo = {};
  }

  PathSpace.prototype.hClear = function (x1, x2, y) {
    if (x1 > x2) { const tmp = x1; x1 = x2; x2 = tmp; }
    if (y < 0 || y >= this.height || x1 < 0 || x2 >= this.width) return false;
    for (let x = x1; x <= x2; x++) if (this.towers[cellKey([x, y])]) return false;
    return true;
  };

  PathSpace.prototype.vClear = function (x, y1, y2) {
    if (y1 > y2) { const tmp = y1; y1 = y2; y2 = tmp; }
    if (x < 0 || x >= this.width || y1 < 0 || y2 >= this.height) return false;
    for (let y = y1; y <= y2; y++) if (this.towers[cellKey([x, y])]) return false;
    return true;
  };

  PathSpace.prototype.crossesBase = function (x, yFrom, yTo) {
    const bx = this.base[0], by = this.base[1];
    if (x !== bx) return false;
    if (yFrom === by && yTo !== by) return true;
    if ((yFrom - by) * (yTo - by) < 0) return true;
    return false;
  };

  PathSpace.prototype.pairValid = function (x, y, x2, y2) {
    if (x2 <= x || x2 < 0 || x2 >= this.width || y2 < 0 || y2 >= this.height) return false;
    if (y2 === y) return false;
    if (!this.hClear(x, x2, y)) return false;
    if (!this.vClear(x2, y, y2)) return false;
    if (this.crossesBase(x2, y, y2)) return false;
    return true;
  };

  PathSpace.prototype.finishPossible = function (x, y) {
    const bx = this.base[0], by = this.base[1];
    if (x === bx && y === by) return true;
    if (y !== by) return false;
    if (x > bx) return false;
    return this.hClear(x, bx, by);
  };

  PathSpace.prototype.reachable = function (x, y, pairsLeft) {
    const key = x + "," + y + "," + pairsLeft;
    if (Object.prototype.hasOwnProperty.call(this._memo, key)) return this._memo[key];
    let result = false;
    if (x === this.base[0] && y === this.base[1]) result = true;
    else if (this.finishPossible(x, y)) result = true;
    else if (pairsLeft <= 0) result = false;
    else {
      for (let x2 = x + 1; x2 < this.width && !result; x2++) {
        for (let y2 = 0; y2 < this.height; y2++) {
          if (!this.pairValid(x, y, x2, y2)) continue;
          if (this.reachable(x2, y2, pairsLeft - 1)) { result = true; break; }
        }
      }
    }
    this._memo[key] = result;
    return result;
  };

  PathSpace.prototype.candidateMoves = function (x, y, pairsLeft) {
    const moves = [];
    if (pairsLeft <= 0) return moves;
    for (let x2 = x + 1; x2 < this.width; x2++) {
      for (let y2 = 0; y2 < this.height; y2++) {
        if (!this.pairValid(x, y, x2, y2)) continue;
        if (this.reachable(x2, y2, pairsLeft - 1)) moves.push([x2, y2]);
      }
    }
    return moves;
  };

  PathSpace.prototype.pathFromActions = function (actions) {
    const nodes = [this.spawn];
    let current = this.spawn;
    for (let i = 0; i < actions.length; i++) {
      const action = actions[i];
      if (action === null) {
        if (current[1] !== this.base[1]) throw new Error("finish action requires base row");
        if (current[0] !== this.base[0] || current[1] !== this.base[1]) nodes.push(this.base);
        current = this.base;
        continue;
      }
      const x2 = action[0], y2 = action[1];
      const elbow = [x2, current[1]];
      if (elbow[0] !== nodes[nodes.length - 1][0] || elbow[1] !== nodes[nodes.length - 1][1]) nodes.push(elbow);
      const corner = [x2, y2];
      if (corner[0] !== nodes[nodes.length - 1][0] || corner[1] !== nodes[nodes.length - 1][1]) nodes.push(corner);
      current = corner;
    }
    if (current[0] !== this.base[0] || current[1] !== this.base[1]) {
      if (current[1] !== this.base[1]) throw new Error("action sequence does not reach base row");
      nodes.push(this.base);
    }
    const clean = [];
    for (let i = 0; i < nodes.length; i++) {
      const c = nodes[i];
      const p = clean[clean.length - 1];
      if (!p || p[0] !== c[0] || p[1] !== c[1]) clean.push(c);
    }
    return clean;
  };

  PathSpace.prototype.randomPath = function (maxAttempts) {
    maxAttempts = maxAttempts || 120;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const actions = [];
      let x = this.spawn[0], y = this.spawn[1];
      let pairsLeft = this.maxPairs;
      let ok = true;
      for (let step = 0; step < this.maxPairs + 2; step++) {
        if (x === this.base[0] && y === this.base[1]) break;
        const moves = this.candidateMoves(x, y, pairsLeft);
        const canFinish = this.finishPossible(x, y);
        if (canFinish && (moves.length === 0 || this.rng() < 0.38)) {
          actions.push(null);
          x = this.base[0]; y = this.base[1];
          break;
        }
        if (!moves.length) { ok = false; break; }
        const move = moves[Math.floor(this.rng() * moves.length)];
        actions.push(move);
        x = move[0]; y = move[1];
        pairsLeft -= 1;
      }
      if (!ok) continue;
      try {
        const path = this.pathFromActions(actions);
        if (validatePath(path, this.config, true).ok) return path;
      } catch (err) { /* retry */ }
    }
    return this.canonicalPath();
  };

  PathSpace.prototype.canonicalPath = function () {
    const path = this._canonical(this.spawn[0], this.spawn[1], this.maxPairs);
    if (!path) throw new Error("no feasible path exists in the configured path space");
    return path;
  };

  PathSpace.prototype._canonical = function (x, y, pairsLeft) {
    if (x === this.base[0] && y === this.base[1]) return [this.base];
    if (this.finishPossible(x, y)) return [[x, y], this.base];
    if (pairsLeft <= 0) return null;
    const moves = this.candidateMoves(x, y, pairsLeft);
    moves.sort(function (a, b) {
      const da = Math.abs(a[1] - 7), db = Math.abs(b[1] - 7);
      if (da !== db) return da - db;
      return b[0] - a[0];
    });
    for (let i = 0; i < moves.length; i++) {
      const x2 = moves[i][0], y2 = moves[i][1];
      const tail = this._canonical(x2, y2, pairsLeft - 1);
      if (!tail) continue;
      const fragment = [[x, y]];
      const elbow = [x2, y];
      if (elbow[0] !== fragment[fragment.length - 1][0] || elbow[1] !== fragment[fragment.length - 1][1]) fragment.push(elbow);
      const corner = [x2, y2];
      if (corner[0] !== fragment[fragment.length - 1][0] || corner[1] !== fragment[fragment.length - 1][1]) fragment.push(corner);
      for (let t = 0; t < tail.length; t++) {
        const c = tail[t];
        const last = fragment[fragment.length - 1];
        if (c[0] !== last[0] || c[1] !== last[1]) fragment.push(c);
      }
      return fragment;
    }
    return null;
  };

  return {
    EPS: EPS,
    INF: INF,
    normalizeWaves: normalizeWaves,
    pathInfo: pathInfo,
    pathCells: pathCells,
    pathLength: pathLength,
    validatePath: validatePath,
    positionAt: positionAt,
    exposure: exposure,
    computeExposure: exposure,
    buildSpawnSchedule: buildSpawnSchedule,
    simulate: simulate,
    evaluate: evaluate,
    PathSpace: PathSpace,
    segmentCells: segmentCells
  };
});
