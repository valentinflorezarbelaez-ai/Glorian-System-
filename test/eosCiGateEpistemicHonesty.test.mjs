/**
 * Contract tests — CI gate epistemic honesty (GS-45 / Law III)
 *
 * Green control-plane CI ≠ fleet-wide PRODUCTION_READY / FLEET_VERIFIED.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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
  assert.match(body, /tip-refresh:check-pin|FREEZE_PIN_LAG|PIN_HYGIENE_ONLY/);
});

test("GS-49 / BDD-001: tip-refresh --check-pin reports NO_OP when pin lag ≤2", () => {
  const tipRefresh = path.join(root, "scripts/tip-refresh.mjs");
  const out = execFileSync(process.execPath, [tipRefresh, "--check-pin"], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const report = JSON.parse(out);
  assert.equal(report.ok, true);
  assert.equal(report.decision, "NO_OP");
  assert.equal(report.claimBoundary, "PIN_HYGIENE_ONLY");
  assert.equal(report.epistemicState, "PIN_CLEAN_WITHIN_BUDGET");
  assert.equal(report.isAncestor, true);
  assert.ok(Number.isInteger(report.lag));
  assert.ok(report.lag <= report.maxLag);
  assert.equal(report.maxLag, 2);
  assert.ok(Array.isArray(report.claimsDenied));
  assert.ok(report.claimsDenied.some((c) => /PRODUCTION_READY/.test(c)));
  assert.ok(report.claimsDenied.some((c) => /empty tip-refresh/i.test(c)));
});

test("GS-49 / BDD-002: Freeze Pin lag ritual doc + package script exist", () => {
  const ritualRel = "docs/governance/FREEZE_PIN_LAG.md";
  const ritualPath = path.join(root, ritualRel);
  assert.ok(fs.existsSync(ritualPath), `${ritualRel} must exist`);
  const body = fs.readFileSync(ritualPath, "utf8");
  assert.match(body, /NO_OP/);
  assert.match(body, /RESEAL_REQUIRED/);
  assert.match(body, /ORPHANED_PIN/);
  assert.match(body, /PIN_HYGIENE_ONLY/);
  assert.match(body, /tip-refresh:check-pin/);
  assert.match(body, /lag ≤ 2|lag <= 2|maxLag/i);

  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.equal(pkg.scripts?.["tip-refresh:check-pin"]?.trim(), "node scripts/tip-refresh.mjs --check-pin");

  const tipSrc = fs.readFileSync(path.join(root, "scripts/tip-refresh.mjs"), "utf8");
  assert.match(tipSrc, /--check-pin/);
  assert.match(tipSrc, /PIN_HYGIENE_ONLY/);
  assert.match(tipSrc, /FREEZE_PIN_MAX_LAG\s*=\s*2/);
});
