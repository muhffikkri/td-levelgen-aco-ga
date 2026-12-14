/*
 * Browser-side evolutionary engine for the prototype.
 *
 * This mirrors the *operators* of the Python research engine
 * (engine/td_levelgen/{aco,ga,nsga2,spea2,archive,evaluator}.py) so the UI can
 * show population -> crossover -> mutation -> repair -> evaluation -> selection.
 *
 * IMPORTANT: the pseudo-random stream is a seeded mulberry32, not Python's
 * Mersenne Twister.  Browser runs are therefore deterministic for a given seed
 * but are NOT bit-identical to the Python experiment runs.  The formal A-D
 * numbers in results-report.md come from Python; this engine is for interactive
 * exploration and browser-side pilot sweeps.
 */
(function (global) {
  "use strict";

  const EPS = 1e-12;
  const INF = Infinity;

  /* ------------------------------------------------------------------ */
  /* Seeded RNG                                                          */
  /* ------------------------------------------------------------------ */

  function mulberry32(a) {
    a = (a >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeRng(seed) {
    // Mix the seed so nearby seed values do not share a visible prefix.
    let s = (Number(seed) >>> 0) * 2654435761 + 1013904223;
    return mulberry32(s >>> 0);
  }

  function randInt(rng, lo, hi) {
    return lo + Math.floor(rng() * (hi - lo + 1));
  }

  function randChoice(rng, arr) {
    return arr[Math.floor(rng() * arr.length)];
  }

  function shuffled(rng, arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ------------------------------------------------------------------ */
  /* Genome helpers (5 waves x 3 batch slots)                            */
  /* ------------------------------------------------------------------ */

  const TYPES = ["B", "F", "T"];

  function cloneWaves(waves) {
    return waves.map(function (wave) {
      return wave.map(function (b) { return { type: b.type, count: b.count }; });
    });
  }

  function wavesTotal(waves) {
    let total = 0;
    for (let wi = 0; wi < waves.length; wi++) {
      for (let bi = 0; bi < waves[wi].length; bi++) total += waves[wi][bi].count;
    }
    return total;
  }

  function wavesToJson(waves) {
    return waves.map(function (wave) {
      return wave.map(function (b) {
        return { type: b.count > 0 ? b.type : "B", count: b.count };
      });
    });
  }

  function wavesSignature(waves) {
    const parts = [];
    for (let wi = 0; wi < waves.length; wi++) {
      for (let bi = 0; bi < waves[wi].length; bi++) {
        parts.push(waves[wi][bi].type + ":" + waves[wi][bi].count);
      }
    }
    return parts.join("|");
  }

  function repairWaves(waves, config, rng, report) {
    // Deterministic pilot repair, mirroring engine/td_levelgen/ga.py.
    const maxCount = Number(config.waves.max_count_per_batch);
    const minWave = Number(config.waves.min_total_per_wave != null ? config.waves.min_total_per_wave : 1);
    const maxWave = Number(config.waves.max_total_per_wave != null ? config.waves.max_total_per_wave : 20);
    const maxTotal = Number(config.waves.max_total_enemies);
    const minTotal = Number(config.waves.min_total_enemies || 0);
    const waveCount = Number(config.waves.count || 5);
    const slotsPerWave = Number(config.waves.batches_per_wave || 3);
    const slots = [];
    for (let wi = 0; wi < waveCount; wi++) {
      const wave = waves[wi] || [];
      for (let bi = 0; bi < slotsPerWave; bi++) {
        const b = wave[bi] || { type: "B", count: 0 };
        const type = TYPES.indexOf(b.type) >= 0 ? b.type : "B";
        slots.push([type, Math.max(0, Math.min(maxCount, Math.floor(b.count)))]);
      }
    }
    const before = slots.reduce(function (s, slot) { return s + slot[1]; }, 0);

    function waveTotal(wi) {
      let sum = 0;
      for (let o = 0; o < slotsPerWave; o++) sum += slots[wi * slotsPerWave + o][1];
      return sum;
    }

    // 1) Per-slot clamp already applied on construction.
    // 2) / 3) Per-wave bounds.
    for (let wi = 0; wi < waveCount; wi++) {
      const start = wi * slotsPerWave;
      let total = waveTotal(wi);
      if (total < minWave) {
        slots[start][1] = Math.max(slots[start][1], minWave);
        total = waveTotal(wi);
      }
      if (total > maxWave) {
        for (let offset = slotsPerWave - 1; offset >= 0 && total > maxWave; offset--) {
          const index = start + offset;
          while (total > maxWave && slots[index][1] > 0) {
            slots[index][1] -= 1;
            total -= 1;
          }
        }
      }
    }

    let total = slots.reduce(function (s, slot) { return s + slot[1]; }, 0);

    // 4) Level minimum: round-robin forward over wave/slot order.
    if (total < minTotal) {
      let guard = 0;
      while (total < minTotal && guard < 100000) {
        guard += 1;
        let progressed = false;
        for (let wi = 0; wi < waveCount && total < minTotal; wi++) {
          const start = wi * slotsPerWave;
          let wave = waveTotal(wi);
          for (let offset = 0; offset < slotsPerWave; offset++) {
            if (total >= minTotal) break;
            const index = start + offset;
            if (slots[index][1] >= maxCount) continue;
            if (wave >= maxWave) continue;
            slots[index][1] += 1;
            wave += 1;
            total += 1;
            progressed = true;
          }
        }
        if (!progressed) break;
      }
    }

    // 5) Level maximum: round-robin reverse over wave/slot order.
    if (total > maxTotal) {
      let guard = 0;
      while (total > maxTotal && guard < 100000) {
        guard += 1;
        let progressed = false;
        for (let wi = waveCount - 1; wi >= 0 && total > maxTotal; wi--) {
          const start = wi * slotsPerWave;
          let wave = waveTotal(wi);
          for (let offset = slotsPerWave - 1; offset >= 0; offset--) {
            if (total <= maxTotal) break;
            const index = start + offset;
            if (slots[index][1] <= 0) continue;
            if (wave <= minWave) continue;
            slots[index][1] -= 1;
            wave -= 1;
            total -= 1;
            progressed = true;
          }
        }
        if (!progressed) break;
      }
    }

    for (let i = 0; i < slots.length; i++) {
      slots[i][1] = Math.max(0, Math.min(maxCount, slots[i][1]));
    }

    const out = [];
    let k = 0;
    for (let wi = 0; wi < waveCount; wi++) {
      const row = [];
      for (let bi = 0; bi < slotsPerWave; bi++) {
        const slot = slots[k++];
        row.push({ type: slot[1] > 0 ? slot[0] : "B", count: slot[1] });
      }
      out.push(row);
    }
    const after = slots.reduce(function (s, slot) { return s + slot[1]; }, 0);
    if (report) {
      report.changed = after !== before;
      report.before = before;
      report.after = after;
    }
    return out;
  }

  function randomWaves(rng, config, emptyProbability) {
    const emptyProb = emptyProbability == null ? 0.28 : emptyProbability;
    const maxCount = Number(config.waves.max_count_per_batch);
    const waveCount = Number(config.waves.count || 5);
    const slotsPerWave = Number(config.waves.batches_per_wave || 3);
    const waves = [];
    for (let wi = 0; wi < waveCount; wi++) {
      const row = [];
      for (let bi = 0; bi < slotsPerWave; bi++) {
        if (rng() < emptyProb) {
          row.push({ type: "B", count: 0 });
          continue;
        }
        row.push({ type: randChoice(rng, TYPES), count: randInt(rng, 1, maxCount) });
      }
      waves.push(row);
    }
    return repairWaves(waves, config, rng);
  }

  function crossoverWaves(a, b, rng) {
    const child = [];
    for (let wi = 0; wi < Math.min(a.length, b.length); wi++) {
      const row = [];
      const len = Math.min(a[wi].length, b[wi].length);
      for (let bi = 0; bi < len; bi++) {
        row.push(rng() < 0.5 ? cloneBatch(a[wi][bi]) : cloneBatch(b[wi][bi]));
      }
      child.push(row);
    }
    return child;
  }

  function cloneBatch(b) { return { type: b.type, count: b.count }; }

  const COUNT_DELTAS = [-3, -2, -1, 1, 2, 3];

  function mutateWaves(waves, config, rng, pType, pCount) {
    const maxCount = Number(config.waves.max_count_per_batch);
    const out = [];
    for (let wi = 0; wi < waves.length; wi++) {
      const row = [];
      for (let bi = 0; bi < waves[wi].length; bi++) {
        const b = waves[wi][bi];
        let type = b.type;
        let count = b.count;
        if (rng() < pType) {
          const choices = TYPES.filter(function (t) { return t !== type; });
          type = randChoice(rng, choices);
        }
        if (rng() < pCount) {
          const delta = randChoice(rng, COUNT_DELTAS);
          count = Math.max(0, Math.min(maxCount, count + delta));
        }
        row.push({ type: count > 0 ? type : "B", count: count });
      }
      out.push(row);
    }
    return repairWaves(out, config, rng);
  }

  /* ------------------------------------------------------------------ */
  /* NSGA-II primitives                                                  */
  /* ------------------------------------------------------------------ */

  function dominates(a, b) {
    const noWorse = a.f1 <= b.f1 + EPS && a.f2 <= b.f2 + EPS;
    const strict = a.f1 < b.f1 - EPS || a.f2 < b.f2 - EPS;
    return noWorse && strict;
  }

  function fastNondominatedSort(pop) {
    const n = pop.length;
    if (!n) return [];
    const dominated = [];
    const count = new Array(n).fill(0);
    for (let i = 0; i < n; i++) dominated.push([]);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (dominates(pop[i], pop[j])) {
          dominated[i].push(j); count[j] += 1;
        } else if (dominates(pop[j], pop[i])) {
          dominated[j].push(i); count[i] += 1;
        }
      }
    }
    const fronts = [[]];
    for (let i = 0; i < n; i++) if (count[i] === 0) fronts[0].push(i);
    let current = 0;
    while (current < fronts.length && fronts[current].length) {
      const next = [];
      for (let k = 0; k < fronts[current].length; k++) {
        const i = fronts[current][k];
        for (let d = 0; d < dominated[i].length; d++) {
          const j = dominated[i][d];
          count[j] -= 1;
          if (count[j] === 0) next.push(j);
        }
      }
      current += 1;
      if (next.length) fronts.push(next);
    }
    return fronts.filter(function (f) { return f.length; }).map(function (front) {
      return front.map(function (i) { return pop[i]; });
    });
  }

  function crowdingDistance(front) {
    const n = front.length;
    if (!n) return [];
    const dist = new Array(n).fill(0);
    if (n <= 2) return new Array(n).fill(INF);
    for (let objIndex = 0; objIndex < 2; objIndex++) {
      const values = front.map(function (ind) { return objIndex === 0 ? ind.f1 : ind.f2; });
      const order = values.map(function (_, i) { return i; })
        .sort(function (i, j) { return values[i] - values[j]; });
      const lo = values[order[0]];
      const hi = values[order[order.length - 1]];
      const span = hi - lo;
      dist[order[0]] = INF;
      dist[order[order.length - 1]] = INF;
      if (span <= EPS) continue;
      for (let k = 1; k < n - 1; k++) {
        dist[order[k]] += (values[order[k + 1]] - values[order[k - 1]]) / span;
      }
    }
    return dist;
  }

  function assignRankCrowding(pop) {
    const rank = new Map();
    const crowd = new Map();
    const fronts = fastNondominatedSort(pop);
    for (let r = 0; r < fronts.length; r++) {
      const dist = crowdingDistance(fronts[r]);
      for (let i = 0; i < fronts[r].length; i++) {
        rank.set(fronts[r][i], r);
        crowd.set(fronts[r][i], dist[i]);
      }
    }
    return { rank: rank, crowd: crowd };
  }

  function crowdedCompare(a, b, rank, crowd) {
    const ra = rank.has(a) ? rank.get(a) : 1e9;
    const rb = rank.has(b) ? rank.get(b) : 1e9;
    if (ra !== rb) return ra < rb ? -1 : 1;
    const ca = crowd.has(a) ? crowd.get(a) : 0;
    const cb = crowd.has(b) ? crowd.get(b) : 0;
    if (ca !== cb) return ca > cb ? -1 : 1;
    return 0;
  }

  function tournament(pop, rank, crowd, rng) {
    const a = pop[randInt(rng, 0, pop.length - 1)];
    const b = pop[randInt(rng, 0, pop.length - 1)];
    return crowdedCompare(a, b, rank, crowd) <= 0 ? a : b;
  }

  function environmentalSelection(pop, size) {
    const fronts = fastNondominatedSort(pop);
    const selected = [];
    for (let f = 0; f < fronts.length; f++) {
      if (selected.length + fronts[f].length <= size) {
        for (let i = 0; i < fronts[f].length; i++) selected.push(fronts[f][i]);
        continue;
      }
      const dist = crowdingDistance(fronts[f]);
      const order = dist.map(function (_, i) { return i; })
        .sort(function (i, j) { return dist[j] - dist[i]; });
      const remaining = size - selected.length;
      for (let k = 0; k < remaining; k++) selected.push(fronts[f][order[k]]);
      break;
    }
    return selected;
  }

  /* ------------------------------------------------------------------ */
  /* SPEA2 primitives                                                    */
  /* ------------------------------------------------------------------ */

  function distance(a, b) {
    const dx = a.f1 - b.f1, dy = a.f2 - b.f2;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function spea2Fitness(pop) {
    const n = pop.length;
    const fitness = new Map();
    if (!n) return fitness;
    const strength = new Array(n).fill(0);
    const raw = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i !== j && dominates(pop[i], pop[j])) strength[i] += 1;
      }
    }
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let i = 0; i < n; i++) if (i !== j && dominates(pop[i], pop[j])) s += strength[i];
      raw[j] = s;
    }
    const k = Math.max(1, Math.floor(Math.sqrt(n)));
    for (let i = 0; i < n; i++) {
      const dists = [];
      for (let j = 0; j < n; j++) if (j !== i) dists.push(distance(pop[i], pop[j]));
      dists.sort(function (a, b) { return a - b; });
      const sigma = dists.length ? dists[Math.min(k - 1, dists.length - 1)] : 0;
      fitness.set(pop[i], raw[i] + 1.0 / (sigma + 2.0));
    }
    return fitness;
  }

  function spea2Truncate(archive, size) {
    let a = archive.slice();
    while (a.length > size) {
      const n = a.length;
      if (n <= 2) { a.pop(); continue; }
      let bestIdx = 0;
      let bestDist = INF;
      for (let i = 0; i < n; i++) {
        let nearest = INF;
        for (let j = 0; j < n; j++) if (i !== j) nearest = Math.min(nearest, distance(a[i], a[j]));
        if (nearest < bestDist - EPS) { bestDist = nearest; bestIdx = i; }
      }
      a.splice(bestIdx, 1);
    }
    return a;
  }

  function spea2EnvironmentalSelection(pop, size) {
    if (!pop.length) return [];
    const fitness = spea2Fitness(pop);
    const rawZero = pop.filter(function (ind) {
      return !pop.some(function (other) { return other !== ind && dominates(other, ind); });
    });
    let archive = rawZero.slice();
    if (archive.length > size) return spea2Truncate(archive, size);
    if (archive.length < size) {
      const remaining = pop.filter(function (ind) { return archive.indexOf(ind) < 0; });
      remaining.sort(function (a, b) {
        return (fitness.has(a) ? fitness.get(a) : INF) - (fitness.has(b) ? fitness.get(b) : INF);
      });
      archive = archive.concat(remaining.slice(0, size - archive.length));
    }
    return archive.slice(0, size);
  }

  function spea2Tournament(pop, fitness, rng) {
    const a = pop[randInt(rng, 0, pop.length - 1)];
    const b = pop[randInt(rng, 0, pop.length - 1)];
    const fa = fitness.has(a) ? fitness.get(a) : INF;
    const fb = fitness.has(b) ? fitness.get(b) : INF;
    if (fa < fb - EPS) return a;
    if (fb < fa - EPS) return b;
    return rng() < 0.5 ? a : b;
  }

  /* ------------------------------------------------------------------ */
  /* Pareto archive                                                      */
  /* ------------------------------------------------------------------ */

  function individualSignature(ind) {
    return ind.path.map(function (c) { return c[0] + "," + c[1]; }).join(";") +
      "#" + wavesSignature(ind.waves);
  }

  function Archive(maxSize) {
    this.maxSize = Math.max(1, Math.floor(maxSize));
    this.items = [];
    this._sigs = new Set();
  }

  Archive.prototype.update = function (individuals) {
    let added = 0;
    for (let k = 0; k < individuals.length; k++) {
      const ind = individuals[k];
      if (!ind.feasible) continue;
      const sig = individualSignature(ind);
      if (this._sigs.has(sig)) continue;
      let dominated = false;
      for (let i = 0; i < this.items.length; i++) {
        if (dominates(this.items[i], ind)) { dominated = true; break; }
      }
      if (dominated) continue;
      this.items = this.items.filter(function (existing) { return !dominates(ind, existing); });
      this._sigs = new Set(this.items.map(individualSignature));
      this.items.push(ind);
      this._sigs.add(sig);
      added += 1;
    }
    if (this.items.length > this.maxSize) this._truncate();
    return added;
  };

  Archive.prototype._truncate = function () {
    const dist = crowdingDistance(this.items);
    const order = dist.map(function (_, i) { return i; })
      .sort(function (i, j) { return dist[j] - dist[i]; });
    this.items = order.slice(0, this.maxSize).map(function (i) { return this.items[i]; }, this);
    this._sigs = new Set(this.items.map(individualSignature));
  };

  Archive.prototype.toJson = function () {
    return this.items.map(function (ind) { return indToJson(ind); });
  };

  function indToJson(ind) {
    return {
      path: ind.path.map(function (c) { return [c[0], c[1]]; }),
      waves: wavesToJson(ind.waves),
      objectives: [finiteOrNull(ind.f1), finiteOrNull(ind.f2)],
      exposure: finiteOrNull(ind.exposure),
      diagnostics: ind.diagnostics,
      feasible: ind.feasible,
      generation: ind.generation,
      evalIndex: ind.evalIndex
    };
  }

  function finiteOrNull(v) { return Number.isFinite(v) ? v : null; }

  /* ------------------------------------------------------------------ */
  /* ACO path builder (mirror of aco.py)                                 */
  /* ------------------------------------------------------------------ */

  function ckey(c) { return c[0] + "," + c[1]; }

  function ACO(space, config, rng, alpha, beta, rho, q) {
    this.space = space;
    this.config = config;
    this.rng = rng;
    this.alpha = Number(alpha);
    this.beta = Number(beta);
    this.rho = Number(rho);
    this.q = Number(q);
    const r = config.research || {};
    this.tauInit = Number(r.aco_tau_init != null ? r.aco_tau_init : 1.0);
    this.tauMin = Number(r.aco_tau_min != null ? r.aco_tau_min : 1e-6);
    this.tauMax = Number(r.aco_tau_max != null ? r.aco_tau_max : 10.0);
    this.maxSteps = Number(r.aco_max_steps != null ? r.aco_max_steps : 100);
    this.tau = new Map();
  }

  ACO.prototype._edgeKey = function (a, b) {
    return a[0] + "," + a[1] + ">" + b[0] + "," + b[1];
  };

  ACO.prototype._tau = function (a, b) {
    const key = this._edgeKey(a, b);
    return this.tau.has(key) ? this.tau.get(key) : this.tauInit;
  };

  ACO.prototype._depositEdge = function (a, b, amount) {
    const key = this._edgeKey(a, b);
    const value = (this.tau.has(key) ? this.tau.get(key) : this.tauInit) + amount;
    this.tau.set(key, Math.max(this.tauMin, Math.min(this.tauMax, value)));
  };

  ACO.prototype._eta = function (target) {
    const d = Math.abs(target[0] - this.space.base[0]) + Math.abs(target[1] - this.space.base[1]);
    return 1.0 / (1.0 + d);
  };

  ACO.prototype._choose = function (current, moves) {
    const weights = [];
    let total = 0;
    for (let i = 0; i < moves.length; i++) {
      const tauValue = Math.max(this.tauMin, Math.min(this.tauMax, this._tau(current, moves[i])));
      const weight = Math.max(Math.pow(Math.max(tauValue, EPS), this.alpha) *
        Math.pow(Math.max(this._eta(moves[i]), EPS), this.beta), EPS);
      weights.push(weight);
      total += weight;
    }
    if (total <= 0) return randInt(this.rng, 0, moves.length - 1);
    const r = this.rng() * total;
    let acc = 0;
    for (let i = 0; i < moves.length; i++) {
      acc += weights[i];
      if (r <= acc) return i;
    }
    return moves.length - 1;
  };

  ACO.prototype.constructPath = function () {
    const attempts = Math.max(1, this.maxSteps);
    for (let attempt = 0; attempt < attempts; attempt++) {
      const path = this._constructOnce();
      if (path !== null) return path;
    }
    return this.space.canonicalPath();
  };

  ACO.prototype._constructOnce = function () {
    const space = this.space;
    let nodes = [space.spawn.slice()];
    let visited = new Set([ckey(space.spawn)]);
    let counts = space.counts(nodes);
    let steps = 0;
    while (steps < this.maxSteps) {
      steps += 1;
      const current = nodes[nodes.length - 1];
      const complete = space.quotaOk(space.countsAfter(counts, [space.base]));
      if (complete && (this.rng() < 0.4 || steps >= this.maxSteps)) {
        const finished = space.finishFrom(nodes, visited, counts);
        if (finished !== null) return finished;
      }
      const moves = space.waypointMoves(current, visited);
      if (!moves.length) return space.finishFrom(nodes, visited, counts);

      let scored = [];
      for (let i = 0; i < moves.length; i++) {
        const segment = space.segment(current, moves[i], visited);
        if (segment === null) continue;
        const newCounts = space.countsAfter(counts, segment);
        const newVisited = new Set(visited);
        for (let k = 0; k < segment.length; k++) newVisited.add(ckey(segment[k]));
        if (space.pruneState(newCounts, newVisited)) continue;
        scored.push({ move: moves[i], segment: segment, counts: newCounts });
      }
      if (!scored.length) return space.finishFrom(nodes, visited, counts);

      if (!space.quotaOk(counts)) {
        const gains = scored.map(function (s) { return space.coverageGain(counts, s.segment); });
        let bestGain = 0;
        for (let i = 0; i < gains.length; i++) bestGain = Math.max(bestGain, gains[i]);
        if (bestGain > 0) {
          scored = scored.filter(function (_, i) { return gains[i] === bestGain; });
        }
      }
      const choiceIndex = this._choose(current, scored.map(function (s) { return s.move; }));
      const choice = scored[choiceIndex];
      nodes = nodes.concat([choice.move]);
      for (let k = 0; k < choice.segment.length; k++) visited.add(ckey(choice.segment[k]));
      counts = choice.counts;
    }
    return space.finishFrom(nodes, visited, counts);
  };

  ACO.prototype.constructMany = function (n) {
    const seen = new Set();
    const out = [];
    let attempts = 0;
    while (out.length < n && attempts < n * 8) {
      attempts += 1;
      const path = this.constructPath();
      const key = path.map(ckey).join(";");
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(path);
    }
    while (out.length < n) {
      const path = this.space.randomPath();
      const key = path.map(ckey).join(";");
      if (!seen.has(key)) seen.add(key);
      out.push(path);
    }
    return out;
  };

  ACO.prototype.evaporate = function () {
    const self = this;
    Array.from(this.tau.keys()).forEach(function (key) {
      const value = (1 - self.rho) * self.tau.get(key);
      self.tau.set(key, Math.max(self.tauMin, Math.min(self.tauMax, value)));
    });
  };

  ACO.prototype.deposit = function (paths, amount) {
    if (amount <= 0) return;
    for (let p = 0; p < paths.length; p++) {
      const path = paths[p];
      for (let i = 0; i + 1 < path.length; i++) this._depositEdge(path[i], path[i + 1], amount);
    }
  };

  ACO.prototype.updatePheromone = function (archiveItems) {
    const feasible = archiveItems.filter(function (ind) { return ind.feasible; });
    this.evaporate();
    if (!feasible.length) return;
    const amount = this.q / feasible.length;
    this.deposit(feasible.map(function (ind) { return ind.path; }), amount);
  };

  /* ------------------------------------------------------------------ */
  /* Session                                                             */
  /* ------------------------------------------------------------------ */

  const METHOD_INFO = {
    hybrid: { label: "Hybrid ACO-GA-NSGA-II", useAco: true, useGa: true, selection: "nsga2" },
    nsga2: { label: "NSGA-II (random path)", useAco: false, useGa: true, selection: "nsga2" },
    spea2: { label: "SPEA2 (random path)", useAco: false, useGa: true, selection: "spea2" },
    no_aco: { label: "No ACO (random path)", useAco: false, useGa: true, selection: "nsga2" },
    no_ga: { label: "No GA (random batches)", useAco: true, useGa: false, selection: "nsga2" },
    no_nsga2: { label: "No NSGA-II (weighted sum)", useAco: true, useGa: true, selection: "weighted" },
    random: { label: "Random search + Pareto", useAco: false, useGa: false, selection: "archive" }
  };

  function defaultParams(seed) {
    return {
      method: "hybrid",
      seed: seed == null ? 42 : seed,
      population: 30,
      evaluations: 1530,
      maxGenerations: 50,
      archiveMax: 100,
      acoAlpha: 1.0,
      acoBeta: 2.0,
      acoRho: 0.2,
      acoQ: 1.0,
      crossover: 0.8,
      mutType: 0.1,
      mutCount: 0.1,
      wsW1: 0.5,
      wsW2: 0.5,
      wsF1Scale: 80.0,
      wsF2Scale: 94.2,
      referencePoint: [81.0, 1.0]
    };
  }

  function Session(config, params) {
    this.config = config;
    this.params = Object.assign(defaultParams(), params || {});
    this.info = METHOD_INFO[this.params.method] || METHOD_INFO.hybrid;
    this.rng = makeRng(this.params.seed);
    this.rngInit = makeRng((Number(this.params.seed) >>> 0) * 9973 + 11);
    this.space = new global.TDSim.PathSpace(config, this.rng);
    this.budget = Math.max(1, Math.floor(Number(this.params.evaluations)));
    this.mu = Math.max(2, Math.min(Math.floor(Number(this.params.population)), this.budget));
    this.maxGenerations = Math.max(1, Math.floor(Number(this.params.maxGenerations != null ? this.params.maxGenerations : 50)));
    this.evaluations = 0;
    this.feasibleEvaluations = 0;
    this.generation = 0;
    this.population = [];
    this.archive = new Archive(this.params.archiveMax);
    this.aco = new ACO(this.space, config, this.rng, this.params.acoAlpha,
      this.params.acoBeta, this.params.acoRho, this.params.acoQ);
    this._exposureCache = new Map();
    this.done = false;
    this.history = [];
    this._init();
  }

  Session.prototype._randomPaths = function (n) {
    const paths = [];
    const seen = new Set();
    let attempts = 0;
    while (paths.length < n && attempts < n * 30) {
      attempts += 1;
      const path = this.space.randomPath();
      const key = path.map(function (c) { return c[0] + "," + c[1]; }).join(";");
      if (seen.has(key)) continue;
      seen.add(key);
      paths.push(path);
    }
    while (paths.length < n) paths.push(this.space.randomPath());
    return paths;
  };

  Session.prototype._init = function () {
    const size = Math.min(this.mu, this.budget - this.evaluations);
    const paths = this.info.useAco
      ? this.aco.constructMany(size)
      : this._randomPaths(size);
    const compositions = [];
    for (let i = 0; i < size; i++) compositions.push(randomWaves(this.rngInit, this.config));
    // One-to-one pairing of path/composition, then a seeded evaluation order.
    const order = [];
    for (let i = 0; i < Math.min(paths.length, compositions.length); i++) order.push(i);
    const shuffledOrder = shuffled(this.rngInit, order);
    const pop = [];
    for (let k = 0; k < shuffledOrder.length; k++) {
      const i = shuffledOrder[k];
      pop.push(this.evaluate(paths[i], compositions[i], 0));
    }
    this.population = pop;
    this.archive.update(pop);
    this.history.push(this.stats());
    return this.stats();
  };

  Session.prototype.canEvaluate = function () {
    return this.evaluations < this.budget;
  };

  Session.prototype.remaining = function () {
    return Math.max(0, this.budget - this.evaluations);
  };

  Session.prototype._exposure = function (path) {
    const key = path.map(function (c) { return c[0] + "," + c[1]; }).join(";");
    if (this._exposureCache.has(key)) return this._exposureCache.get(key);
    const value = global.TDSim.exposure(path, this.config);
    this._exposureCache.set(key, value);
    return value;
  };

  Session.prototype.evaluate = function (path, waves, generation) {
    if (!this.canEvaluate()) throw new Error("evaluation budget exhausted");
    const validation = global.TDSim.validatePath(path, this.config, false);
    const evalIndex = this.evaluations;
    this.evaluations += 1;
    if (!validation.ok) {
      return {
        path: path.map(function (c) { return [c[0], c[1]]; }),
        waves: cloneWaves(waves),
        f1: INF, f2: INF, exposure: null,
        diagnostics: { validation_errors: validation.errors },
        feasible: false, generation: generation, evalIndex: evalIndex
      };
    }
    this.feasibleEvaluations += 1;
    const exp = this._exposure(path);
    const result = global.TDSim.evaluate(path, waves, this.config, { exposure_value: exp });
    const sim = result.simulation;
    const diagnostics = {
      base_hp_final: sim.base_hp_final,
      base_hp_target: sim.base_hp_target,
      spawned: sim.spawned,
      killed: sim.killed,
      leaked: sim.leaked,
      alive_at_end: sim.alive_at_end,
      duration: sim.duration,
      end_reason: sim.end_reason,
      path_length: sim.path_length,
      internal_waypoints: sim.internal_waypoints,
      waves_total: sim.waves_total,
      per_type: sim.per_type,
      tower_stats: sim.tower_stats
    };
    return {
      path: path.map(function (c) { return [c[0], c[1]]; }),
      waves: cloneWaves(waves),
      f1: Number(result.objectives.f1),
      f2: Number(result.objectives.f2),
      exposure: exp,
      diagnostics: diagnostics,
      feasible: true, generation: generation, evalIndex: evalIndex
    };
  };

  Session.prototype._scalar = function (ind) {
    const p = this.params;
    return p.wsW1 * (ind.f1 / p.wsF1Scale) + p.wsW2 * (ind.f2 / p.wsF2Scale);
  };

  Session.prototype._pickParent = function (rankCrowd, spea2Fitness) {
    const pop = this.population;
    const sel = this.info.selection;
    if (sel === "spea2") return spea2Tournament(pop, spea2Fitness, this.rng);
    if (sel === "weighted") {
      const a = pop[randInt(this.rng, 0, pop.length - 1)];
      const b = pop[randInt(this.rng, 0, pop.length - 1)];
      return this._scalar(a) <= this._scalar(b) ? a : b;
    }
    return tournament(pop, rankCrowd.rank, rankCrowd.crowd, this.rng);
  };

  Session.prototype.step = function () {
    if (this.done) return null;
    if (!this.canEvaluate()) { this.done = true; return null; }
    if (this.generation >= this.maxGenerations) { this.done = true; return null; }

    this.generation += 1;
    const gen = this.generation;
    const n = Math.min(this.mu, this.remaining());
    const events = [];
    const info = this.info;

    if (info.selection === "archive") {
      // Random search + Pareto filter: evaluate n random individuals, keep pop.
      for (let i = 0; i < n && this.canEvaluate(); i++) {
        const path = this.space.randomPath();
        const waves = randomWaves(this.rng, this.config);
        const ind = this.evaluate(path, waves, gen);
        this.archive.update([ind]);
        events.push({ kind: "evaluate", individual: ind });
      }
      // Random search has no environmental selection; the current population
      // is simply the fresh sample so the UI can inspect it.
      this.population = events.map(function (ev) { return ev.individual; });
      const record = this._generationRecord(gen, this.population, events);
      if (!this.canEvaluate()) this.done = true;
      return record;
    }

    const rankCrowd = assignRankCrowding(this.population);
    const spea2F = info.selection === "spea2" ? spea2Fitness(this.population) : null;
    if (info.useAco) this.aco.updatePheromone(this.archive.items);
    const paths = info.useAco
      ? this.aco.constructMany(n)
      : Array.from({ length: n }, () => this.space.randomPath());

    const offspring = [];
    for (let i = 0; i < n && this.canEvaluate(); i++) {
      const parentA = this._pickParent(rankCrowd, spea2F);
      const parentB = this._pickParent(rankCrowd, spea2F);
      let wavesBefore;
      let crossed = false;
      if (info.useGa) {
        if (this.rng() < Number(this.params.crossover)) {
          wavesBefore = crossoverWaves(parentA.waves, parentB.waves, this.rng);
          crossed = true;
        } else {
          wavesBefore = cloneWaves(parentA.waves);
        }
      } else {
        wavesBefore = randomWaves(this.rng, this.config);
      }
      const mutated = info.useGa
        ? mutateWaves(wavesBefore, this.config, this.rng,
            Number(this.params.mutType), Number(this.params.mutCount))
        : cloneWaves(wavesBefore);
      const repairReport = { changed: false, before: 0, after: 0 };
      const repaired = repairWaves(mutated, this.config, this.rng, repairReport);
      const ind = this.evaluate(paths[i], repaired, gen);
      offspring.push(ind);
      events.push({
        kind: info.useGa ? "child" : "random-child",
        index: i,
        parentA: { index: this.population.indexOf(parentA), f1: parentA.f1, f2: parentA.f2 },
        parentB: { index: this.population.indexOf(parentB), f1: parentB.f1, f2: parentB.f2 },
        crossed: crossed,
        wavesBefore: wavesToJson(wavesBefore),
        wavesAfter: wavesToJson(repaired),
        repaired: repairReport.changed,
        repair: { before: repairReport.before, after: repairReport.after },
        totalBefore: wavesTotal(wavesBefore),
        totalAfter: wavesTotal(repaired),
        individual: ind
      });
    }

    this.archive.update(offspring);
    const combined = this.population.concat(offspring);
    let nextPop;
    if (info.selection === "nsga2") nextPop = environmentalSelection(combined, this.mu);
    else if (info.selection === "spea2") nextPop = spea2EnvironmentalSelection(combined, this.mu);
    else if (info.selection === "weighted") {
      const self = this;
      nextPop = combined.slice().sort(function (a, b) { return self._scalar(a) - self._scalar(b); })
        .slice(0, this.mu);
    } else {
      nextPop = combined.slice(0, this.mu);
    }
    this.population = nextPop;
    if (!this.canEvaluate()) this.done = true;
    return this._generationRecord(gen, offspring, events);
  };

  Session.prototype._generationRecord = function (gen, offspring, events) {
    const feasible = this.population.filter(function (ind) { return ind.feasible; });
    const record = {
      generation: gen,
      evaluations: this.evaluations,
      budget: this.budget,
      populationSize: this.population.length,
      archiveSize: this.archive.items.length,
      offspring: offspring.map(function (ind) { return indToJson(ind); }),
      events: events,
      population: this.population.map(function (ind) { return indToJson(ind); }),
      archive: this.archive.toJson(),
      stats: this.stats()
    };
    this.history.push(record.stats);
    this.lastRecord = record;
    return record;
  };

  Session.prototype.stats = function () {
    const feasible = this.population.filter(function (ind) { return ind.feasible; });
    return {
      generation: this.generation,
      evaluations: this.evaluations,
      budget: this.budget,
      feasibleRate: this.evaluations ? this.feasibleEvaluations / this.evaluations : 0,
      bestF1: feasible.length ? Math.min.apply(null, feasible.map(function (i) { return i.f1; })) : null,
      bestF2: feasible.length ? Math.min.apply(null, feasible.map(function (i) { return i.f2; })) : null,
      bestExposure: feasible.length ? Math.max.apply(null, feasible.map(function (i) { return i.exposure; })) : null,
      archiveSize: this.archive.items.length,
      frontSize: paretoFilter(this.archive.items.map(function (i) { return [i.f1, i.f2]; })).length,
      hypervolume: hypervolume2d(this.archive.items.map(function (i) { return [i.f1, i.f2]; }),
        this.params.referencePoint)
    };
  };

  Session.prototype.best = function () {
    const items = this.archive.items.filter(function (i) { return i.feasible; });
    if (!items.length) return this.population[0] || null;
    // Prefer the solution closest to the HP target, then the higher exposure.
    return items.slice().sort(function (a, b) {
      return (a.f1 - b.f1) || (a.f2 - b.f2);
    })[0];
  };

  Session.prototype.runToEnd = function (maxGenerations) {
    const limit = maxGenerations == null ? 100000 : maxGenerations;
    while (!this.done && this.generation < limit) this.step();
    return this.result();
  };

  Session.prototype.result = function () {
    return {
      method: this.params.method,
      seed: this.params.seed,
      evaluations: this.evaluations,
      feasibilityRate: this.evaluations ? this.feasibleEvaluations / this.evaluations : 0,
      generations: this.generation,
      archive: this.archive.toJson(),
      stats: this.stats()
    };
  };

  /* ------------------------------------------------------------------ */
  /* Metrics (2-D minimisation)                                          */
  /* ------------------------------------------------------------------ */

  function paretoFilter(points) {
    const seen = new Set();
    const pts = [];
    for (let i = 0; i < points.length; i++) {
      const f1 = points[i][0], f2 = points[i][1];
      if (!Number.isFinite(f1) || !Number.isFinite(f2)) continue;
      const key = round10(f1) + "," + round10(f2);
      if (seen.has(key)) continue;
      seen.add(key);
      pts.push([f1, f2]);
    }
    pts.sort(function (a, b) { return (a[0] - b[0]) || (a[1] - b[1]); });
    const front = [];
    let bestF2 = INF;
    for (let i = 0; i < pts.length; i++) {
      if (pts[i][1] < bestF2 - EPS) {
        front.push(pts[i]);
        bestF2 = pts[i][1];
      }
    }
    return front;
  }

  function round10(v) { return Math.round(v * 1e10) / 1e10; }

  function hypervolume2d(points, reference) {
    const ref1 = Number(reference[0]), ref2 = Number(reference[1]);
    const front = paretoFilter(points).filter(function (p) {
      return p[0] < ref1 - EPS && p[1] < ref2 - EPS;
    });
    if (!front.length) return 0;
    front.sort(function (a, b) { return a[0] - b[0]; });
    let hv = (ref1 - front[0][0]) * (ref2 - front[0][1]);
    for (let i = 1; i < front.length; i++) {
      const prevF2 = front[i - 1][1];
      if (prevF2 > front[i][1] + EPS) {
        hv += (ref1 - front[i][0]) * (prevF2 - front[i][1]);
      }
    }
    return hv;
  }

  function nearest(point, others) {
    let best = INF;
    for (let i = 0; i < others.length; i++) {
      const dx = point[0] - others[i][0], dy = point[1] - others[i][1];
      best = Math.min(best, Math.sqrt(dx * dx + dy * dy));
    }
    return best;
  }

  function igd(front, ref) {
    if (!front.length || !ref.length) return INF;
    let sum = 0;
    for (let i = 0; i < ref.length; i++) sum += nearest(ref[i], front);
    return sum / ref.length;
  }

  function gd(front, ref) {
    if (!front.length || !ref.length) return INF;
    let sum = 0;
    for (let i = 0; i < front.length; i++) sum += nearest(front[i], ref);
    return sum / front.length;
  }

  function pstdev(values) {
    if (values.length <= 1) return 0;
    const mean = values.reduce(function (s, v) { return s + v; }, 0) / values.length;
    const varr = values.reduce(function (s, v) {
      const d = v - mean; return s + d * d;
    }, 0) / values.length;
    return Math.sqrt(varr);
  }

  function spacing(front) {
    const pts = paretoFilter(front);
    if (pts.length < 2) return 0;
    const nearests = pts.map(function (p, i) {
      return nearest(p, pts.filter(function (_, j) { return j !== i; }));
    });
    return pstdev(nearests);
  }

  function finitePoints(items) {
    const pts = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      let f1, f2;
      if (Array.isArray(item)) {
        f1 = item[0]; f2 = item[1];
      } else if (item && Array.isArray(item.objectives)) {
        f1 = item.objectives[0]; f2 = item.objectives[1];
      } else {
        f1 = item.f1; f2 = item.f2;
      }
      if (Number.isFinite(f1) && Number.isFinite(f2)) pts.push([f1, f2]);
    }
    return pts;
  }

  function referenceFront(archives) {
    const union = [];
    for (let i = 0; i < archives.length; i++) {
      union.push.apply(union, finitePoints(archives[i]));
    }
    return paretoFilter(union);
  }

  function metricsForArchive(archive, ref, referencePoint) {
    const front = finitePoints(archive);
    return {
      hypervolume: hypervolume2d(front, referencePoint),
      igd: igd(front, ref),
      gd: gd(front, ref),
      spacing: spacing(front),
      frontSize: new Set(front.map(function (p) { return round10(p[0]) + "," + round10(p[1]); })).size,
      bestF1: front.length ? Math.min.apply(null, front.map(function (p) { return p[0]; })) : null,
      bestF2: front.length ? Math.min.apply(null, front.map(function (p) { return p[1]; })) : null
    };
  }

  /* ------------------------------------------------------------------ */
  /* Sweep runner (browser pilot)                                        */
  /* ------------------------------------------------------------------ */

  async function runSweep(config, specs, seeds, params, onProgress) {
    const runs = [];
    for (let si = 0; si < specs.length; si++) {
      const spec = specs[si];
      for (let ki = 0; ki < seeds.length; ki++) {
        const merged = Object.assign({}, params, { method: spec.method, seed: seeds[ki] });
        if (spec.overrides) Object.assign(merged, spec.overrides);
        const session = new Session(config, merged);
        session.runToEnd();
        const result = session.result();
        runs.push({
          label: spec.label,
          method: spec.method,
          seed: seeds[ki],
          result: result
        });
        if (onProgress) {
          onProgress({
            done: runs.length,
            total: specs.length * seeds.length,
            label: spec.label,
            seed: seeds[ki],
            result: result
          });
        }
        // Yield so the browser can repaint the progress bar.
        await new Promise(function (resolve) { setTimeout(resolve, 0); });
      }
    }

    const archives = runs.map(function (run) { return run.result.archive; });
    const ref = referenceFront(archives);
    const rows = runs.map(function (run) {
      const archive = run.result.archive.map(function (ind) {
        return { f1: ind.objectives[0], f2: ind.objectives[1] };
      });
      const metrics = metricsForArchive(archive, ref, params.referencePoint || [81, 1]);
      return {
        label: run.label,
        method: run.method,
        seed: run.seed,
        evaluations: run.result.evaluations,
        generations: run.result.generations,
        feasibilityRate: run.result.feasibilityRate,
        archiveSize: run.result.archive.length,
        metrics: metrics
      };
    });

    const byLabel = {};
    rows.forEach(function (row) {
      if (!byLabel[row.label]) byLabel[row.label] = [];
      byLabel[row.label].push(row);
    });
    const summary = Object.keys(byLabel).map(function (label) {
      const members = byLabel[label];
      const agg = { label: label, method: members[0].method, runs: members.length };
      ["hypervolume", "igd", "gd", "spacing", "frontSize", "bestF1", "bestF2"].forEach(function (key) {
        const vals = members.map(function (m) { return m.metrics[key]; })
          .filter(function (v) { return v != null && Number.isFinite(v); });
        agg[key + "Mean"] = vals.length ? vals.reduce(function (s, v) { return s + v; }, 0) / vals.length : null;
        agg[key + "Std"] = vals.length ? pstdev(vals) : null;
      });
      return agg;
    });

    return { rows: rows, summary: summary, referenceFront: ref, runs: runs };
  }

  /* ------------------------------------------------------------------ */

  global.TDEvo = {
    version: "1.0.0",
    makeRng: makeRng,
    defaultParams: defaultParams,
    METHODS: METHOD_INFO,
    Session: Session,
    Archive: Archive,
    runSweep: runSweep,
    // genome helpers (also used by the UI inspector)
    randomWaves: randomWaves,
    repairWaves: repairWaves,
    mutateWaves: mutateWaves,
    crossoverWaves: crossoverWaves,
    wavesTotal: wavesTotal,
    wavesToJson: wavesToJson,
    // metrics
    paretoFilter: paretoFilter,
    hypervolume2d: hypervolume2d,
    igd: igd,
    gd: gd,
    spacing: spacing,
    metricsForArchive: metricsForArchive
  };
})(typeof window !== "undefined" ? window : globalThis);
