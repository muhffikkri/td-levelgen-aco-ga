/*
 * TD Level Lab — interactive evolutionary prototype.
 *
 * Two layers live here:
 *   1. the "generation lab" (TDEvo sessions: population, crossover, mutation,
 *      repair, selection, archive) and
 *   2. the game stage (textured board, playback of a selected individual with
 *      projectiles, HP bars, wave banners and impact effects).
 *
 * Numeric rules live in sim-core.js (parity-checked) and evolution.js
 * (operator mirror).  This file is presentation + orchestration only.
 */
(function () {
  "use strict";

  const config = JSON.parse(JSON.stringify(window.FROZEN_CONFIG));
  const sim = window.TDSim;
  const evo = window.TDEvo;
  const W = Number(config.environment.grid.width);
  const H = Number(config.environment.grid.height);
  const SPAWN = config.environment.spawn.map(Number);
  const BASE = config.environment.base.map(Number);
  const REGION = Number(config.environment.region.size);
  const BASE_HP = Number(config.environment.base_hp);
  const WAVE_COUNT = Number(config.waves.count);

  const canvas = document.getElementById("board");
  const ctx = canvas.getContext("2d");
  const CELL = canvas.width / W;

  const plot = document.getElementById("plot");
  const pctx = plot.getContext("2d");

  const COLORS = {
    basic: "#64b5f6",
    sniper: "#c08bf0",
    splash: "#ff9f68",
    B: "#79c0ff",
    F: "#ffd166",
    T: "#c792ea",
    spawn: "#57d68d",
    base: "#f06292",
    front: "#ffc857",
    pop: "#6f95ae",
    sel: "#56d4ff"
  };
  const TYPE_NAME = { B: "Basic", F: "Fast", T: "Tank" };

  const state = {
    session: null,
    record: null,
    selected: null,
    manualSelect: false,
    indByEval: new Map(),
    meta: new Map(),
    running: false,
    runTimer: 0,
    sweeping: false,

    // playback
    trace: null,
    playResult: null,
    frame: -1,
    playing: false,
    speed: 5,
    lastTs: 0,
    acc: 0,
    baseHp: BASE_HP,
    waveStarts: [],
    nextWaveStart: 0,
    activeWave: 0,
    prevEnemies: new Map(),
    prevPositions: new Map(),
    projectiles: [],
    particles: [],
    floaters: [],
    towerFireAt: {},
    lastProcessed: -1,
    baseFlash: 0,
    pipeTimers: [],

    // view
    showRanges: true,
    showGrid: true,
    showLabels: true,
    showWaypoints: true,
    hoverCell: null,
    plotPoints: []
  };

  const towerByCell = {};
  config.towers.layout.forEach(function (t) {
    towerByCell[t.cell[0] + "," + t.cell[1]] = t;
  });
  const towerCellSet = new Set(Object.keys(towerByCell));

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                      */
  /* ------------------------------------------------------------------ */

  function $(id) { return document.getElementById(id); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function toPx(v) { return (Number(v) + 0.5) * CELL; }
  function fmtCell(c) { return "(" + c[0] + ", " + c[1] + ")"; }
  function pct(v) { return (100 * v).toFixed(1) + "%"; }
  function finite(v) { return Number.isFinite(v); }
  function fmtNum(v, d) {
    if (v == null || !Number.isFinite(Number(v))) return "—";
    return Number(v).toFixed(d == null ? 2 : d);
  }
  function esc(v) {
    return String(v).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function hash2(x, y, s) {
    let h = Math.imul(x + 374761393, 668265263) ^
      Math.imul(y + 1442695041, 2246822519) ^
      Math.imul(s || 0, 3266489917);
    h ^= h >>> 13;
    h = Math.imul(h, 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
  }

  function log(msg) {
    const el = $("log");
    const line = document.createElement("div");
    line.textContent = "› " + msg;
    el.appendChild(line);
    while (el.childElementCount > 120) el.removeChild(el.firstChild);
    el.scrollTop = el.scrollHeight;
  }

  let toastTimer = 0;
  function toast(msg) {
    const el = $("stage-toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2200);
  }

  function setChip(id, text, cls) {
    const el = $(id);
    el.textContent = text;
    el.classList.remove("ok", "warn", "bad");
    if (cls) el.classList.add(cls);
  }

  /* ------------------------------------------------------------------ */
  /* Parameters                                                         */
  /* ------------------------------------------------------------------ */

  function readNumber(id, fallback, lo, hi) {
    const el = $(id);
    let v = parseFloat(el.value);
    if (!Number.isFinite(v)) v = fallback;
    v = clamp(v, lo, hi);
    el.value = String(v);
    return v;
  }

  function readParams() {
    return {
      method: $("p-method").value,
      seed: Math.floor(readNumber("p-seed", 42, 0, 1e9)),
      population: Math.floor(readNumber("p-population", 30, 2, 200)),
      evaluations: Math.floor(readNumber("p-evaluations", 1530, 20, 20000)),
      archiveMax: Math.floor(readNumber("p-archive", 100, 4, 2000)),
      acoAlpha: readNumber("p-alpha", 1, 0, 8),
      acoBeta: readNumber("p-beta", 2, 0, 8),
      acoRho: readNumber("p-rho", 0.2, 0, 1),
      acoQ: readNumber("p-q", 1, 0.01, 100),
      crossover: readNumber("p-crossover", 0.8, 0, 1),
      mutType: readNumber("p-muttype", 0.1, 0, 1),
      mutCount: readNumber("p-mutcount", 0.1, 0, 1)
    };
  }

  function methodLabel(key) {
    const info = evo.METHODS[key];
    return info ? info.label : key;
  }

  /* ------------------------------------------------------------------ */
  /* Terrain texture layer                                              */
  /* ------------------------------------------------------------------ */

  const terrain = document.createElement("canvas");
  terrain.width = canvas.width;
  terrain.height = canvas.height;
  const tctx = terrain.getContext("2d");
  let terrainKey = "";

  function pathKey(path) {
    if (!path || !path.length) return "none";
    const parts = [];
    for (let i = 0; i < path.length; i++) parts.push(path[i][0] + "," + path[i][1]);
    return parts.join(";") + "|g" + (state.showGrid ? 1 : 0);
  }

  function buildTerrain(path) {
    const key = pathKey(path);
    if (key === terrainKey) return;
    terrainKey = key;
    const size = canvas.width;

    // Ground base
    const g = tctx.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, "#20302a");
    g.addColorStop(0.5, "#1a2823");
    g.addColorStop(1, "#16211e");
    tctx.fillStyle = g;
    tctx.fillRect(0, 0, size, size);

    // Per-cell ground variation + grass speckles
    const pset = path ? pathCellsSet(path) : new Set();
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const n = hash2(x, y, 3);
        const shade = 0.86 + n * 0.28;
        const r = Math.round(30 * shade);
        const gr = Math.round(48 * shade);
        const b = Math.round(40 * shade);
        tctx.fillStyle = "rgb(" + r + "," + gr + "," + b + ")";
        tctx.fillRect(x * CELL, y * CELL, CELL, CELL);

        if (hash2(x, y, 11) > 0.45) {
          for (let k = 0; k < 3; k++) {
            const px = x * CELL + hash2(x, y, 20 + k) * CELL;
            const py = y * CELL + hash2(x, y, 40 + k) * CELL;
            const rr = 1.2 + hash2(x, y, 60 + k) * 2.4;
            tctx.fillStyle = "rgba(120,160,110," + (0.10 + hash2(x, y, 80 + k) * 0.16) + ")";
            tctx.beginPath();
            tctx.arc(px, py, rr, 0, Math.PI * 2);
            tctx.fill();
          }
        }
        // Occasional rock / bush off the path
        if (hash2(x, y, 7) > 0.93 &&
            !pset.has(x + "," + y) &&
            !towerCellSet.has(x + "," + y)) {
          const px = x * CELL + CELL * 0.5;
          const py = y * CELL + CELL * 0.5;
          tctx.fillStyle = "rgba(12,20,16,.55)";
          tctx.beginPath();
          tctx.ellipse(px + 2, py + 4, CELL * 0.20, CELL * 0.13, 0, 0, Math.PI * 2);
          tctx.fill();
          tctx.fillStyle = "#3c5a45";
          tctx.beginPath();
          tctx.arc(px, py, CELL * 0.16, 0, Math.PI * 2);
          tctx.fill();
          tctx.fillStyle = "#50765a";
          tctx.beginPath();
          tctx.arc(px - CELL * 0.05, py - CELL * 0.06, CELL * 0.10, 0, Math.PI * 2);
          tctx.fill();
        }
      }
    }

    // Road along the selected path
    if (path && path.length > 1) {
      drawRoad(path);
      drawPathCells(path);
    }

    // Region macro-borders
    tctx.strokeStyle = "rgba(150,185,210,.16)";
    tctx.lineWidth = 2;
    tctx.setLineDash([6, 6]);
    for (let i = 0; i <= W; i += REGION) {
      tctx.beginPath(); tctx.moveTo(i * CELL, 0); tctx.lineTo(i * CELL, size); tctx.stroke();
      tctx.beginPath(); tctx.moveTo(0, i * CELL); tctx.lineTo(size, i * CELL); tctx.stroke();
    }
    tctx.setLineDash([]);

    // Grid
    if (state.showGrid) {
      tctx.strokeStyle = "rgba(10,18,20,.35)";
      tctx.lineWidth = 1;
      for (let i = 0; i <= W; i++) {
        tctx.beginPath(); tctx.moveTo(i * CELL + .5, 0); tctx.lineTo(i * CELL + .5, size); tctx.stroke();
        tctx.beginPath(); tctx.moveTo(0, i * CELL + .5); tctx.lineTo(size, i * CELL + .5); tctx.stroke();
      }
    }

    // Tower pads baked into the ground
    config.towers.layout.forEach(function (t) {
      const cx = toPx(t.cell[0]);
      const cy = toPx(t.cell[1]);
      tctx.fillStyle = "rgba(8,12,14,.5)";
      tctx.beginPath();
      tctx.ellipse(cx + 3, cy + 5, CELL * 0.38, CELL * 0.30, 0, 0, Math.PI * 2);
      tctx.fill();
      const ring = tctx.createRadialGradient(cx, cy, CELL * 0.12, cx, cy, CELL * 0.44);
      ring.addColorStop(0, "#3a4854");
      ring.addColorStop(1, "#26323c");
      tctx.fillStyle = ring;
      tctx.beginPath();
      tctx.arc(cx, cy, CELL * 0.42, 0, Math.PI * 2);
      tctx.fill();
      tctx.strokeStyle = "rgba(150,180,205,.25)";
      tctx.lineWidth = 1.5;
      tctx.stroke();
    });
  }

  const pathSetCache = { key: "", set: new Set() };
  function pathCellsSet(path) {
    const k = path.map(function (c) { return c[0] + "," + c[1]; }).join(";");
    if (pathSetCache.key === k) return pathSetCache.set;
    const set = new Set();
    try {
      sim.pathCells(path).forEach(function (c) { set.add(c[0] + "," + c[1]); });
    } catch (e) { /* ignore invalid paths */ }
    pathSetCache.key = k;
    pathSetCache.set = set;
    return set;
  }

  function drawRoad(path) {
    tctx.lineJoin = "round";
    tctx.lineCap = "round";
    tctx.strokeStyle = "rgba(8,12,12,.65)";
    tctx.lineWidth = CELL * 0.98;
    traceLine(tctx, path);
    const grad = tctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, "#7a5c3a");
    grad.addColorStop(0.5, "#6a4e30");
    grad.addColorStop(1, "#5d4429");
    tctx.strokeStyle = grad;
    tctx.lineWidth = CELL * 0.82;
    traceLine(tctx, path);
    tctx.strokeStyle = "rgba(255,226,170,.20)";
    tctx.lineWidth = Math.max(2, CELL * 0.045);
    tctx.setLineDash([CELL * 0.16, CELL * 0.22]);
    traceLine(tctx, path);
    tctx.setLineDash([]);
  }

  function traceLine(c, path) {
    c.beginPath();
    c.moveTo(toPx(path[0][0]), toPx(path[0][1]));
    for (let i = 1; i < path.length; i++) c.lineTo(toPx(path[i][0]), toPx(path[i][1]));
    c.stroke();
  }

  function drawPathCells(path) {
    pathCellsSet(path).forEach(function (key) {
      const xy = key.split(",");
      const x = Number(xy[0]), y = Number(xy[1]);
      for (let k = 0; k < 4; k++) {
        const px = x * CELL + hash2(x, y, 90 + k) * CELL;
        const py = y * CELL + hash2(x, y, 95 + k) * CELL;
        const w = CELL * (0.12 + hash2(x, y, 100 + k) * 0.18);
        const h = CELL * (0.06 + hash2(x, y, 105 + k) * 0.09);
        tctx.fillStyle = "rgba(30,22,14," + (0.10 + hash2(x, y, 110 + k) * 0.18) + ")";
        tctx.beginPath();
        tctx.ellipse(px, py, w, h, hash2(x, y, 115 + k) * Math.PI, 0, Math.PI * 2);
        tctx.fill();
      }
      tctx.strokeStyle = "rgba(36,26,16,.30)";
      tctx.lineWidth = 1;
      tctx.beginPath();
      tctx.moveTo(x * CELL, y * CELL + CELL * 0.5);
      tctx.lineTo(x * CELL + CELL, y * CELL + CELL * 0.5);
      tctx.stroke();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Game rendering                                                     */
  /* ------------------------------------------------------------------ */

  function drawScene(now) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!terrainKey) buildTerrain(state.selected ? state.selected.path : null);
    ctx.drawImage(terrain, 0, 0);

    if (state.showRanges) drawRanges();
    drawBeacons(now);
    drawPathChevrons(now);
    if (state.showWaypoints) drawWaypoints(now);

    config.towers.layout.forEach(function (t, i) { drawTower(t, i, now); });

    const frame = currentFrame();
    if (frame) {
      frame.enemies.forEach(function (e) { drawEnemy(e, now); });
    }

    updateAndDrawProjectiles(now);
    updateAndDrawParticles(now);

    if (state.baseFlash) {
      const t = (now - state.baseFlash) / 420;
      if (t < 1) {
        const cx = canvas.width / 2;
        const cy = canvas.height / 2;
        const g = ctx.createRadialGradient(cx, cy, canvas.width * 0.22, cx, cy, canvas.width * 0.72);
        g.addColorStop(0, "rgba(255,40,80,0)");
        g.addColorStop(1, "rgba(255,40,80," + (0.30 * (1 - t)).toFixed(3) + ")");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      } else {
        state.baseFlash = 0;
      }
    }

    if (state.hoverCell) {
      ctx.strokeStyle = "rgba(86,212,255,.65)";
      ctx.lineWidth = 2;
      ctx.strokeRect(state.hoverCell[0] * CELL + 1, state.hoverCell[1] * CELL + 1, CELL - 2, CELL - 2);
    }
  }

  function drawRanges() {
    config.towers.layout.forEach(function (t) {
      const stats = config.towers.types[t.type];
      ctx.beginPath();
      ctx.arc(toPx(t.cell[0]), toPx(t.cell[1]), Number(stats.range) * CELL, 0, Math.PI * 2);
      ctx.fillStyle = hexA(COLORS[t.type] || "#888", 0.055);
      ctx.fill();
      ctx.strokeStyle = hexA(COLORS[t.type] || "#888", 0.22);
      ctx.lineWidth = 1;
      ctx.stroke();
    });
  }

  function drawBeacons(now) {
    const pulse = 0.5 + 0.5 * Math.sin(now / 520);
    beacon(SPAWN, COLORS.spawn, "S", pulse);
    beacon(BASE, COLORS.base, "B", pulse);
  }

  function beacon(cell, color, letter, pulse) {
    const x = toPx(cell[0]), y = toPx(cell[1]);
    ctx.beginPath();
    ctx.arc(x, y, CELL * (0.30 + 0.05 * pulse), 0, Math.PI * 2);
    ctx.strokeStyle = hexA(color, 0.28 + 0.18 * pulse);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, CELL * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = hexA(color, 0.88);
    ctx.fill();
    ctx.strokeStyle = "rgba(6,12,16,.75)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#071016";
    ctx.font = "700 " + Math.round(CELL * 0.26) + "px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(letter, x, y + 1);
  }

  function drawPathChevrons(now) {
    const path = state.selected && state.selected.path;
    if (!path || path.length < 2) return;
    const offset = (now / 900) % 1;
    ctx.save();
    ctx.strokeStyle = "rgba(255,230,180,.30)";
    ctx.lineWidth = 2;
    ctx.setLineDash([2, 16]);
    ctx.lineDashOffset = -offset * 18;
    traceLine(ctx, path);
    ctx.restore();
  }

  function drawWaypoints(now) {
    const path = state.selected && state.selected.path;
    if (!path || path.length < 3) return;
    const pulse = 0.5 + 0.5 * Math.sin(now / 480);
    ctx.save();
    for (let i = 1; i < path.length - 1; i++) {
      const cell = path[i];
      const cx = cell[0] * CELL;
      const cy = cell[1] * CELL;
      const x = toPx(cell[0]);
      const y = toPx(cell[1]);

      // Cell highlight
      ctx.fillStyle = "rgba(22,184,197," + (0.14 + 0.08 * pulse).toFixed(3) + ")";
      ctx.fillRect(cx + 2, cy + 2, CELL - 4, CELL - 4);
      ctx.strokeStyle = "rgba(139,230,238," + (0.55 + 0.30 * pulse).toFixed(3) + ")";
      ctx.lineWidth = 1.75;
      ctx.strokeRect(cx + 2, cy + 2, CELL - 4, CELL - 4);

      // Waypoint node badge
      ctx.beginPath();
      ctx.arc(x, y, CELL * 0.17, 0, Math.PI * 2);
      ctx.fillStyle = "#16b8c5";
      ctx.fill();
      ctx.strokeStyle = "#071016";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#071016";
      ctx.font = "700 " + Math.round(CELL * 0.19) + "px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(i), x, y + 0.5);
    }
    ctx.restore();
  }

  function drawTower(t, index, now) {
    const [cx, cy] = [toPx(t.cell[0]), toPx(t.cell[1])];
    const color = COLORS[t.type] || "#9ab";
    const fireAt = state.towerFireAt[t.id] || 0;
    const glow = Math.max(0, 1 - (now - fireAt) / 220);

    // shadow
    ctx.fillStyle = "rgba(4,8,10,.45)";
    ctx.beginPath();
    ctx.ellipse(cx + 3, cy + 6, CELL * 0.32, CELL * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();

    // stone plinth
    ctx.beginPath();
    ctx.arc(cx, cy, CELL * 0.34, 0, Math.PI * 2);
    const pg = ctx.createRadialGradient(cx - CELL * 0.1, cy - CELL * 0.12, 2, cx, cy, CELL * 0.36);
    pg.addColorStop(0, "#4a5a67");
    pg.addColorStop(1, "#28343e");
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.strokeStyle = "rgba(170,200,225,.30)";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // body
    const bodyR = CELL * 0.26;
    ctx.beginPath();
    ctx.arc(cx, cy, bodyR, 0, Math.PI * 2);
    const bg = ctx.createLinearGradient(cx - bodyR, cy - bodyR, cx + bodyR, cy + bodyR);
    bg.addColorStop(0, hexA(color, .95));
    bg.addColorStop(1, hexA(color, .48));
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = "rgba(8,14,18,.8)";
    ctx.lineWidth = 2;
    ctx.stroke();

    if (glow > 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, CELL * (0.40 + 0.08 * glow), 0, Math.PI * 2);
      ctx.strokeStyle = hexA(color, 0.45 * glow);
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(cx, cy);
    if (t.type === "sniper") {
      ctx.rotate(-Math.PI / 3.2);
      ctx.fillStyle = "#2a2038";
      ctx.fillRect(-CELL * 0.04, -CELL * 0.46, CELL * 0.08, CELL * 0.46);
      ctx.fillStyle = hexA(color, .9);
      ctx.fillRect(-CELL * 0.02, -CELL * 0.46, CELL * 0.04, CELL * 0.34);
      ctx.beginPath();
      ctx.arc(0, 0, CELL * 0.11, 0, Math.PI * 2);
      ctx.fillStyle = "#efe6ff";
      ctx.fill();
    } else if (t.type === "splash") {
      ctx.fillStyle = "#3a2a20";
      ctx.beginPath();
      ctx.ellipse(0, -CELL * 0.16, CELL * 0.15, CELL * 0.20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -CELL * 0.17, CELL * 0.10, 0, Math.PI * 2);
      const og = ctx.createRadialGradient(0, -CELL * 0.20, 1, 0, -CELL * 0.17, CELL * 0.12);
      og.addColorStop(0, "#ffe0b0");
      og.addColorStop(1, "#ff7a2f");
      ctx.fillStyle = og;
      ctx.fill();
    } else {
      ctx.fillStyle = "#1b2a36";
      ctx.fillRect(-CELL * 0.05, -CELL * 0.30, CELL * 0.10, CELL * 0.30);
      ctx.fillStyle = hexA(color, .95);
      ctx.fillRect(-CELL * 0.035, -CELL * 0.30, CELL * 0.07, CELL * 0.22);
    }
    ctx.restore();

    if (state.showLabels) {
      ctx.fillStyle = "rgba(8,14,18,.9)";
      ctx.font = "700 " + Math.round(CELL * 0.20) + "px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(t.type[0].toUpperCase(), cx, cy + CELL * 0.17);
    }
  }

  function drawEnemy(e, now) {
    const x = toPx(e[0]);
    const y = toPx(e[1]);
    const type = e[2];
    const hp = Number(e[3]);
    const maxHp = Number(e[4]);
    const id = e[5];
    const color = COLORS[type] || "#fff";
    const tank = type === "T";
    const fast = type === "F";
    const r = tank ? CELL * 0.24 : fast ? CELL * 0.155 : CELL * 0.185;

    // direction for fast streak
    let dx = 0, dy = 0;
    const prev = state.prevPositions.get(id);
    if (prev) {
      dx = x - prev[0];
      dy = y - prev[1];
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
    } else {
      dx = 1;
    }

    // shadow
    ctx.fillStyle = "rgba(3,7,9,.45)";
    ctx.beginPath();
    ctx.ellipse(x + 2, y + r * 0.85, r * 0.95, r * 0.60, 0, 0, Math.PI * 2);
    ctx.fill();

    if (fast) {
      ctx.strokeStyle = hexA(color, .30);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - dx * r * 2.1, y - dy * r * 2.1);
      ctx.lineTo(x - dx * r * 0.6, y - dy * r * 0.6);
      ctx.stroke();
    }

    if (tank) {
      ctx.save();
      ctx.translate(x, y);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + i * Math.PI / 3;
        const px = Math.cos(a) * r, py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      const g = ctx.createLinearGradient(-r, -r, r, r);
      g.addColorStop(0, "#e2c7ff");
      g.addColorStop(0.45, color);
      g.addColorStop(1, "#5a3a7d");
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = "#241830";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "rgba(35,20,50,.55)";
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, 1, x, y, r);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.35, color);
      g.addColorStop(1, hexA(color, .55));
      ctx.beginPath();
      if (fast) {
        // diamond wisp
        ctx.moveTo(x, y - r);
        ctx.lineTo(x + r * 0.8, y);
        ctx.lineTo(x, y + r);
        ctx.lineTo(x - r * 0.8, y);
        ctx.closePath();
      } else {
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = "rgba(6,12,16,.8)";
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }

    // eyes
    ctx.fillStyle = "#081017";
    ctx.beginPath(); ctx.arc(x - r * 0.30, y - r * 0.12, Math.max(1.2, r * 0.13), 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + r * 0.30, y - r * 0.12, Math.max(1.2, r * 0.13), 0, Math.PI * 2); ctx.fill();

    // HP bar
    const bw = Math.max(CELL * 0.42, r * 2.0);
    const bh = Math.max(4, CELL * 0.075);
    const bx = x - bw / 2;
    const by = y - r - bh - 6;
    const ratio = maxHp > 0 ? clamp(hp / maxHp, 0, 1) : 0;
    ctx.fillStyle = "rgba(4,9,12,.82)";
    roundRect(ctx, bx - 1, by - 1, bw + 2, bh + 2, 3);
    ctx.fill();
    ctx.fillStyle = ratio > 0.55 ? "#63e08a" : ratio > 0.28 ? "#ffcf5c" : "#ff6b7f";
    roundRect(ctx, bx, by, Math.max(0.1, bw * ratio), bh, 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,.65)";
    ctx.lineWidth = 1;
    ctx.stroke();

    if (state.showLabels && type !== "B") {
      ctx.fillStyle = "rgba(240,248,255,.85)";
      ctx.font = "700 " + Math.round(CELL * 0.14) + "px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(type, x, by - 3);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Projectiles, particles, floating numbers                          */
  /* ------------------------------------------------------------------ */

  function spawnProjectiles(shots) {
    if (!shots) return;
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i];
      const from = [toPx(s.from[0]), toPx(s.from[1])];
      const to = [toPx(s.to[0]), toPx(s.to[1])];
      if (state.projectiles.length > 240) state.projectiles.shift();
      state.projectiles.push({
        from: from,
        to: to,
        born: performance.now(),
        life: s.type === "sniper" ? 190 : s.type === "splash" ? 260 : 170,
        type: s.type,
        splash: s.splash || 0
      });
      const towerId = findTowerIdAt(s.from);
      if (towerId) state.towerFireAt[towerId] = performance.now();
    }
  }

  function findTowerIdAt(cell) {
    const t = towerByCell[Math.round(cell[0]) + "," + Math.round(cell[1])];
    return t ? t.id : null;
  }

  function updateAndDrawProjectiles(now) {
    const live = [];
    for (let i = 0; i < state.projectiles.length; i++) {
      const p = state.projectiles[i];
      const t = (now - p.born) / p.life;
      if (t >= 1) {
        impact(p);
        continue;
      }
      live.push(p);
      const e = easeOut(t);
      const x = p.from[0] + (p.to[0] - p.from[0]) * e;
      const y = p.from[1] + (p.to[1] - p.from[1]) * e;
      const nx = -((p.to[1] - p.from[1]));
      const ny = (p.to[0] - p.from[0]);
      const arc = Math.sin(Math.PI * t) * CELL * 0.10;
      const len = Math.hypot(nx, ny) || 1;
      const px = x + (nx / len) * arc;
      const py = y + (ny / len) * arc;
      const color = COLORS[p.type] || "#fff";

      ctx.strokeStyle = hexA(color, 0.42);
      ctx.lineWidth = p.type === "sniper" ? 2.5 : 3.5;
      ctx.beginPath();
      ctx.moveTo(p.from[0] + (px - p.from[0]) * 0.72, p.from[1] + (py - p.from[1]) * 0.72);
      ctx.lineTo(px, py);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(px, py, p.type === "splash" ? 5 : p.type === "sniper" ? 2.6 : 3.4, 0, Math.PI * 2);
      const g = ctx.createRadialGradient(px, py, 0, px, py, 7);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.5, color);
      g.addColorStop(1, hexA(color, 0));
      ctx.fillStyle = g;
      ctx.fill();
    }
    state.projectiles = live;
  }

  function easeOut(t) { return 1 - Math.pow(1 - t, 2); }

  function impact(p) {
    if (p.splash > 0) {
      state.particles.push({
        kind: "ring",
        x: p.to[0], y: p.to[1],
        born: performance.now(), life: 320,
        color: COLORS.splash,
        radius: p.splash * CELL
      });
    }
    for (let i = 0; i < 3; i++) {
      state.particles.push({
        kind: "spark",
        x: p.to[0], y: p.to[1],
        vx: (Math.random() - 0.5) * 2.2,
        vy: (Math.random() - 0.5) * 2.2 - 0.6,
        born: performance.now(), life: 240 + Math.random() * 120,
        color: COLORS[p.type] || "#fff",
        size: 1.5 + Math.random() * 1.6
      });
    }
  }

  function updateAndDrawParticles(now) {
    const live = [];
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      const t = (now - p.born) / p.life;
      if (t >= 1) continue;
      live.push(p);
      if (p.kind === "ring") {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * (0.3 + 0.7 * t), 0, Math.PI * 2);
        ctx.strokeStyle = hexA(p.color, 0.55 * (1 - t));
        ctx.lineWidth = 3 * (1 - t) + 1;
        ctx.stroke();
      } else if (p.kind === "burst") {
        ctx.fillStyle = hexA(p.color, 0.85 * (1 - t));
        ctx.beginPath();
        ctx.arc(p.x + p.vx * t * 22, p.y + p.vy * t * 22, p.size * (1 - t), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = hexA(p.color, 0.9 * (1 - t));
        ctx.beginPath();
        ctx.arc(p.x + p.vx * t * 34, p.y + p.vy * t * 34, p.size * (1 - 0.5 * t), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    state.particles = live;

    const fl = [];
    for (let i = 0; i < state.floaters.length; i++) {
      const f = state.floaters[i];
      const t = (now - f.born) / f.life;
      if (t >= 1) continue;
      fl.push(f);
      ctx.font = "700 " + Math.round(CELL * 0.22) + "px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = f.color;
      ctx.strokeStyle = "rgba(0,0,0,.75)";
      ctx.lineWidth = 3;
      ctx.strokeText(f.text, f.x, f.y - t * CELL * 0.9);
      ctx.fillText(f.text, f.x, f.y - t * CELL * 0.9);
      ctx.globalAlpha = 1;
    }
    state.floaters = fl;
  }

  function burst(x, y, color, count, power) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (0.4 + Math.random()) * (power || 1);
      state.particles.push({
        kind: "burst",
        x: x, y: y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        born: performance.now(),
        life: 320 + Math.random() * 220,
        color: color,
        size: 2 + Math.random() * 2
      });
    }
  }

  function floater(x, y, text, color) {
    state.floaters.push({
      x: x, y: y, text: text, color: color,
      born: performance.now(), life: 720
    });
  }

  /* ------------------------------------------------------------------ */
  /* Playback                                                           */
  /* ------------------------------------------------------------------ */

  function currentFrame() {
    if (!state.trace || state.frame < 0) return null;
    return state.trace[Math.min(state.frame, state.trace.length - 1)];
  }

  function resetPlaybackCaches() {
    state.prevEnemies = new Map();
    state.prevPositions = new Map();
    state.projectiles = [];
    state.particles = [];
    state.floaters = [];
    state.towerFireAt = {};
    state.waveStarts = [];
    state.nextWaveStart = 0;
    state.activeWave = 0;
    state.lastProcessed = -1;
    state.baseFlash = 0;
  }

  function prepareWaveStarts(waves) {
    const schedule = sim.buildSpawnSchedule(waves, config);
    const seen = new Set();
    const out = [];
    for (let i = 0; i < schedule.length; i++) {
      const ev = schedule[i];
      if (!seen.has(ev.wave)) {
        seen.add(ev.wave);
        out.push({ wave: ev.wave, time: ev.time });
      }
    }
    state.waveStarts = out;
  }

  function deploySelected() {
    if (!state.selected) { toast("No individual selected."); return; }
    const ind = state.selected;
    const result = sim.evaluate(ind.path, ind.waves, config, { record_trace: true });
    if (!result.feasible) {
      toast("Selected individual is infeasible — cannot deploy.");
      return;
    }
    state.playResult = result;
    state.trace = result.simulation.trace || [];
    applyResultMetrics(result);
    state.frame = -1;
    state.lastProcessed = -1;
    state.acc = 0;
    state.lastTs = 0;
    resetPlaybackCaches();
    prepareWaveStarts(ind.waves);
    state.baseHp = Number(result.simulation.base_hp_final);
    // Set the HUD to the pre-battle value.
    state.baseHp = BASE_HP;
    setBaseHp(BASE_HP);
    setChip("chip-state", "deployed", "warn");
    setText("wave-label", "WAVE 1");
    setText("wave-sub", "incoming");
    state.playing = true;
    $("btn-stop").disabled = false;
    $("btn-play").disabled = true;
    toast("Deploying evaluation #" + ind.evalIndex + " · " + methodLabel(state.session ? state.session.params.method : "hybrid"));
    log("Deploy eval #" + ind.evalIndex + " — trace " + state.trace.length + " frames, " +
      result.simulation.spawned + " enemies.");
    if (state.trace.length) advanceToFrame(0);
  }

  function stopPlayback(silent) {
    state.playing = false;
    $("btn-stop").disabled = true;
    $("btn-play").disabled = false;
    if (!silent) {
      setChip("chip-state", state.session && state.session.done ? "budget spent" : "ready",
        state.session && state.session.done ? "warn" : "ok");
      setText("wave-sub", "stopped");
    }
  }

  function advanceToFrame(index) {
    if (!state.trace || !state.trace.length) return;
    index = clamp(index, 0, state.trace.length - 1);
    while (state.lastProcessed < index) {
      state.lastProcessed += 1;
      processFrame(state.lastProcessed);
    }
    state.frame = index;
  }

  function processFrame(index) {
    const frame = state.trace[index];
    if (!frame) return;
    const prev = index > 0 ? state.trace[index - 1] : null;

    if (index === 0) {
      state.prevEnemies = new Map();
      state.prevPositions = new Map();
    }

    // Tower shots -> projectiles
    spawnProjectiles(frame.shots);

    // Compare enemy states for hits/deaths
    const cur = new Map();
    const curPos = new Map();
    for (let i = 0; i < frame.enemies.length; i++) {
      const e = frame.enemies[i];
      const id = e[5];
      cur.set(id, e);
      curPos.set(id, [toPx(e[0]), toPx(e[1])]);
      const before = state.prevEnemies.get(id);
      if (before) {
        const drop = Number(before[3]) - Number(e[3]);
        if (drop > 0.5) {
          floater(toPx(e[0]), toPx(e[1]) - CELL * 0.3, "-" + Math.round(drop),
            drop >= 30 ? "#ffd48a" : "#fff2cc");
          burst(toPx(e[0]), toPx(e[1]), COLORS[e[2]] || "#fff", 2, 0.6);
        }
      }
    }
    if (prev) {
      state.prevEnemies.forEach(function (old, id) {
        if (cur.has(id)) return;
        const x = toPx(old[0]), y = toPx(old[1]);
        const nearBase = Math.abs(old[0] - BASE[0]) + Math.abs(old[1] - BASE[1]) < 1.4;
        burst(x, y, nearBase ? COLORS.base : COLORS[old[2]] || "#fff", nearBase ? 14 : 9, 1.3);
        floater(x, y - CELL * 0.2, nearBase ? "LEAK" : "KO", nearBase ? "#ff8fa8" : "#ffe1a1");
      });
    }
    state.prevEnemies = cur;
    state.prevPositions = curPos;

    // Wave banner
    while (state.nextWaveStart < state.waveStarts.length &&
      frame.t + 1e-9 >= state.waveStarts[state.nextWaveStart].time) {
      const ws = state.waveStarts[state.nextWaveStart];
      state.nextWaveStart += 1;
      state.activeWave = ws.wave + 1;
      showWaveBanner(ws.wave);
    }
    if (state.activeWave > 0) {
      setText("wave-label", "WAVE " + state.activeWave);
      setText("wave-sub", frame.enemies.length + " alive · t " + frame.t.toFixed(1) + "s");
    }

    state.baseHp = Number(frame.base_hp);
    if (index > 0 && Number(prev.base_hp) - Number(frame.base_hp) > 1e-9) {
      state.baseFlash = performance.now();
    }
    setBaseHp(state.baseHp);
    setText("sim-clock", "t " + frame.t.toFixed(1) + " s");
    setText("m-hp", String(state.baseHp));

    if (index === state.trace.length - 1) finishPlayback();
  }

  function finishPlayback() {
    state.playing = false;
    $("btn-stop").disabled = true;
    $("btn-play").disabled = false;
    const s = state.playResult && state.playResult.simulation;
    if (!s) return;
    applyResultMetrics(state.playResult);
    setChip("chip-state", s.end_reason === "completed" ? "wave cleared" : s.end_reason,
      s.end_reason === "completed" ? "good" : "warn");
    setText("wave-sub", s.end_reason === "completed" ? "cleared" : s.end_reason);
    showWaveBanner(Math.max(0, WAVE_COUNT - 1), true);
    toast("Simulation finished: HP " + s.base_hp_final + " · killed " + s.killed +
      " · leaked " + s.leaked + " · " + s.end_reason);
    log("Playback end: HP " + s.base_hp_final + ", killed " + s.killed +
      ", leaked " + s.leaked + ", " + s.end_reason + ".");
  }

  function showWaveBanner(waveIndex, final) {
    const el = $("wave-banner");
    el.querySelector("b").textContent = final ? "CLEARED" : "WAVE " + (waveIndex + 1);
    el.querySelector("span").textContent = final ? "simulation end" : "incoming";
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
  }

  function setBaseHp(hp) {
    const ratio = clamp(hp / BASE_HP, 0, 1);
    $("base-hp-fill").style.width = (ratio * 100).toFixed(1) + "%";
    $("base-hp-text").textContent = String(Math.round(hp * 10) / 10);
  }

  /* ------------------------------------------------------------------ */
  /* Frame loop                                                         */
  /* ------------------------------------------------------------------ */

  function loop(ts) {
    const dtms = state.lastTs ? Math.min(80, ts - state.lastTs) : 16;
    state.lastTs = ts;

    if (state.playing && state.trace && state.trace.length) {
      state.acc += (dtms / 1000) * (5 * state.speed);
      if (state.acc >= 1) {
        const step = Math.floor(state.acc);
        state.acc -= step;
        advanceToFrame(Math.min(state.trace.length - 1, state.frame + step));
      }
    }

    // Draw on the same clock used to stamp projectile/particle `born` values
    // (performance.now).  The requestAnimationFrame timestamp can diverge from
    // that clock (notably in headless drivers), which would make `now - born`
    // negative and produce illegal negative canvas radii.
    drawScene(performance.now());
    requestAnimationFrame(loop);
  }

  /* ------------------------------------------------------------------ */
  /* Evolution session                                                  */
  /* ------------------------------------------------------------------ */

  function resetLabUI() {
    state.meta = new Map();
    state.indByEval = new Map();
    state.record = null;
    state.selected = null;
    state.manualSelect = false;
    state.session = null;
    resetPlaybackCaches();
    state.trace = null;
    state.playResult = null;
    state.frame = -1;
    setText("event-stream", "");
    $("event-stream").innerHTML = "";
    setText("population-grid", "");
    $("population-grid").innerHTML = "";
    $("sweep-results").innerHTML = "";
    setText("sweep-progress", "");
    setText("pipe-gen", "G0");
    ["pipe-select", "pipe-cross", "pipe-mutate", "pipe-repair", "pipe-evaluate", "pipe-archive"]
      .forEach(function (id) { setText(id, "—"); });
  }

  function newRun() {
    stopEvolution();
    stopPlayback(true);
    resetLabUI();
    const params = readParams();
    setChip("chip-state", "initialising", "warn");
    setChip("chip-method", params.method);
    log("New run: " + methodLabel(params.method) + ", seed " + params.seed +
      ", μ=" + params.population + ", budget=" + params.evaluations + ".");
    let session;
    try {
      session = new evo.Session(config, params);
    } catch (err) {
      setChip("chip-state", "error", "bad");
      log("Session failed: " + err.message);
      return;
    }
    state.session = session;
    indexPopulation(session.population, "init");
    addEventRow("init", "G0 · initial population " + session.population.length +
      " · feasible " + session.population.filter(function (i) { return i.feasible; }).length +
      "/" + session.population.length + " · archive " + session.archive.items.length);
    const best = session.best();
    if (best) selectIndividual(best, false);
    updatePipeline(null);
    syncFromSession(true);
    setChip("chip-state", "ready", "ok");
    log("Initial population evaluated (" + session.evaluations + " evals).");
  }

  function indexPopulation(pop, kind) {
    for (let i = 0; i < pop.length; i++) {
      const ind = pop[i];
      state.indByEval.set(ind.evalIndex, ind);
      if (!state.meta.has(ind.evalIndex)) {
        state.meta.set(ind.evalIndex, {
          kind: kind,
          gen: ind.generation || 0,
          crossed: false,
          repaired: false,
          before: null,
          after: null,
          parentA: null,
          parentB: null
        });
      }
    }
  }

  function applyRecord(record) {
    state.record = record;
    // Keep the latest individual object per evaluation index.
    for (let i = 0; i < record.population.length; i++) state.indByEval.set(record.population[i].evalIndex, record.population[i]);
    for (let i = 0; i < record.archive.length; i++) state.indByEval.set(record.archive[i].evalIndex, record.archive[i]);

    // Provenance for offspring
    let repairedCount = 0;
    let crossedCount = 0;
    const shown = [];
    for (let i = 0; i < record.events.length; i++) {
      const ev = record.events[i];
      if (ev.kind === "evaluate") {
        const meta = state.meta.get(ev.individual.evalIndex);
        if (meta) meta.kind = "random";
        continue;
      }
      if (ev.kind !== "child" && ev.kind !== "random-child") continue;
      const ind = ev.individual;
      const meta = {
        kind: ev.kind === "child" ? "child" : "random",
        gen: record.generation,
        crossed: !!ev.crossed,
        repaired: !!ev.repaired,
        before: ev.repair ? ev.repair.before : null,
        after: ev.repair ? ev.repair.after : null,
        parentA: ev.parentA ? ev.parentA.index : null,
        parentB: ev.parentB ? ev.parentB.index : null
      };
      state.meta.set(ind.evalIndex, meta);
      if (meta.crossed) crossedCount += 1;
      if (meta.repaired) repairedCount += 1;
      if (shown.length < 4) shown.push({ ev: ev, meta: meta });
    }

    addEventRow("select", "G" + record.generation + " · evaluated " + record.offspring.length +
      " · archive " + record.archiveSize + " · HV " + fmtNum(record.stats.hypervolume, 0) +
      " · cross " + crossedCount + " · repaired " + repairedCount);
    for (let i = 0; i < shown.length; i++) {
      const ev = shown[i].ev;
      const ind = ev.individual;
      const bits = [];
      if (shown[i].meta.crossed) bits.push("crossover");
      if (shown[i].meta.repaired) bits.push("<span class='repair'>repair " + shown[i].meta.before + "→" + shown[i].meta.after + "</span>");
      addEventRow("child", "G" + record.generation + " · child #" + ind.evalIndex +
        " ← P" + (ev.parentA ? ev.parentA.index : "?") + "×P" + (ev.parentB ? ev.parentB.index : "?") +
        (bits.length ? " · " + bits.join(" · ") : "") +
        " · <span class='f'>f1 " + fmtNum(ind.f1, 2) + " · E " + fmtNum(ind.exposure, 2) + "</span>");
    }

    syncFromSession(false);
    updatePipeline(record);
    if (!state.manualSelect || !state.selected) {
      const best = state.session.best();
      if (best) selectIndividual(best, false);
    } else {
      // If the selected individual fell out of population+archive, follow best.
      if (!state.indByEval.has(state.selected.evalIndex)) {
        const best = state.session.best();
        if (best) selectIndividual(best, false);
      }
    }
  }

  function addEventRow(kind, html) {
    const host = $("event-stream");
    const row = document.createElement("div");
    row.className = "event-row " + kind;
    row.innerHTML = html;
    host.appendChild(row);
    while (host.childElementCount > 90) host.removeChild(host.firstChild);
    host.scrollTop = host.scrollHeight;
  }

  function updatePipeline(record) {
    const s = state.session;
    if (!s) return;
    let crossed = 0;
    let repaired = 0;
    let evaluated = 0;
    if (record) {
      evaluated = record.offspring.length;
      for (let i = 0; i < record.events.length; i++) {
        const ev = record.events[i];
        if (ev.kind !== "child" && ev.kind !== "random-child") continue;
        if (ev.crossed) crossed += 1;
        if (ev.repaired) repaired += 1;
      }
    } else {
      evaluated = s.population.length;
    }
    const usesGa = s.info.useGa;
    setText("pipe-gen", "G" + s.generation);
    setText("pipe-select", s.population.length + " parents");
    setText("pipe-cross", record ? (usesGa ? crossed + " / " + evaluated : "off") : "—");
    setText("pipe-mutate", record ? (usesGa ? String(evaluated) : "random") : "—");
    setText("pipe-repair", record ? String(repaired) : "—");
    setText("pipe-evaluate", String(evaluated));
    setText("pipe-archive", s.archive.items.length + " points");
    if (record && !state.running) flashPipeline();
  }

  function flashPipeline() {
    state.pipeTimers.forEach(function (t) { clearTimeout(t); });
    state.pipeTimers = [];
    const steps = Array.prototype.slice.call(document.querySelectorAll(".pipe-step"));
    steps.forEach(function (el) { el.classList.remove("flash"); });
    steps.forEach(function (el, i) {
      state.pipeTimers.push(setTimeout(function () {
        el.classList.add("flash");
        state.pipeTimers.push(setTimeout(function () { el.classList.remove("flash"); }, 460));
      }, i * 95));
    });
  }

  function syncFromSession(initial) {
    const s = state.session;
    if (!s) return;
    const stats = s.stats();
    setChip("chip-gen", "gen " + s.generation);
    setChip("chip-evals", s.evaluations + " / " + s.budget + " evals");
    setChip("chip-archive", "archive " + s.archive.items.length);
    $("progress-fill").style.width = (100 * s.evaluations / s.budget).toFixed(1) + "%";
    setText("progress-label", s.evaluations + " / " + s.budget + " evaluations · " +
      stats.frontSize + " front points · HV " + fmtNum(stats.hypervolume, 0));
    setText("pop-count", s.population.length + " individuals");
    if (s.done) {
      setChip("chip-state", "budget spent", "warn");
      $("btn-run").disabled = true;
      $("btn-run2").disabled = true;
      $("btn-step").disabled = true;
      $("btn-step2").disabled = true;
    } else {
      $("btn-run").disabled = state.running;
      $("btn-run2").disabled = state.running;
      $("btn-step").disabled = state.running;
      $("btn-step2").disabled = state.running;
      if (!state.running && !state.playing) setChip("chip-state", "ready", "ok");
    }
    drawPlot();
    renderPopulation(s.population);
    $("btn-pause").disabled = !state.running;
    $("btn-run").textContent = state.running ? "▶ Running" : "▶ Run";
  }

  function stepGeneration() {
    if (!state.session) { newRun(); return; }
    if (state.session.done) { toast("Budget already spent — reset or start a new run."); return; }
    let record;
    try {
      record = state.session.step();
    } catch (err) {
      log("Generation failed: " + err.message);
      stopEvolution();
      return;
    }
    if (record) applyRecord(record);
    else syncFromSession(false);
    if (state.session.done) {
      stopEvolution();
      setChip("chip-state", "budget spent", "warn");
      log("Evaluation budget spent after " + state.session.generation + " generations.");
      toast("Budget spent — explore the archive, then run a sweep.");
    }
  }

  function startEvolution() {
    if (!state.session) { newRun(); return; }
    if (state.session.done) { toast("Budget already spent — press Reset first."); return; }
    if (state.running) return;
    state.running = true;
    setChip("chip-state", "evolving", "warn");
    syncFromSession(false);
    const tick = function () {
      if (!state.running) return;
      stepGeneration();
      if (state.running && state.session && !state.session.done) {
        state.runTimer = setTimeout(tick, 16);
      }
    };
    state.runTimer = setTimeout(tick, 16);
  }

  function stopEvolution() {
    state.running = false;
    if (state.runTimer) clearTimeout(state.runTimer);
    state.runTimer = 0;
    $("btn-pause").disabled = true;
    if (state.session && !state.session.done) {
      $("btn-run").disabled = false;
      $("btn-run2").disabled = false;
      $("btn-step").disabled = false;
      $("btn-step2").disabled = false;
      setChip("chip-state", "paused", "warn");
    }
    $("btn-run").textContent = "▶ Run";
  }

  /* ------------------------------------------------------------------ */
  /* Selection + dossier                                                */
  /* ------------------------------------------------------------------ */

  function selectIndividual(ind, manual) {
    if (!ind) return;
    if (manual) state.manualSelect = true;
    state.selected = ind;
    state.trace = null;
    state.playResult = null;
    state.frame = -1;
    state.playing = false;
    resetPlaybackCaches();
    terrainKey = "";
    buildTerrain(ind.path);
    renderPopulation(state.session ? state.session.population : (state.record ? state.record.population : []));
    renderDossier(ind);
    showIndividualMetrics(ind);
    drawPlot();
    setText("sim-clock", "t 0.0 s");
    setBaseHp(ind.diagnostics && ind.diagnostics.base_hp_final != null ? ind.diagnostics.base_hp_final : BASE_HP);
    if (!state.playing) {
      $("btn-play").disabled = false;
    }
  }

  function metaFor(ind) {
    return state.meta.get(ind.evalIndex) || {
      kind: ind.generation ? "survivor" : "init",
      gen: ind.generation || 0
    };
  }

  function renderDossier(ind) {
    const d = ind.diagnostics || {};
    const meta = metaFor(ind);
    const tag = meta.kind === "child" ? "G" + meta.gen + " · offspring" :
      meta.kind === "init" ? "initial population" :
      meta.kind === "random" ? "G" + meta.gen + " · random" :
      "G" + (meta.gen || ind.generation || 0) + " · survivor";
    setText("sel-tag", tag);

    const rows = [
      ["eval index", "#" + ind.evalIndex],
      ["generation", String(ind.generation)],
      ["f1 = |HP−20|", finite(ind.f1) ? fmtNum(ind.f1, 3) : "—"],
      ["exposure E", finite(ind.exposure) ? fmtNum(ind.exposure, 3) : "—"],
      ["f2 = −E", finite(ind.f2) ? fmtNum(ind.f2, 3) : "—"],
      ["base HP", d.base_hp_final != null ? String(d.base_hp_final) : "—"],
      ["killed / leaked", (d.killed != null ? d.killed : "—") + " / " + (d.leaked != null ? d.leaked : "—")],
      ["spawned", d.spawned != null ? String(d.spawned) : "—"],
      ["path length", d.path_length != null ? fmtNum(d.path_length, 3) : "—"],
      ["waypoints", d.internal_waypoints != null ? d.internal_waypoints + " internal" : "—"],
      ["waves total", d.waves_total != null ? String(d.waves_total) : "—"],
      ["end reason", d.end_reason || "—"]
    ];
    $("selected-summary").innerHTML = rows.map(function (r) {
      return "<div class='metric'><span class='k'>" + esc(r[0]) + "</span><span class='v'>" + esc(r[1]) + "</span></div>";
    }).join("");

    const host = $("gene-table");
    host.innerHTML = "";
    for (let wi = 0; wi < ind.waves.length; wi++) {
      const row = document.createElement("div");
      row.className = "gene-row";
      const lab = document.createElement("span");
      lab.className = "wave-label";
      lab.textContent = "W" + (wi + 1);
      row.appendChild(lab);
      for (let bi = 0; bi < ind.waves[wi].length; bi++) {
        const b = ind.waves[wi][bi];
        const cell = document.createElement("span");
        cell.className = "gene-cell " + (b.count > 0 ? "has type-" + b.type : "empty");
        cell.innerHTML = b.count > 0
          ? "<span class='t'>" + esc(b.type) + "</span><span>" + b.count + "</span>"
          : "·";
        row.appendChild(cell);
      }
      host.appendChild(row);
    }
    const total = evo.wavesTotal(ind.waves);
    setText("gene-total", total + " enemies across " + ind.waves.length +
      " waves · " + (ind.path ? ind.path.length + " waypoints" : ""));

    const badges = [];
    badges.push("<span class='badge cool'>" + esc(meta.kind === "child" ? "offspring" : meta.kind === "random" ? "random" : meta.kind === "init" ? "initial" : "survivor") + "</span>");
    if (meta.crossed) badges.push("<span class='badge hot'>crossover</span>");
    if (meta.repaired) badges.push("<span class='badge hot'>repair " + meta.before + "→" + meta.after + "</span>");
    if (meta.parentA != null) badges.push("<span class='badge'>parents P" + meta.parentA + " × P" + meta.parentB + "</span>");
    if (state.session && state.session.archive.items.some(function (x) { return x.evalIndex === ind.evalIndex; })) {
      badges.push("<span class='badge good'>in archive</span>");
    }
    if (d.end_reason === "completed") badges.push("<span class='badge good'>wave cleared</span>");
    if (d.end_reason === "base_destroyed") badges.push("<span class='badge hot'>base destroyed</span>");
    $("provenance").innerHTML = badges.join("");
  }

  function showIndividualMetrics(ind) {
    const d = ind.diagnostics || {};
    const obj = {
      f1: ind.f1,
      f2: ind.f2,
      exposure: ind.exposure != null ? ind.exposure : (finite(ind.f2) ? -ind.f2 : null)
    };
    setText("m-f1", finite(obj.f1) ? fmtNum(obj.f1, 2) : "—");
    setText("m-exposure", obj.exposure != null ? fmtNum(obj.exposure, 3) : "—");
    setText("m-f2", finite(obj.f2) ? fmtNum(obj.f2, 3) : "—");
    setText("m-hp", d.base_hp_final != null ? String(d.base_hp_final) : "—");
    setText("m-spawned", d.spawned != null ? String(d.spawned) : "—");
    setText("m-killed", d.killed != null ? String(d.killed) : "—");
    setText("m-leaked", d.leaked != null ? String(d.leaked) : "—");
    setText("m-end", d.end_reason || "—");
    setText("wave-label", "WAVE 0");
    setText("wave-sub", "preview");
  }

  function applyResultMetrics(result) {
    if (!result || !result.simulation) return;
    const s = result.simulation;
    const obj = result.objectives || {};
    setText("m-f1", finite(obj.f1) ? fmtNum(obj.f1, 2) : "—");
    setText("m-exposure", finite(obj.exposure) ? fmtNum(obj.exposure, 3) : "—");
    setText("m-f2", finite(obj.f2) ? fmtNum(obj.f2, 3) : "—");
    setText("m-hp", s.base_hp_final != null ? String(s.base_hp_final) : "—");
    setText("m-spawned", s.spawned != null ? String(s.spawned) : "—");
    setText("m-killed", s.killed != null ? String(s.killed) : "—");
    setText("m-leaked", s.leaked != null ? String(s.leaked) : "—");
    setText("m-end", s.end_reason || "—");
  }

  /* ------------------------------------------------------------------ */
  /* Population grid                                                    */
  /* ------------------------------------------------------------------ */

  function renderPopulation(pop) {
    const host = $("population-grid");
    host.innerHTML = "";
    if (!pop || !pop.length) return;
    const maxF1 = Math.max(1, Math.max.apply(null, pop.map(function (i) { return finite(i.f1) ? i.f1 : 0; })));
    const maxE = Math.max(1, Math.max.apply(null, pop.map(function (i) {
      return finite(i.exposure) ? i.exposure : (finite(i.f2) ? -i.f2 : 0);
    })));
    for (let i = 0; i < pop.length; i++) {
      const ind = pop[i];
      const exp = ind.exposure != null ? ind.exposure : (finite(ind.f2) ? -ind.f2 : null);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pop-card" +
        (state.selected && state.selected.evalIndex === ind.evalIndex ? " sel" : "") +
        (ind.feasible ? "" : " infeasible");
      const f1w = finite(ind.f1) ? clamp(ind.f1 / maxF1, 0, 1) : 0;
      const ew = exp != null ? clamp(exp / maxE, 0, 1) : 0;
      btn.innerHTML =
        "<span class='row1'><span>#" + ind.evalIndex + " · G" + ind.generation + "</span>" +
        "<span>" + (ind.feasible ? "ok" : "infeasible") + "</span></span>" +
        "<span class='obj'>f1 " + fmtNum(ind.f1, 2) + " · E " + fmtNum(exp, 2) + "</span>" +
        "<span class='mini'><i style='width:" + (f1w * 100).toFixed(1) + "%;background:#e0a94d'></i></span>" +
        "<span class='mini'><i style='width:" + (ew * 100).toFixed(1) + "%;background:#3fa9d8'></i></span>";
      btn.addEventListener("click", function () {
        selectIndividual(ind, true);
        toast("Selected evaluation #" + ind.evalIndex + " — press Deploy selected to watch it.");
      });
      host.appendChild(btn);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Objective-space plot                                               */
  /* ------------------------------------------------------------------ */

  function drawPlot() {
    const gp = pctx;
    const w = plot.width, h = plot.height;
    gp.clearRect(0, 0, w, h);
    gp.fillStyle = "#0b141b";
    gp.fillRect(0, 0, w, h);

    const padL = 40, padR = 12, padT = 12, padB = 28;
    const pw = w - padL - padR;
    const ph = h - padT - padB;

    const pop = state.session ? state.session.population : (state.record ? state.record.population : []);
    const archive = state.session ? state.session.archive.items : [];
    const pts = [];
    pop.forEach(function (ind) {
      if (!finite(ind.f1) || !finite(ind.f2)) return;
      pts.push([ind.f1, -ind.f2, ind]);
    });
    const frontPts = [];
    archive.forEach(function (ind) {
      if (!finite(ind.f1) || !finite(ind.f2)) return;
      frontPts.push([ind.f1, -ind.f2, ind]);
    });

    const all = pts.concat(frontPts);
    let maxX = 60, maxY = 6;
    all.forEach(function (p) {
      maxX = Math.max(maxX, p[0]);
      maxY = Math.max(maxY, p[1]);
    });
    maxX *= 1.12;
    maxY *= 1.16;

    function sx(v) { return padL + (v / maxX) * pw; }
    function sy(v) { return padT + ph - (v / maxY) * ph; }

    // grid
    gp.strokeStyle = "rgba(120,150,175,.14)";
    gp.fillStyle = "rgba(143,162,180,.8)";
    gp.lineWidth = 1;
    gp.font = "9px Segoe UI, sans-serif";
    gp.textAlign = "right";
    gp.textBaseline = "middle";
    for (let i = 0; i <= 4; i++) {
      const y = padT + ph * (i / 4);
      gp.beginPath(); gp.moveTo(padL, y); gp.lineTo(w - padR, y); gp.stroke();
      gp.fillText((maxY * (1 - i / 4)).toFixed(1), padL - 6, y);
    }
    gp.textAlign = "center";
    gp.textBaseline = "top";
    for (let i = 0; i <= 4; i++) {
      const x = padL + pw * (i / 4);
      gp.beginPath(); gp.moveTo(x, padT); gp.lineTo(x, padT + ph); gp.stroke();
      gp.fillText((maxX * i / 4).toFixed(0), x, padT + ph + 6);
    }
    gp.fillStyle = "rgba(143,162,180,.9)";
    gp.textAlign = "center";
    gp.fillText("f1  (base-HP deviation)", padL + pw / 2, h - 9);
    gp.save();
    gp.translate(11, padT + ph / 2);
    gp.rotate(-Math.PI / 2);
    gp.fillText("exposure E", 0, 0);
    gp.restore();

    // axis border
    gp.strokeStyle = "rgba(120,150,175,.35)";
    gp.strokeRect(padL, padT, pw, ph);

    // archive front line
    const sorted = frontPts.slice().sort(function (a, b) { return a[0] - b[0]; });
    if (sorted.length > 1) {
      gp.strokeStyle = "rgba(255,200,87,.65)";
      gp.lineWidth = 2;
      gp.beginPath();
      gp.moveTo(sx(sorted[0][0]), sy(sorted[0][1]));
      for (let i = 1; i < sorted.length; i++) gp.lineTo(sx(sorted[i][0]), sy(sorted[i][1]));
      gp.stroke();
    }

    state.plotPoints = [];

    // population dots
    pts.forEach(function (p) {
      const x = sx(p[0]), y = sy(p[1]);
      gp.beginPath();
      gp.arc(x, y, 3.2, 0, Math.PI * 2);
      gp.fillStyle = "rgba(111,149,174,.85)";
      gp.fill();
      state.plotPoints.push({ x: x, y: y, ind: p[2] });
    });

    // archive dots
    frontPts.forEach(function (p) {
      const x = sx(p[0]), y = sy(p[1]);
      gp.beginPath();
      gp.arc(x, y, 3.4, 0, Math.PI * 2);
      gp.fillStyle = COLORS.front;
      gp.fill();
      state.plotPoints.push({ x: x, y: y, ind: p[2] });
    });

    // selected ring
    if (state.selected && finite(state.selected.f1) && finite(state.selected.f2)) {
      const x = sx(state.selected.f1);
      const y = sy(-state.selected.f2);
      gp.beginPath();
      gp.arc(x, y, 6.5, 0, Math.PI * 2);
      gp.strokeStyle = COLORS.sel;
      gp.lineWidth = 2;
      gp.stroke();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Sweep                                                              */
  /* ------------------------------------------------------------------ */

  const SWEEP_AXES = {
    crossover: function () {
      return [
        { label: "crossover 0.50", method: "hybrid", overrides: { crossover: 0.5 } },
        { label: "crossover 0.80", method: "hybrid", overrides: { crossover: 0.8 } },
        { label: "crossover 0.95", method: "hybrid", overrides: { crossover: 0.95 } }
      ];
    },
    aco: function () {
      return [
        { label: "α1 · β2 · ρ0.20", method: "hybrid", overrides: { acoAlpha: 1, acoBeta: 2, acoRho: 0.2 } },
        { label: "α1 · β3 · ρ0.10", method: "hybrid", overrides: { acoAlpha: 1, acoBeta: 3, acoRho: 0.1 } },
        { label: "α2 · β2 · ρ0.40", method: "hybrid", overrides: { acoAlpha: 2, acoBeta: 2, acoRho: 0.4 } }
      ];
    },
    population: function () {
      return [
        { label: "μ 15", method: "hybrid", overrides: { population: 15 } },
        { label: "μ 30", method: "hybrid", overrides: { population: 30 } },
        { label: "μ 60", method: "hybrid", overrides: { population: 60 } }
      ];
    },
    mutation: function () {
      return [
        { label: "light mutation", method: "hybrid", overrides: { mutType: 0.05, mutCount: 0.05 } },
        { label: "default mutation", method: "hybrid", overrides: { mutType: 0.1, mutCount: 0.1 } },
        { label: "heavy mutation", method: "hybrid", overrides: { mutType: 0.2, mutCount: 0.25 } }
      ];
    }
  };

  function parseSeeds(text) {
    if (!String(text || "").trim()) return [42];
    const out = [];
    text.split(/[,;\s]+/).forEach(function (part) {
      const v = parseInt(part, 10);
      if (Number.isFinite(v) && v >= 0 && out.indexOf(v) < 0) out.push(v);
    });
    return out.length ? out.slice(0, 6) : [1];
  }

  async function runSweepUI() {
    if (state.sweeping) return;
    if (!state.session || !state.session.done) {
      // The sweep is independent, but spending the visible run first keeps the
      // user's mental model simple.
      log("Note: sweep uses its own fresh sessions; the visible run is untouched.");
    }
    const axis = $("sweep-axis").value;
    const seeds = parseSeeds($("sweep-seeds").value);
    const budget = Math.floor(clamp(parseFloat($("sweep-budget").value) || 1530, 40, 5000));
    const specs = SWEEP_AXES[axis]();
    const base = readParams();
    base.evaluations = budget;
    state.sweeping = true;
    $("btn-sweep").disabled = true;
    setText("sweep-progress", "0 / " + (specs.length * seeds.length) + " runs");
    $("sweep-results").innerHTML = "";
    try {
      const out = await evo.runSweep(config, specs, seeds, base, function (p) {
        setText("sweep-progress", p.done + " / " + p.total + " runs · " + p.label + " · seed " + p.seed);
      });
      renderSweepTable(out.summary, budget, seeds.length);
      setText("sweep-progress", "done · " + out.summary.length + " configurations · " + seeds.length + " seed(s)");
      log("Sweep done: " + axis + ", " + seeds.length + " seeds, budget " + budget + ".");
    } catch (err) {
      setText("sweep-progress", "failed: " + err.message);
      log("Sweep failed: " + err.message);
    } finally {
      state.sweeping = false;
      $("btn-sweep").disabled = false;
    }
  }

  function renderSweepTable(summary, budget, nSeeds) {
    const rows = summary.slice().sort(function (a, b) {
      return (b.hypervolumeMean || -Infinity) - (a.hypervolumeMean || -Infinity);
    });
    let html = "<table><thead><tr><th>config</th><th>HV</th><th>IGD</th><th>GD</th><th>front</th><th>best f1</th></tr></thead><tbody>";
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      html += "<tr class='" + (i === 0 ? "best" : "") + "'>" +
        "<td>" + esc(r.label) + "</td>" +
        "<td>" + fmtNum(r.hypervolumeMean, 0) + " ± " + fmtNum(r.hypervolumeStd, 0) + "</td>" +
        "<td>" + fmtNum(r.igdMean, 2) + "</td>" +
        "<td>" + fmtNum(r.gdMean, 2) + "</td>" +
        "<td>" + fmtNum(r.frontSizeMean, 1) + "</td>" +
        "<td>" + fmtNum(r.bestF1Mean, 1) + "</td>" +
        "</tr>";
    }
    html += "</tbody></table>";
    html += "<p class='note'>" + nSeeds + " seed(s) · budget " + budget +
      " evaluations · browser pilot only (not the formal A–D protocol).</p>";
    $("sweep-results").innerHTML = html;
  }

  /* ------------------------------------------------------------------ */
  /* Canvas interaction                                                 */
  /* ------------------------------------------------------------------ */

  function canvasCell(evt) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = Math.floor(((evt.clientX - rect.left) * scaleX) / CELL);
    const y = Math.floor(((evt.clientY - rect.top) * scaleY) / CELL);
    if (x < 0 || x >= W || y < 0 || y >= H) return null;
    return [x, y];
  }

  canvas.addEventListener("mousemove", function (evt) {
    state.hoverCell = canvasCell(evt);
  });
  canvas.addEventListener("mouseleave", function () { state.hoverCell = null; });
  canvas.addEventListener("click", function (evt) {
    const cell = canvasCell(evt);
    if (!cell) return;
    const t = towerByCell[cell[0] + "," + cell[1]];
    if (t) {
      const s = config.towers.types[t.type];
      const msg = t.id + " · " + t.type + " at " + fmtCell(t.cell) +
        " · dmg " + s.damage + ", range " + s.range + ", rate " + s.fire_rate +
        (s.kind === "splash" ? ", splash " + s.splash_radius : "");
      toast(msg);
      log("Tower " + msg);
    } else {
      toast("Cell " + fmtCell(cell) + " — use the lab to change the generated path.");
    }
  });

  plot.addEventListener("click", function (evt) {
    const rect = plot.getBoundingClientRect();
    const x = (evt.clientX - rect.left) * plot.width / rect.width;
    const y = (evt.clientY - rect.top) * plot.height / rect.height;
    let best = null;
    let bestD = 64;
    state.plotPoints.forEach(function (p) {
      const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
      if (d < bestD) { bestD = d; best = p; }
    });
    if (best) {
      selectIndividual(best.ind, true);
      toast("Selected evaluation #" + best.ind.evalIndex + " from the objective plot.");
    }
  });

  /* ------------------------------------------------------------------ */
  /* Wiring                                                             */
  /* ------------------------------------------------------------------ */

  function setText(id, value) {
    const el = $(id);
    if (el) el.textContent = String(value);
  }

  $("btn-newrun").addEventListener("click", newRun);
  $("btn-run").addEventListener("click", startEvolution);
  $("btn-run2").addEventListener("click", startEvolution);
  $("btn-pause").addEventListener("click", function () {
    stopEvolution();
    log("Evolution paused at generation " + (state.session ? state.session.generation : 0) + ".");
  });
  $("btn-step").addEventListener("click", function () {
    stopEvolution();
    stepGeneration();
  });
  $("btn-step2").addEventListener("click", function () {
    stopEvolution();
    stepGeneration();
  });
  $("btn-reset").addEventListener("click", newRun);

  $("btn-play").addEventListener("click", deploySelected);
  $("btn-stop").addEventListener("click", function () { stopPlayback(false); });
  $("speed").addEventListener("input", function (e) {
    state.speed = Number(e.target.value);
    $("speed-label").textContent = state.speed + "×";
  });
  $("chk-ranges").addEventListener("change", function (e) { state.showRanges = e.target.checked; });
  $("chk-grid").addEventListener("change", function (e) {
    state.showGrid = e.target.checked;
    terrainKey = "";
    buildTerrain(state.selected ? state.selected.path : null);
  });
  $("chk-labels").addEventListener("change", function (e) { state.showLabels = e.target.checked; });
  $("chk-waypoints").addEventListener("change", function (e) { state.showWaypoints = e.target.checked; });

  $("btn-sweep").addEventListener("click", runSweepUI);

  // Changing structural parameters requires a fresh run; override parameters
  // apply to the next run too.  This is explicit rather than silently mixing.
  ["p-method", "p-seed", "p-population", "p-evaluations", "p-archive",
    "p-alpha", "p-beta", "p-rho", "p-q", "p-crossover", "p-muttype", "p-mutcount"
  ].forEach(function (id) {
    $(id).addEventListener("change", function () {
      if (state.session && !state.session.done) {
        setChip("chip-state", "params changed · reset", "warn");
      }
    });
  });

  window.addEventListener("keydown", function (e) {
    if (e.key === "Escape") stopPlayback(false);
    if (e.key === " " && e.target === document.body) {
      e.preventDefault();
      if (state.running) stopEvolution(); else startEvolution();
    }
  });

  /* ------------------------------------------------------------------ */
  /* Boot                                                               */
  /* ------------------------------------------------------------------ */

  buildTerrain(null);
  setBaseHp(BASE_HP);
  drawPlot();
  requestAnimationFrame(loop);
  log("Prototype ready — grid " + W + "×" + H + ", " + config.towers.layout.length +
    " towers, " + methodLabel("hybrid") + ".",
  );
  log("Evolution operators mirror engine/td_levelgen; browser RNG is mulberry32 (seeded, not Python-bit-identical).");
  newRun();
})();
