/*
 * Headless smoke test for the browser evolution engine (prototype/evolution.js).
 *
 * Verifies that a session initialises, runs to a fixed budget, fills an archive,
 * improves or matches initial hypervolume, and that crossover/repair operators
 * produce valid genomes.  This complements prototype_smoke.mjs, which only
 * covers sim-core.js.
 *
 * Usage: node engine/scripts/evolution_smoke.mjs
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const require = createRequire(import.meta.url);

globalThis.window = globalThis;
require(join(root, "prototype", "config.js"));
// sim-core.js is UMD: in Node it exports instead of attaching to window.
globalThis.window.TDSim = require(join(root, "prototype", "sim-core.js"));
require(join(root, "prototype", "evolution.js"));

const config = globalThis.window.FROZEN_CONFIG;
const sim = globalThis.window.TDSim;
const evo = globalThis.window.TDEvo;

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
check("operators exported", typeof evo.Session === "function" && typeof evo.runSweep === "function");

const wavesA = evo.randomWaves(evo.makeRng(3), config);
const wavesB = evo.randomWaves(evo.makeRng(4), config);
const child = evo.crossoverWaves(wavesA, wavesB, evo.makeRng(5));
check("crossover genome shape", child.length === 5 && child.every((w) => w.length === 3));

const report = { changed: false, before: 0, after: 0 };
const repaired = evo.repairWaves(
  child.map((w) => w.map((b) => ({ type: b.type, count: 99 }))),
  config,
  evo.makeRng(6),
  report
);
const repairedTotal = evo.wavesTotal(repaired);
check("repair clamps total enemies", repairedTotal <= Number(config.waves.max_total_enemies),
  repairedTotal + " <= " + config.waves.max_total_enemies);
check("repair reports change", report.changed === true);

const params = evo.defaultParams(7);
params.evaluations = 40;
params.population = 8;
const session = new evo.Session(config, params);
check("initial population size", session.population.length === 8, session.population.length + " individuals");
check("initial archive populated", session.archive.items.length > 0, session.archive.items.length + " archive");

const initialHv = session.stats().hypervolume;
const runs = [];
let guard = 0;
while (!session.done && guard < 50) {
  const rec = session.step();
  if (!rec) break;
  runs.push(rec);
  guard += 1;
}
check("budget consumed", session.evaluations === 40, session.evaluations + " / 40");
check("generations recorded", runs.length > 0, runs.length + " generations");
check("final archive non-empty", session.archive.items.length > 0, session.archive.items.length + " points");
check("hypervolume non-decreasing", session.stats().hypervolume + 1e-9 >= initialHv,
  initialHv.toFixed(2) + " -> " + session.stats().hypervolume.toFixed(2));

let validPaths = 0;
for (const ind of session.archive.items) {
  if (sim.validatePath(ind.path, config, false).ok) validPaths += 1;
}
check("archive paths valid", validPaths === session.archive.items.length,
  validPaths + "/" + session.archive.items.length);

const result = session.runToEnd();
check("runToEnd returns result", !!result && typeof result.generations === "number");

// One tiny sweep: two variants x one seed, to exercise the async runner path.
const sweep = await evo.runSweep(
  config,
  [
    { method: "hybrid", label: "A", overrides: { crossover: 0.8 } },
    { method: "hybrid", label: "B", overrides: { crossover: 0.5 } }
  ],
  [1],
  Object.assign(evo.defaultParams(1), { evaluations: 24, population: 6 })
);
check("sweep rows", sweep.rows.length === 2, sweep.rows.length + " rows");
check("sweep summary", sweep.summary.length === 2, sweep.summary.length + " configs");
check("sweep reference front", Array.isArray(sweep.referenceFront) && sweep.referenceFront.length > 0,
  sweep.referenceFront.length + " points");

console.log("\n" + (failures === 0 ? "ALL EVOLUTION SMOKE CHECKS PASSED" : failures + " FAILURE(S)"));
process.exit(failures === 0 ? 0 : 1);
