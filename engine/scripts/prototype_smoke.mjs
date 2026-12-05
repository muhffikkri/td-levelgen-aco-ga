/*
 * Headless smoke test for the prototype core.
 *
 * Exercises everything the browser uses except the DOM: config loading,
 * canonical/random feasible paths, validation, exposure and full simulation
 * with the prototype's default waves.
 *
 * Usage: node engine/scripts/prototype_smoke.mjs
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const require = createRequire(import.meta.url);

globalThis.window = {};
require(join(root, "prototype", "config.js"));
const config = globalThis.window.FROZEN_CONFIG;
const sim = require(join(root, "prototype", "sim-core.js"));

const defaultWaves = [
  [["B", 5], ["B", 0], ["B", 0]],
  [["B", 6], ["F", 3], ["B", 0]],
  [["F", 5], ["B", 5], ["T", 2]],
  [["B", 8], ["F", 6], ["T", 2]],
  [["F", 8], ["B", 8], ["T", 3]]
].map((row) => row.map((b) => ({ type: b[0], count: b[1] })));

let failures = 0;
function check(name, cond, detail) {
  if (cond) {
    console.log("PASS " + name + (detail ? " — " + detail : ""));
  } else {
    failures += 1;
    console.log("FAIL " + name + (detail ? " — " + detail : ""));
  }
}

check("config loaded", !!config && config.environment.grid.width === 15);
check("tower roster is 8", config.towers.layout.length === 8);

const space = new sim.PathSpace(config, mulberry32(7));
const canonical = space.canonicalPath();
const canonicalVal = sim.validatePath(canonical, config, true);
check("canonical path valid & monotone", canonicalVal.ok, canonical.length + " waypoints");

let randomOk = 0;
for (let i = 0; i < 30; i++) {
  const p = new sim.PathSpace(config, mulberry32(100 + i)).randomPath();
  if (sim.validatePath(p, config, true).ok) randomOk += 1;
}
check("random paths valid", randomOk === 30, randomOk + "/30");

const exposureValue = sim.exposure(canonical, config);
check("exposure is finite positive", Number.isFinite(exposureValue) && exposureValue > 0, exposureValue.toFixed(4));

const result = sim.evaluate(canonical, defaultWaves, config, { record_trace: true });
const s = result.simulation;
check("simulation feasible", result.feasible);
check("simulation spawned all enemies", s.spawned === 61, "spawned=" + s.spawned);
check("base hp in range", s.base_hp_final >= 0 && s.base_hp_final <= 100, "hp=" + s.base_hp_final);
check("trace recorded", Array.isArray(s.trace) && s.trace.length > 10, s.trace.length + " frames");
check(
  "f1 = |hp - 20|",
  Math.abs(result.objectives.f1 - Math.abs(s.base_hp_final - 20)) < 1e-9,
  "f1=" + result.objectives.f1
);
check(
  "f2 = -exposure",
  Math.abs(result.objectives.f2 + exposureValue) < 1e-9,
  "f2=" + result.objectives.f2
);

const empty = sim.evaluate(canonical, defaultEmpty(), config, {});
check("empty level keeps HP", empty.simulation.base_hp_final === 100 && empty.simulation.spawned === 0);

function defaultEmpty() {
  return Array.from({ length: 5 }, () => Array.from({ length: 3 }, () => ({ type: "B", count: 0 })));
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

console.log("\n" + (failures === 0 ? "ALL PROTOTYPE SMOKE CHECKS PASSED" : failures + " FAILURE(S)"));
process.exit(failures === 0 ? 0 : 1);
