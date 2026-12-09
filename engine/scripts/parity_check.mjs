/*
 * Python/HTML parity check.
 *
 * Runs the browser simulator core (prototype/sim-core.js) against the exact
 * cases and expected outputs produced by
 * engine/scripts/generate_parity_data.py and reports any divergence.
 *
 * Usage: node engine/scripts/parity_check.mjs
 */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const require = createRequire(import.meta.url);

const sim = require(join(root, "prototype", "sim-core.js"));

const cases = JSON.parse(
  readFileSync(join(root, "engine", "tests", "reference_cases.json"), "utf8")
).cases;
const expected = JSON.parse(
  readFileSync(join(root, "engine", "tests", "reference_expected.json"), "utf8")
).cases;

const ATOL = 1e-6;

function close(a, b) {
  if (a === b) return true;
  if (a === null || b === null || a === undefined || b === undefined) return a === b;
  if (typeof a === "number" && typeof b === "number") {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return a === b;
    return Math.abs(a - b) <= ATOL;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((v, i) => close(v, b[i]));
  }
  if (typeof a === "object" && typeof b === "object") {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    if (ka.length !== kb.length || ka.some((k, i) => k !== kb[i])) return false;
    return ka.every((k) => close(a[k], b[k]));
  }
  return false;
}

function collectDiffs(path, a, b, out) {
  if (close(a, b)) return;
  if (
    a && b && typeof a === "object" && typeof b === "object" &&
    !Array.isArray(a) && !Array.isArray(b)
  ) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) collectDiffs(path + "." + k, a[k], b[k], out);
    return;
  }
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
    for (let i = 0; i < a.length; i++) collectDiffs(path + "[" + i + "]", a[i], b[i], out);
    return;
  }
  out.push({ path, expected: b, actual: a });
}

function summarize(caseData) {
  const config = caseData.config;
  const path = caseData.path.map((c) => [Number(c[0]), Number(c[1])]);
  const waves = caseData.waves;
  const validation = sim.validatePath(path, config, false);
  const schedule = sim.buildSpawnSchedule(waves, config);
  const result = sim.evaluate(path, waves, config);
  const obj = result.objectives;
  const out = {
    validation: { ok: validation.ok, errors: validation.errors },
    schedule: schedule.map((e) => ({
      time: e.time,
      wave: e.wave,
      batch: e.batch,
      enemy_type: e.enemy_type,
    })),
    exposure: validation.ok ? sim.exposure(path, config) : null,
    objectives: {
      f1: obj.f1 === Infinity ? null : obj.f1,
      f2: obj.f2 === Infinity ? null : obj.f2,
      exposure: obj.exposure,
      base_hp_final: obj.base_hp_final,
    },
  };
  const s = result.simulation;
  if (s) {
    out.simulation = {
      feasible: s.feasible,
      base_hp_final: s.base_hp_final,
      spawned: s.spawned,
      killed: s.killed,
      leaked: s.leaked,
      alive_at_end: s.alive_at_end,
      unresolved: s.unresolved,
      timed_out: s.timed_out,
      duration: s.duration,
      end_reason: s.end_reason,
      total_damage: s.total_damage,
      path_length: s.path_length,
      internal_waypoints: s.internal_waypoints,
      waves_total: s.waves_total,
      per_type: s.per_type,
      tower_stats: s.tower_stats,
    };
  }
  return out;
}

let failures = 0;
const report = [];
for (const c of cases) {
  const want = expected[c.id];
  const got = summarize(c);
  const diffs = [];
  collectDiffs(c.id, got, want, diffs);
  const ok = diffs.length === 0;
  if (!ok) failures += 1;
  report.push({ id: c.id, ok, diffs });
  console.log(
    (ok ? "PASS" : "FAIL") + " " + c.id +
    (ok ? "" : "\n  " + diffs.slice(0, 8).map((d) => d.path + ": expected " + JSON.stringify(d.expected) + " got " + JSON.stringify(d.actual)).join("\n  "))
  );
}

const summary = {
  generated_by: "engine/scripts/parity_check.mjs",
  cases: report.length,
  passed: report.length - failures,
  failed: failures,
  tolerance: ATOL,
  results: report,
};
const outDir = join(root, "artifacts", "verification");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "parity-report.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");

console.log(`\n${summary.passed}/${summary.cases} parity cases passed (atol ${ATOL})`);
process.exit(failures === 0 ? 0 : 1);
