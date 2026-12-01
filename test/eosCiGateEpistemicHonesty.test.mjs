/**
 * Contract tests — CI gate epistemic honesty (GS-45 / Law III)
 *
 * Green control-plane CI ≠ fleet-wide PRODUCTION_READY / FLEET_VERIFIED.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sovereignRel = ".github/workflows/eos-sovereign-cicd.yml";
const honestyRel = "docs/governance/CI_GATE_EPISTEMIC_HONESTY.md";

test("GS-45 / BDD-001: Sovereign integration summary claims WITHIN_TESTED_SCOPE only", () => {
  const sovereign = fs.readFileSync(path.join(root, sovereignRel), "utf8");
  const summary = sovereign.slice(sovereign.indexOf("Print Final Integration Summary"));
  assert.ok(summary.length > 0, "integration summary step must exist");

  assert.match(
    summary,
    /PRODUCTION_READY_WITHIN_TESTED_SCOPE/,
    "summary must claim PRODUCTION_READY_WITHIN_TESTED_SCOPE",
  );
  assert.match(summary, /control-plane/i, "summary must name control-plane scope");
  assert.match(summary, /not fleet-wide PRODUCTION_READY/i, "summary must deny fleet-wide PRODUCTION_READY");
  assert.match(summary, /not FLEET_VERIFIED/i, "summary must deny FLEET_VERIFIED inflation");

  // Bare "is PRODUCTION_READY" (without WITHIN_TESTED_SCOPE) is over-claim.
  assert.doesNotMatch(
    summary,
    /is PRODUCTION_READY(?!_WITHIN_TESTED_SCOPE)/,
    "summary must not print bare is PRODUCTION_READY",
  );
});

test("GS-45 / BDD-002: CI gate honesty ritual doc is published", () => {
  const docPath = path.join(root, honestyRel);
  assert.ok(fs.existsSync(docPath), `${honestyRel} must exist`);
  const body = fs.readFileSync(docPath, "utf8");
  assert.match(body, /PRODUCTION_READY_WITHIN_TESTED_SCOPE/);
  assert.match(body, /FLEET_VERIFIED/);
  assert.match(body, /eos-sovereign-cicd\.yml/);
  assert.match(body, /tla2tools|retry/i);
  assert.match(body, /AT_FLOOR|L0_ORPHAN_EXPORT_WARN/);
  assert.match(body, /WARN_PATH_ONLY|warn-path/i);
});
