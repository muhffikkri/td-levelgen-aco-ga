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

    // Confirmed coverage quota: at least two unique in-range cells per tower.
    const need = coverageQuota(config);
    if (need > 0 && errors.length === 0) {
      const counts = coverageCounts(all, config);
      const records = towerRecords(config);
      for (let i = 0; i < counts.length; i++) {
        if (counts[i] < need) {
          errors.push("tower " + records[i].id + " (" + records[i].type + ") covered by " +
            counts[i] + " path cell(s), needs at least " + need);
        }
      }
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

  function towerRecords(config) {
    const records = [];
    (config.towers.layout || []).forEach(function (tower, index) {
      const stats = config.towers.types[tower.type];
      records.push({
        index: index,
        id: tower.id || "t" + (index + 1),
        type: tower.type,
        cell: [Number(tower.cell[0]), Number(tower.cell[1])],
        range: Number(stats.range),
        dps: towerDps(stats)
      });
    });
    return records;
  }

  function coverageMasks(config) {
    const width = Number(config.environment.grid.width);
    const height = Number(config.environment.grid.height);
    const masks = [];
    towerRecords(config).forEach(function (tower) {
      const mask = new Set();
      const tx = tower.cell[0], ty = tower.cell[1], rng = tower.range;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const dx = x - tx, dy = y - ty;
          if (Math.sqrt(dx * dx + dy * dy) <= rng + EPS) mask.add(x + "," + y);
        }
      }
      masks.push(mask);
    });
    return masks;
  }

  function coverageQuota(config) {
    return Number((config.path && config.path.coverage_min_cells_per_tower) || 0);
  }

  function coverageCounts(cells, config) {
    const unique = new Set();
    cells.forEach(function (c) { unique.add(c[0] + "," + c[1]); });
    return coverageMasks(config).map(function (mask) {
      let count = 0;
      unique.forEach(function (key) { if (mask.has(key)) count += 1; });
      return count;
    });
  }

  function exposure(path, config) {
    // Mean DPS-weighted geometric coverage of unique post-spawn cell centres,
    // divided by the Manhattan path length.  Mirrors path.py::exposure.
    const info = pathInfo(path);
    if (info.total_length <= 0) return 0;
    const cells = pathCells(path).slice(1);
    const seen = new Set();
    const unique = [];
    for (let i = 0; i < cells.length; i++) {
      const key = cells[i][0] + "," + cells[i][1];
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(cells[i]);
    }
    const towers = towerRecords(config);
    let total = 0;
    for (let i = 0; i < unique.length; i++) {
      const sx = unique[i][0], sy = unique[i][1];
      for (let t = 0; t < towers.length; t++) {
        const dx = sx - towers[t].cell[0], dy = sy - towers[t].cell[1];
        if (Math.sqrt(dx * dx + dy * dy) <= towers[t].range + EPS) total += towers[t].dps;
      }
    }
    return total / info.total_length;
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
        unresolved: 0,
        timed_out: false,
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
    const unresolved = endReason === "timeout" ? aliveAtEnd : 0;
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
      unresolved: unresolved,
      timed_out: endReason === "timeout",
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
  /* General orthogonal feasible path space (mirror of path.py).         */
  /* ------------------------------------------------------------------ */

  function keyOf(c) { return c[0] + "," + c[1]; }

  function compressWaypoints(points) {
    const pts = points.map(function (c) { return [Number(c[0]), Number(c[1])]; });
    if (pts.length <= 2) return pts;
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
      const d1x = b[0] - a[0], d1y = b[1] - a[1];
      const d2x = c[0] - b[0], d2y = c[1] - b[1];
      const cross = d1x * d2y - d1y * d2x;
      const dot = d1x * d2x + d1y * d2y;
      if (cross === 0 && dot > 0) continue;
      out.push(b);
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  function PathSpace(config, rng) {
    this.config = config;
    this.rng = rng || Math.random;
    this.width = Number(config.environment.grid.width);
    this.height = Number(config.environment.grid.height);
    this.spawn = [Number(config.environment.spawn[0]), Number(config.environment.spawn[1])];
    this.base = [Number(config.environment.base[0]), Number(config.environment.base[1])];
    this.towers = new Set();
    const self = this;
    (config.towers.layout || []).forEach(function (t) { self.towers.add(keyOf(t.cell)); });
    this.kMin = Number(config.path.k_min);
    this.kMax = Number(config.path.k_max);
    this.need = coverageQuota(config);
    this.masks = coverageMasks(config);
    this._canonicalCache = null;
    this._searchNodes = 0;
    this._searchLimit = 400000;
  }

  PathSpace.prototype.counts = function (cells) {
    const unique = new Set();
    cells.forEach(function (c) { unique.add(keyOf(c)); });
    return this.masks.map(function (mask) {
      let count = 0;
      unique.forEach(function (key) { if (mask.has(key)) count += 1; });
      return count;
    });
  };

  PathSpace.prototype.countsAfter = function (counts, cells) {
    const out = counts.slice();
    const seen = new Set();
    const self = this;
    cells.forEach(function (c) {
      const key = keyOf(c);
      if (seen.has(key)) return;
      seen.add(key);
      for (let i = 0; i < self.masks.length; i++) if (self.masks[i].has(key)) out[i] += 1;
    });
    return out;
  };

  PathSpace.prototype.quotaOk = function (counts) {
    for (let i = 0; i < counts.length; i++) if (counts[i] < this.need) return false;
    return true;
  };

  PathSpace.prototype.pruneState = function (counts, visited) {
    const blocked = new Set(this.towers);
    visited.forEach(function (key) { blocked.add(key); });
    for (let i = 0; i < counts.length; i++) {
      if (counts[i] >= this.need) continue;
      let potential = 0;
      this.masks[i].forEach(function (key) { if (!blocked.has(key)) potential += 1; });
      if (counts[i] + potential < this.need) return true;
    }
    return false;
  };

  PathSpace.prototype._segment = function (a, b) {
    if (a[0] === b[0] && a[1] === b[1]) return null;
    if (a[0] !== b[0] && a[1] !== b[1]) return null;
    return segmentCells(a, b).slice(1);
  };

  PathSpace.prototype.segment = function (current, target, visited) {
    const cells = this._segment(current, target);
    if (cells === null) return null;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const key = keyOf(c);
      if (c[0] < 0 || c[0] >= this.width || c[1] < 0 || c[1] >= this.height) return null;
      if (this.towers.has(key)) return null;
      if (visited.has(key)) return null;
      if (c[0] === this.base[0] && c[1] === this.base[1] &&
          !(target[0] === this.base[0] && target[1] === this.base[1])) return null;
    }
    return cells;
  };

  PathSpace.prototype.waypointMoves = function (current, visited) {
    const moves = [];
    for (let x = 0; x < this.width; x++) {
      const target = [x, current[1]];
      if (target[0] === current[0] && target[1] === current[1]) continue;
      if (this.segment(current, target, visited) !== null) moves.push(target);
    }
    for (let y = 0; y < this.height; y++) {
      const target = [current[0], y];
      if (target[0] === current[0] && target[1] === current[1]) continue;
      if (this.segment(current, target, visited) !== null) moves.push(target);
    }
    return moves;
  };

  PathSpace.prototype._bfsTail = function (current, visited) {
    if (current[0] === this.base[0] && current[1] === this.base[1]) return [];
    const blocked = new Set(this.towers);
    visited.forEach(function (k) { blocked.add(k); });
    blocked.delete(keyOf(current));
    blocked.delete(keyOf(this.base));
    const queue = [current];
    const parent = new Map();
    parent.set(keyOf(current), null);
    let found = false;
    while (queue.length) {
      const cell = queue.shift();
      if (cell[0] === this.base[0] && cell[1] === this.base[1]) { found = true; break; }
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (let d = 0; d < dirs.length; d++) {
        const nxt = [cell[0] + dirs[d][0], cell[1] + dirs[d][1]];
        const nk = keyOf(nxt);
        if (parent.has(nk)) continue;
        if (nxt[0] < 0 || nxt[0] >= this.width || nxt[1] < 0 || nxt[1] >= this.height) continue;
        if (blocked.has(nk)) continue;
        parent.set(nk, cell);
        queue.push(nxt);
      }
    }
    if (!found) return null;
    const cells = [];
    let cursor = this.base.slice();
    while (cursor !== null) {
      cells.push(cursor);
      cursor = parent.get(keyOf(cursor));
    }
    cells.reverse();
    if (cells[0][0] !== current[0] || cells[0][1] !== current[1]) return null;
    const waypoints = [cells[0]];
    for (let i = 1; i < cells.length - 1; i++) {
      const prev = cells[i - 1], here = cells[i], nxt = cells[i + 1];
      const d1 = [here[0] - prev[0], here[1] - prev[1]];
      const d2 = [nxt[0] - here[0], nxt[1] - here[1]];
      if (d1[0] !== d2[0] || d1[1] !== d2[1]) waypoints.push(here);
    }
    waypoints.push(cells[cells.length - 1]);
    return waypoints.slice(1);
  };

  PathSpace.prototype.finishFrom = function (nodes, visited, counts) {
    if (!this.quotaOk(this.countsAfter(counts, [this.base]))) return null;
    const tail = this._bfsTail(nodes[nodes.length - 1], visited);
    if (tail === null) return null;
    const path = compressWaypoints(nodes.concat(tail));
    return validatePath(path, this.config, false).ok ? path : null;
  };

  PathSpace.prototype.coverageGain = function (counts, cells) {
    const next = this.countsAfter(counts, cells);
    let gain = 0;
    for (let i = 0; i < counts.length; i++) {
      if (counts[i] < this.need) gain += Math.max(0, Math.min(this.need, next[i]) - counts[i]);
    }
    return gain;
  };

  PathSpace.prototype.randomPath = function (maxAttempts) {
    maxAttempts = maxAttempts || 120;
    const rng = this.rng;
    const self = this;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      let nodes = [this.spawn.slice()];
      let visited = new Set([keyOf(this.spawn)]);
      let counts = this.counts(nodes);
      while (true) {
        const internal = nodes.length - 1;
        if (internal >= this.kMin && this.quotaOk(this.countsAfter(counts, [this.base]))) {
          if (rng() < 0.45 || internal >= this.kMax) {
            const finished = this.finishFrom(nodes, visited, counts);
            if (finished !== null) return finished;
          }
        }
        if (internal >= this.kMax) break;
        const moves = this.waypointMoves(nodes[nodes.length - 1], visited);
        if (!moves.length) {
          const finished = this.finishFrom(nodes, visited, counts);
          if (finished !== null) return finished;
          break;
        }
        const scored = [];
        for (let i = 0; i < moves.length; i++) {
          const segment = this.segment(nodes[nodes.length - 1], moves[i], visited);
          if (segment === null) continue;
          const newCounts = this.countsAfter(counts, segment);
          let gain = 0;
          for (let k = 0; k < counts.length; k++) {
            if (counts[k] < this.need) gain += Math.max(0, Math.min(this.need, newCounts[k]) - counts[k]);
          }
          const dist = Math.abs(moves[i][0] - this.base[0]) + Math.abs(moves[i][1] - this.base[1]);
          scored.push({ gain: gain, dist: dist, r: rng(), move: moves[i], segment: segment, counts: newCounts });
        }
        if (!scored.length) break;
        let choice;
        if (!this.quotaOk(counts)) {
          let bestGain = -Infinity;
          for (let i = 0; i < scored.length; i++) bestGain = Math.max(bestGain, scored[i].gain);
          let pool = scored.filter(function (s) { return s.gain === bestGain; });
          if (bestGain === 0) pool = scored;
          choice = pool[Math.floor(rng() * pool.length)];
        } else {
          scored.sort(function (a, b) { return (a.dist - b.dist) || (a.r - b.r); });
          const window = scored.slice(0, Math.min(6, scored.length));
          choice = window[Math.floor(rng() * window.length)];
        }
        nodes = nodes.concat([choice.move]);
        choice.segment.forEach(function (c) { visited.add(keyOf(c)); });
        counts = choice.counts;
      }
      const finished = this.finishFrom(nodes, visited, counts);
      if (finished !== null) return finished;
    }
    return this.canonicalPath();
  };

  PathSpace.prototype.canonicalPath = function () {
    if (this._canonicalCache !== null) return this._canonicalCache;
    this._searchNodes = 0;
    const result = this._search(
      [this.spawn.slice()],
      new Set([keyOf(this.spawn)]),
      this.counts([this.spawn])
    );
    if (result === null) throw new Error("no feasible path satisfies the coverage quota");
    this._canonicalCache = result;
    return result;
  };

  PathSpace.prototype._search = function (nodes, visited, counts) {
    this._searchNodes += 1;
    if (this._searchNodes > this._searchLimit) return null;
    const internal = nodes.length - 1;
    if (internal >= this.kMin) {
      const finished = this.finishFrom(nodes, visited, counts);
      if (finished !== null) return finished;
    }
    if (internal >= this.kMax) return null;
    const moves = this.waypointMoves(nodes[nodes.length - 1], visited);
    if (!moves.length) return null;
    const scored = [];
    for (let i = 0; i < moves.length; i++) {
      const segment = this.segment(nodes[nodes.length - 1], moves[i], visited);
      if (segment === null) continue;
      const newCounts = this.countsAfter(counts, segment);
      const newVisited = new Set(visited);
      segment.forEach(function (c) { newVisited.add(keyOf(c)); });
      if (this.pruneState(newCounts, newVisited)) continue;
      let gain = 0;
      for (let k = 0; k < counts.length; k++) {
        if (counts[k] < this.need) gain += Math.max(0, Math.min(this.need, newCounts[k]) - counts[k]);
      }
      const dist = Math.abs(moves[i][0] - this.base[0]) + Math.abs(moves[i][1] - this.base[1]);
      scored.push({
        gain: gain, dist: dist, y: moves[i][1], x: moves[i][0],
        move: moves[i], segment: segment, counts: newCounts, visited: newVisited
      });
    }
    scored.sort(function (a, b) {
      if (a.gain !== b.gain) return b.gain - a.gain;
      if (a.dist !== b.dist) return a.dist - b.dist;
      if (a.y !== b.y) return a.y - b.y;
      return a.x - b.x;
    });
    for (let i = 0; i < scored.length; i++) {
      const s = scored[i];
      const result = this._search(nodes.concat([s.move]), s.visited, s.counts);
      if (result !== null) return result;
    }
    return null;
  };

  PathSpace.prototype.allPathsSample = function (n) {
    const seen = new Set();
    const out = [];
    let attempts = 0;
    while (out.length < n && attempts < n * 20) {
      attempts += 1;
      const path = this.randomPath();
      const key = path.map(keyOf).join(";");
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(path);
    }
    return out;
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
    coverageMasks: coverageMasks,
    coverageCounts: coverageCounts,
    coverageQuota: coverageQuota,
    towerRecords: towerRecords,
    buildSpawnSchedule: buildSpawnSchedule,
    simulate: simulate,
    evaluate: evaluate,
    PathSpace: PathSpace,
    segmentCells: segmentCells
  };
});
