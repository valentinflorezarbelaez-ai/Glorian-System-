/**
 * Contract tests — Freeze Pin lag check Actions job (GS-51)
 *
 * Wires GS-49 `tip-refresh:check-pin` onto main with fetch-depth: 0.
 * claimBoundary: PIN_HYGIENE_ONLY — green ≠ PRODUCTION_READY / ≠ empty tip-refresh.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workflowRel = ".github/workflows/eos-freeze-pin-lag-check.yml";
const ritualRel = "docs/governance/FREEZE_PIN_LAG.md";
const honestyRel = "docs/governance/CI_GATE_EPISTEMIC_HONESTY.md";

test("GS-51 / BDD-001: freeze-pin lag workflow is main-only with full history", () => {
  const workflowPath = path.join(root, workflowRel);
  assert.ok(fs.existsSync(workflowPath), `${workflowRel} must exist`);
  const source = fs.readFileSync(workflowPath, "utf8");

  assert.match(source, /push:\s*\n\s*branches:\s*\n\s*-\s*main/m, "must trigger on push to main");
  assert.match(source, /workflow_dispatch:/, "must remain manually dispatchable");
  assert.doesNotMatch(
    source,
    /^\s*pull_request:\s*$/m,
    "must not run on pull_request (feature-branch lag false-fails)",
  );
  assert.match(source, /fetch-depth:\s*0/, "must deepen history (shallow ≠ orphan)");
  assert.match(
    source,
    /node scripts\/tip-refresh\.mjs --check-pin/,
    "must invoke tip-refresh --check-pin via node (not npm run banners)",
  );
  assert.doesNotMatch(
    source,
    /npm run tip-refresh:check-pin/,
    "must not use npm run (banners corrupt JSON tee)",
  );
  assert.match(source, /PIN_HYGIENE_ONLY|claimBoundary/, "must document PIN_HYGIENE_ONLY honesty");
  assert.match(source, /not PRODUCTION_READY|≠ PRODUCTION_READY|Green job ≠ PRODUCTION_READY/i);
  assert.match(source, /empty tip-refresh/i, "must deny empty tip-refresh when NO_OP");
  assert.match(source, /name:\s*FREEZE_PIN_LAG_CHECK/, "must upload FREEZE_PIN_LAG_CHECK artifact");
  assert.match(source, /Print Freeze Pin hygiene honesty summary/, "must print honesty summary");
  assert.match(source, /SHALLOW_HISTORY/, "must document shallow ≠ orphan");
  // Bugbot: non-NO_OP must still replay stderr annotations before exiting.
  assert.match(source, /PIPESTATUS\[0\]/, "must capture check-pin exit via PIPESTATUS under pipefail");
  assert.match(source, /set \+e/, "must disable -e around check-pin so stderr can replay");
  assert.match(source, /cat check-pin\.stderr\.txt/, "must replay stderr annotations to Actions UI");
  assert.match(source, /exit "\$\{status\}"/, "must re-exit with original check-pin status after replay");
});

test("GS-51 / BDD-002: PR / verify:strict paths must not absorb check-pin as Stage gate", () => {
  const strict = fs.readFileSync(path.join(root, ".github/workflows/eos-strict-gate.yml"), "utf8");
  const sovereign = fs.readFileSync(path.join(root, ".github/workflows/eos-sovereign-cicd.yml"), "utf8");
  const pipeline = fs.readFileSync(path.join(root, "scripts", "verify-cicd-pipeline.mjs"), "utf8");

  assert.doesNotMatch(strict, /tip-refresh:check-pin|tip-refresh\.mjs --check-pin/, "strict gate stays clear of check-pin");
  assert.doesNotMatch(
    sovereign,
    /tip-refresh:check-pin|tip-refresh\.mjs --check-pin/,
    "sovereign PR matrix must not run check-pin (wrong lag surface)",
  );
  assert.doesNotMatch(
    pipeline,
    /tip-refresh\.mjs --check-pin|tip-refresh:check-pin/,
    "verify:strict pipeline must not absorb check-pin into Stage path",
  );
});

test("GS-51 / BDD-003: ritual + honesty docs advertise Actions main-only contract", () => {
  const ritual = fs.readFileSync(path.join(root, ritualRel), "utf8");
  assert.match(ritual, /eos-freeze-pin-lag-check\.yml/);
  assert.match(ritual, /fetch-depth:\s*0|fetch-depth: 0/);
  assert.match(ritual, /pull_request|Not.*pull_request|not.*pull_request/i);
  assert.match(ritual, /PIN_HYGIENE_ONLY/);
  assert.match(ritual, /tip-refresh:check-pin/);
  assert.match(ritual, /NO_OP/);
  assert.match(ritual, /SHALLOW_HISTORY/);

  const honesty = fs.readFileSync(path.join(root, honestyRel), "utf8");
  assert.match(honesty, /eos-freeze-pin-lag-check\.yml/);
  assert.match(honesty, /main/);
  assert.match(honesty, /PIN_HYGIENE_ONLY/);

  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.equal(pkg.scripts?.["tip-refresh:check-pin"]?.trim(), "node scripts/tip-refresh.mjs --check-pin");
  assert.deepEqual(pkg.dependencies ?? {}, {});
});
