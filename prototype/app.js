/*
 * Prototype UI: grid + path editor + wave editor + simulation playback.
 * Rendering and rules are backed by TDSim (sim-core.js), which mirrors the
 * Python engine for parity.  The frozen config comes from config.js.
 */
(function () {
  "use strict";

  const config = JSON.parse(JSON.stringify(window.FROZEN_CONFIG));
  const sim = window.TDSim;
  const W = Number(config.environment.grid.width);
  const H = Number(config.environment.grid.height);
  const SPAWN = config.environment.spawn.map(Number);
  const BASE = config.environment.base.map(Number);
  const REGION = Number(config.environment.region.size);

  const canvas = document.getElementById("board");
  const ctx = canvas.getContext("2d");
  const CELL = canvas.width / W;

  const state = {
    path: [],
    waves: defaultWaves(),
    mode: "edit",
    showRanges: true,
    showGrid: true,
    trace: null,
    frame: 0,
    playing: false,
    speed: 4,
    acc: 0,
    lastTs: 0,
    rafId: 0,
    result: null,
    hover: null
  };

  const towerSet = new Set(
    config.towers.layout.map(function (t) { return t.cell[0] + "," + t.cell[1]; })
  );
  const towerByCell = {};
  config.towers.layout.forEach(function (t) {
    towerByCell[t.cell[0] + "," + t.cell[1]] = t;
  });

  const TOWER_COLOR = { basic: "#64b5f6", sniper: "#ba68c8", splash: "#ff8a65" };
  const ENEMY_COLOR = { B: "#8ecbff", F: "#ffe066", T: "#c792ea" };

  /* ------------------------------------------------------------------ */
  /* Setup                                                              */
  /* ------------------------------------------------------------------ */

  function defaultWaves() {
    const rows = [
      [["B", 5], ["B", 0], ["B", 0]],
      [["B", 6], ["F", 3], ["B", 0]],
      [["F", 5], ["B", 5], ["T", 2]],
      [["B", 8], ["F", 6], ["T", 2]],
      [["F", 8], ["B", 8], ["T", 3]]
    ];
    return rows.map(function (row) {
      return row.map(function (b) { return { type: b[0], count: b[1] }; });
    });
  }

  function canonicalPath() {
    return new sim.PathSpace(config, Math.random).canonicalPath();
  }

  function randomPath() {
    return new sim.PathSpace(config, Math.random).randomPath();
  }

  /* ------------------------------------------------------------------ */
  /* Geometry helpers                                                   */
  /* ------------------------------------------------------------------ */

  function toPx(v) { return (Number(v) + 0.5) * CELL; }
  function fmt(c) { return "(" + c[0] + ", " + c[1] + ")"; }

  function partialErrors(p) {
    const errs = [];
    if (!p || p.length < 1) return ["empty path"];
    for (let i = 0; i < p.length; i++) {
      const x = p[i][0], y = p[i][1];
      if (x < 0 || x >= W || y < 0 || y >= H) { errs.push("waypoint out of bounds " + fmt(p[i])); }
      if (towerSet.has(x + "," + y)) { errs.push("waypoint on tower cell " + fmt(p[i])); }
      if (i + 1 < p.length) {
        const dx = p[i + 1][0] - x, dy = p[i + 1][1] - y;
        if (dx !== 0 && dy !== 0) { errs.push("diagonal segment " + fmt(p[i]) + "->" + fmt(p[i + 1])); break; }
      }
    }
    for (let i = 0; i + 1 < p.length; i++) {
      if (p[i + 1][0] < p[i][0]) { errs.push("path must move east (x non-decreasing)"); break; }
    }
    try {
      const all = sim.pathCells(p);
      const seen = new Set();
      for (let i = 0; i < all.length; i++) {
        const key = all[i][0] + "," + all[i][1];
        if (i > 0 && seen.has(key)) { errs.push("path overlaps itself at " + fmt(all[i])); break; }
        seen.add(key);
        if (towerSet.has(key)) { errs.push("path crosses tower cell " + fmt(all[i])); break; }
      }
    } catch (e) {
      errs.push("invalid geometry");
    }
    return errs;
  }

  function pathComplete() {
    if (!state.path.length) return false;
    const last = state.path[state.path.length - 1];
    if (last[0] !== BASE[0] || last[1] !== BASE[1]) return false;
    const v = sim.validatePath(state.path, config, true);
    return v.ok;
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                          */
  /* ------------------------------------------------------------------ */

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Cells
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? "#1b252f" : "#18212a";
        ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
      }
    }

    // Grid lines
    if (state.showGrid) {
      ctx.strokeStyle = "#243441";
      ctx.lineWidth = 1;
      for (let i = 0; i <= W; i++) {
        ctx.beginPath();
        ctx.moveTo(i * CELL, 0);
        ctx.lineTo(i * CELL, canvas.height);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i * CELL);
        ctx.lineTo(canvas.width, i * CELL);
        ctx.stroke();
      }
    }

    // Region borders (3x3 macro regions)
    ctx.strokeStyle = "#3a4d5f";
    ctx.lineWidth = 2;
    for (let i = 0; i <= W; i += REGION) {
      ctx.beginPath();
      ctx.moveTo(i * CELL, 0);
      ctx.lineTo(i * CELL, canvas.height);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * CELL);
      ctx.lineTo(canvas.width, i * CELL);
      ctx.stroke();
    }

    // Tower ranges
    if (state.showRanges) {
      config.towers.layout.forEach(function (t) {
        const stats = config.towers.types[t.type];
        ctx.beginPath();
        ctx.arc(toPx(t.cell[0]), toPx(t.cell[1]), Number(stats.range) * CELL, 0, Math.PI * 2);
        ctx.fillStyle = hexA(TOWER_COLOR[t.type] || "#888", 0.10);
        ctx.fill();
        ctx.strokeStyle = hexA(TOWER_COLOR[t.type] || "#888", 0.35);
        ctx.lineWidth = 1;
        ctx.stroke();
      });
    }

    // Path
    if (state.path.length > 1) {
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = Math.max(6, CELL * 0.18);
      ctx.beginPath();
      ctx.moveTo(toPx(state.path[0][0]), toPx(state.path[0][1]));
      for (let i = 1; i < state.path.length; i++) {
        ctx.lineTo(toPx(state.path[i][0]), toPx(state.path[i][1]));
      }
      ctx.stroke();
      ctx.strokeStyle = "#7a5c12";
      ctx.lineWidth = Math.max(1, CELL * 0.03);
      ctx.stroke();
    }

    // Waypoints
    state.path.forEach(function (c, i) {
      const isStart = i === 0;
      const isEnd = i === state.path.length - 1;
      ctx.beginPath();
      ctx.arc(toPx(c[0]), toPx(c[1]), CELL * 0.13, 0, Math.PI * 2);
      ctx.fillStyle = isStart ? "#57d68d" : isEnd ? "#f06292" : "#ffd166";
      ctx.fill();
      ctx.strokeStyle = "#0f1419";
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    // Towers
    config.towers.layout.forEach(function (t) {
      const cx = t.cell[0] * CELL, cy = t.cell[1] * CELL;
      const pad = CELL * 0.16;
      roundRect(cx + pad, cy + pad, CELL - pad * 2, CELL - pad * 2, CELL * 0.18);
      ctx.fillStyle = TOWER_COLOR[t.type] || "#888";
      ctx.fill();
      ctx.fillStyle = "#0f1419";
      ctx.font = "bold " + Math.round(CELL * 0.34) + "px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(t.type[0].toUpperCase(), cx + CELL / 2, cy + CELL / 2 + 1);
    });

    // Spawn / Base markers
    drawMarker(SPAWN, "#57d68d", "S");
    drawMarker(BASE, "#f06292", "B");

    // Hover highlight (edit mode)
    if (state.mode === "edit" && state.hover) {
      ctx.strokeStyle = "#4fc3f7";
      ctx.lineWidth = 2;
      ctx.strokeRect(state.hover[0] * CELL + 1, state.hover[1] * CELL + 1, CELL - 2, CELL - 2);
    }

    // Enemies (animation)
    const frame = currentFrame();
    if (frame) {
      frame.enemies.forEach(function (e) {
        const x = toPx(e[0]), y = toPx(e[1]);
        ctx.beginPath();
        ctx.arc(x, y, CELL * 0.12, 0, Math.PI * 2);
        ctx.fillStyle = ENEMY_COLOR[e[2]] || "#fff";
        ctx.fill();
        ctx.strokeStyle = "#0f1419";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });
    }
  }

  function drawMarker(cell, color, letter) {
    const x = toPx(cell[0]), y = toPx(cell[1]);
    ctx.beginPath();
    ctx.arc(x, y, CELL * 0.20, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = "#0f1419";
    ctx.font = "bold " + Math.round(CELL * 0.28) + "px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(letter, x, y + 1);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return "rgba(" + r + "," + g + "," + b + "," + a + ")";
  }

  function currentFrame() {
    if (!state.trace || !state.trace.length) return null;
    return state.trace[Math.min(state.frame, state.trace.length - 1)];
  }

  /* ------------------------------------------------------------------ */
  /* Path editing                                                       */
  /* ------------------------------------------------------------------ */

  function appendWaypoint(cell) {
    if (pathComplete()) { log("Path already reaches the Base. Undo or clear to edit."); return; }
    const last = state.path.length ? state.path[state.path.length - 1] : SPAWN;
    if (cell[0] === last[0] && cell[1] === last[1]) return;
    if (cell[0] < last[0]) { log("Rejected: path must move east (x non-decreasing)."); return; }

    const candidate = state.path.length ? state.path.slice() : [SPAWN.slice()];
    if (cell[0] !== last[0]) {
      const elbow = [cell[0], last[1]];
      if (elbow[0] !== last[0] || elbow[1] !== last[1]) candidate.push(elbow);
    }
    candidate.push([cell[0], cell[1]]);
    const cleaned = dedupe(candidate);
    const errs = partialErrors(cleaned);
    if (errs.length) { log("Rejected: " + errs[0]); return; }
    state.path = cleaned;
    resetPlayback();
    refreshPath();
    draw();
  }

  function dedupe(p) {
    const out = [];
    p.forEach(function (c) {
      const last = out[out.length - 1];
      if (!last || last[0] !== c[0] || last[1] !== c[1]) out.push([c[0], c[1]]);
    });
    return out;
  }

  function undoWaypoint() {
    if (state.path.length > 1) {
      state.path.pop();
      resetPlayback();
      refreshPath();
      draw();
    }
  }

  function clearPath() {
    state.path = [SPAWN.slice()];
    resetPlayback();
    refreshPath();
    draw();
  }

  function setPath(p, label) {
    state.path = p.map(function (c) { return [Number(c[0]), Number(c[1])]; });
    resetPlayback();
    refreshPath();
    draw();
    if (label) log(label);
  }

  /* ------------------------------------------------------------------ */
  /* Wave editor                                                        */
  /* ------------------------------------------------------------------ */

  function buildWaveEditor() {
    const host = document.getElementById("wave-editor");
    host.innerHTML = "";
    const head = document.createElement("div");
    head.className = "wave-head";
    head.innerHTML = "<span>Wave</span><span>Slot 1</span><span>Slot 2</span><span>Slot 3</span>";
    host.appendChild(head);
    for (let wi = 0; wi < 5; wi++) {
      const row = document.createElement("div");
      row.className = "wave-row";
      const label = document.createElement("span");
      label.className = "wave-label";
      label.textContent = "W" + (wi + 1);
      row.appendChild(label);
      for (let bi = 0; bi < 3; bi++) {
        const slot = document.createElement("div");
        slot.className = "slot";
        const select = document.createElement("select");
        ["B", "F", "T"].forEach(function (t) {
          const opt = document.createElement("option");
          opt.value = t;
          opt.textContent = t;
          select.appendChild(opt);
        });
        select.value = state.waves[wi][bi].type;
        const num = document.createElement("input");
        num.type = "number";
        num.min = "0";
        num.max = "10";
        num.value = String(state.waves[wi][bi].count);
        select.addEventListener("change", function () {
          state.waves[wi][bi].type = select.value;
          invalidateResult();
        });
        num.addEventListener("change", function () {
          let v = parseInt(num.value, 10);
          if (!Number.isFinite(v)) v = 0;
          v = Math.max(0, Math.min(10, v));
          num.value = String(v);
          state.waves[wi][bi].count = v;
          invalidateResult();
        });
        slot.appendChild(select);
        slot.appendChild(num);
        row.appendChild(slot);
      }
      host.appendChild(row);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Side panels                                                        */
  /* ------------------------------------------------------------------ */

  function refreshPath() {
    const host = document.getElementById("path-waypoints");
    host.innerHTML = "";
    state.path.forEach(function (c, i) {
      const el = document.createElement("span");
      el.className = "wp" + (i === 0 ? " start" : i === state.path.length - 1 ? " end" : "");
      el.textContent = fmt(c);
      host.appendChild(el);
    });
    const status = document.getElementById("path-status");
    const errs = state.path.length > 1 ? partialErrors(state.path) : ["path has only the spawn point"];
    if (pathComplete()) {
      status.className = "status ok";
      status.textContent = "Valid complete path: " + state.path.length + " waypoints (" +
        (state.path.length - 2) + " internal).";
      document.getElementById("path-hint").textContent = "Path is complete. Simulate or edit waves.";
    } else {
      status.className = "status bad";
      status.textContent = errs.length ? errs[0] : "Path is incomplete — click the Base (14, 7) to finish.";
      document.getElementById("path-hint").textContent =
        state.path.length <= 1
          ? "Click cells to build the path east from Spawn (0,7) toward Base (14,7)."
          : "Keep adding waypoints east; finish at Base (14,7).";
    }
  }

  function buildTowerList() {
    const host = document.getElementById("tower-list");
    host.innerHTML = "";
    config.towers.layout.forEach(function (t) {
      const stats = config.towers.types[t.type];
      const el = document.createElement("div");
      el.className = "tower-item";
      el.innerHTML =
        '<span class="swatch" style="background:' + TOWER_COLOR[t.type] + '"></span>' +
        '<span>' + t.type + ' <span class="cell">(' + t.cell[0] + "," + t.cell[1] + ')</span></span>' +
        '<span class="stat">dmg ' + stats.damage + '</span>' +
        '<span class="stat">r ' + stats.range + '</span>';
      host.appendChild(el);
    });
  }

  function updateMetrics(result) {
    const obj = result && result.objectives;
    const s = result && result.simulation;
    setText("m-hp", s ? s.base_hp_final : "—");
    setText("m-exposure", obj && obj.exposure != null ? obj.exposure.toFixed(3) : "—");
    setText("m-f1", obj && Number.isFinite(obj.f1) ? obj.f1.toFixed(2) : "—");
    setText("m-f2", obj && Number.isFinite(obj.f2) ? obj.f2.toFixed(3) : "—");
    setText("m-spawned", s ? s.spawned : "—");
    setText("m-killed", s ? s.killed : "—");
    setText("m-leaked", s ? s.leaked : "—");
    setText("m-end", s ? s.end_reason : "—");
  }

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(value);
  }

  function invalidateResult() {
    state.result = null;
    state.trace = null;
    updateMetrics(null);
    draw();
  }

  function log(msg) {
    const el = document.getElementById("log");
    const line = document.createElement("div");
    line.textContent = "• " + msg;
    el.appendChild(line);
    el.scrollTop = el.scrollHeight;
  }

  /* ------------------------------------------------------------------ */
  /* Simulation + playback                                              */
  /* ------------------------------------------------------------------ */

  function runSimulation() {
    stopAnimation();
    const v = sim.validatePath(state.path, config, true);
    if (!v.ok) {
      log("Cannot simulate: " + v.errors[0]);
      updateMetrics(null);
      return;
    }
    const result = sim.evaluate(state.path, state.waves, config, { record_trace: true });
    state.result = result;
    state.trace = result.simulation.trace || [];
    state.frame = 0;
    state.result = result;
    updateMetrics(result);
    log("Simulated: f1=" + result.objectives.f1.toFixed(2) +
      " f2=" + result.objectives.f2.toFixed(3) +
      " HP=" + result.simulation.base_hp_final +
      " spawned=" + result.simulation.spawned +
      " killed=" + result.simulation.killed +
      " leaked=" + result.simulation.leaked +
      " (" + result.simulation.end_reason + ")");
    startAnimation();
  }

  function startAnimation() {
    if (!state.trace || !state.trace.length) { draw(); return; }
    state.playing = true;
    state.frame = 0;
    state.acc = 0;
    state.lastTs = 0;
    document.getElementById("btn-stop").disabled = false;
    state.rafId = requestAnimationFrame(tick);
  }

  function stopAnimation() {
    state.playing = false;
    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.rafId = 0;
    document.getElementById("btn-stop").disabled = true;
  }

  function tick(ts) {
    if (!state.playing) return;
    if (!state.lastTs) state.lastTs = ts;
    const elapsed = ts - state.lastTs;
    state.lastTs = ts;
    const framesPerSec = 5 * state.speed;
    state.acc += (elapsed / 1000) * framesPerSec;
    const step = Math.floor(state.acc);
    if (step > 0) {
      state.acc -= step;
      state.frame = Math.min(state.trace.length - 1, state.frame + step);
    }
    const frame = currentFrame();
    if (frame) setText("m-hp", frame.base_hp);
    draw();
    if (state.frame >= state.trace.length - 1) {
      state.playing = false;
      document.getElementById("btn-stop").disabled = true;
      updateMetrics(state.result);
      return;
    }
    state.rafId = requestAnimationFrame(tick);
  }

  function resetPlayback() {
    stopAnimation();
    state.trace = null;
    state.frame = 0;
  }

  /* ------------------------------------------------------------------ */
  /* Import / export                                                    */
  /* ------------------------------------------------------------------ */

  function exportLevel() {
    const payload = {
      type: "td-level",
      schema_version: setupVersion(),
      config_fingerprint: fingerprint(config),
      path: state.path.map(function (c) { return [c[0], c[1]]; }),
      waves: state.waves.map(function (wave) {
        return wave.map(function (b) { return { type: b.type, count: b.count }; });
      }),
      result: state.result ? {
        objectives: state.result.objectives,
        simulation: {
          base_hp_final: state.result.simulation.base_hp_final,
          spawned: state.result.simulation.spawned,
          killed: state.result.simulation.killed,
          leaked: state.result.simulation.leaked,
          end_reason: state.result.simulation.end_reason,
          exposure: state.result.objectives.exposure
        }
      } : null
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "td-level.json";
    a.click();
    URL.revokeObjectURL(url);
    log("Exported level JSON.");
  }

  function importLevel(file) {
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const data = JSON.parse(String(reader.result));
        if (Array.isArray(data.path)) {
          setPath(data.path, "Imported path (" + data.path.length + " waypoints).");
        }
        if (Array.isArray(data.waves)) {
          for (let wi = 0; wi < 5; wi++) {
            for (let bi = 0; bi < 3; bi++) {
              const b = data.waves[wi] && data.waves[wi][bi];
              if (b && typeof b.type === "string" && Number.isFinite(Number(b.count))) {
                state.waves[wi][bi] = { type: b.type, count: Math.max(0, Math.min(10, Number(b.count))) };
              }
            }
          }
          buildWaveEditor();
          invalidateResult();
        }
        log("Imported level JSON.");
      } catch (e) {
        log("Import failed: " + e.message);
      }
    };
    reader.readAsText(file);
  }

  function setupVersion() { return "1.0.0"; }

  function fingerprint(obj) {
    // Lightweight non-cryptographic fingerprint for display/export only.
    const s = JSON.stringify(obj, Object.keys(obj).sort());
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(16);
  }

  /* ------------------------------------------------------------------ */
  /* Events                                                             */
  /* ------------------------------------------------------------------ */

  function canvasCell(evt) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const px = (evt.clientX - rect.left) * scaleX;
    const py = (evt.clientY - rect.top) * scaleY;
    const x = Math.floor(px / CELL);
    const y = Math.floor(py / CELL);
    if (x < 0 || x >= W || y < 0 || y >= H) return null;
    return [x, y];
  }

  canvas.addEventListener("mousemove", function (evt) {
    state.hover = canvasCell(evt);
    if (state.mode === "edit") draw();
  });
  canvas.addEventListener("mouseleave", function () {
    state.hover = null;
    draw();
  });
  canvas.addEventListener("click", function (evt) {
    const cell = canvasCell(evt);
    if (!cell) return;
    if (state.mode === "edit") {
      appendWaypoint(cell);
    } else {
      const t = towerByCell[cell[0] + "," + cell[1]];
      if (t) {
        const s = config.towers.types[t.type];
        log("Tower " + t.id + " (" + t.type + ") at " + fmt(t.cell) +
          " — dmg " + s.damage + ", range " + s.range + ", rate " + s.fire_rate +
          (s.kind === "splash" ? ", splash " + s.splash_radius : ""));
      } else {
        log("No tower at " + fmt(cell) + ".");
      }
    }
  });

  document.getElementById("mode-edit").addEventListener("click", function () {
    state.mode = "edit";
    setActive("mode-edit");
    refreshPath();
    draw();
  });
  document.getElementById("mode-inspect").addEventListener("click", function () {
    state.mode = "inspect";
    setActive("mode-inspect");
    draw();
  });
  function setActive(id) {
    ["mode-edit", "mode-inspect"].forEach(function (x) {
      document.getElementById(x).classList.toggle("active", x === id);
    });
  }

  document.getElementById("btn-undo").addEventListener("click", undoWaypoint);
  document.getElementById("btn-clear").addEventListener("click", clearPath);
  document.getElementById("btn-canonical").addEventListener("click", function () {
    setPath(canonicalPath(), "Loaded canonical feasible path.");
  });
  const btnRandom = document.getElementById("btn-random");
  if (btnRandom) {
    btnRandom.addEventListener("click", function () {
      setPath(randomPath(), "Loaded random feasible path.");
    });
  }
  document.getElementById("chk-ranges").addEventListener("change", function (e) {
    state.showRanges = e.target.checked;
    draw();
  });
  document.getElementById("chk-grid").addEventListener("change", function (e) {
    state.showGrid = e.target.checked;
    draw();
  });
  document.getElementById("btn-simulate").addEventListener("click", runSimulation);
  document.getElementById("btn-stop").addEventListener("click", function () {
    stopAnimation();
    updateMetrics(state.result);
    draw();
  });
  document.getElementById("speed").addEventListener("input", function (e) {
    state.speed = Number(e.target.value);
    document.getElementById("speed-label").textContent = state.speed + "×";
  });
  document.getElementById("btn-export").addEventListener("click", exportLevel);
  document.getElementById("btn-import").addEventListener("click", function () {
    document.getElementById("file-input").click();
  });
  document.getElementById("file-input").addEventListener("change", function (e) {
    const f = e.target.files && e.target.files[0];
    if (f) importLevel(f);
    e.target.value = "";
  });

  window.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { stopAnimation(); }
  });

  /* ------------------------------------------------------------------ */
  /* Boot                                                               */
  /* ------------------------------------------------------------------ */

  buildTowerList();
  buildWaveEditor();
  state.path = canonicalPath();
  refreshPath();
  updateMetrics(null);
  draw();
  log("Prototype ready. Frozen config " + fingerprint(config) + "; grid " + W + "×" + H + ".");
  log("Use Build path to click waypoints east from Spawn (0,7); finish at Base (14,7).");
})();
