/**
 * Contract tests — CI gate epistemic honesty (GS-45 / Law III)
 *
 * Green control-plane CI ≠ fleet-wide PRODUCTION_READY / FLEET_VERIFIED.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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

const PIN_DECISIONS = new Set([
  "NO_OP",
  "RESEAL_REQUIRED",
  "ORPHANED_PIN",
  "SHALLOW_HISTORY",
  "UNRESOLVED_PIN",
  "CHECK_FAILED",
]);

function runCheckPin({ githubActions = false } = {}) {
  const tipRefresh = path.join(root, "scripts/tip-refresh.mjs");
  const env = { ...process.env };
  delete env.GITHUB_ACTIONS;
  if (githubActions) env.GITHUB_ACTIONS = "true";
  const result = spawnSync(process.execPath, [tipRefresh, "--check-pin"], {
    cwd: root,
    encoding: "utf8",
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return {
    status: typeof result.status === "number" ? result.status : 1,
    stdout: String(result.stdout || ""),
    stderr: String(result.stderr || ""),
  };
}

test("GS-49 / BDD-001: tip-refresh --check-pin emits parseable hygiene receipt (shallow-safe)", () => {
  // Honesty suite must not spuriously fail when CI is shallow (pin missing) or lag>2.
  const { status, stdout, stderr } = runCheckPin({ githubActions: false });
  const report = JSON.parse(stdout);
  assert.equal(report.claimBoundary, "PIN_HYGIENE_ONLY");
  assert.equal(report.maxLag, 2);
  assert.ok(PIN_DECISIONS.has(report.decision), `unexpected decision=${report.decision}`);
  assert.ok(Array.isArray(report.claimsDenied));
  assert.ok(report.claimsDenied.some((c) => /PRODUCTION_READY/.test(c)));
  assert.ok(report.claimsDenied.some((c) => /empty tip-refresh/i.test(c)));
  assert.doesNotMatch(stdout, /::notice::|::warning::/, "annotations must not pollute JSON stdout");
  assert.doesNotMatch(stderr, /::notice::|::warning::/);

  if (report.decision === "NO_OP") {
    assert.equal(status, 0);
    assert.equal(report.ok, true);
    assert.equal(report.isAncestor, true);
    assert.ok(Number.isInteger(report.lag));
    assert.ok(report.lag <= report.maxLag);
    assert.equal(report.epistemicState, "PIN_CLEAN_WITHIN_BUDGET");
  } else if (report.decision === "SHALLOW_HISTORY" || report.decision === "UNRESOLVED_PIN") {
    assert.notEqual(status, 0);
    assert.equal(report.ok, false);
    assert.notEqual(report.decision, "ORPHANED_PIN");
  } else if (report.decision === "RESEAL_REQUIRED") {
    assert.notEqual(status, 0);
    assert.equal(report.ok, false);
    assert.ok(Number.isInteger(report.lag));
    assert.ok(report.lag > report.maxLag);
  } else if (report.decision === "ORPHANED_PIN") {
    assert.notEqual(status, 0);
    assert.equal(report.ok, false);
    assert.equal(report.isAncestor, false);
    assert.equal(report.shallow, false);
  }
});

test("GS-49 / BDD-001b: GITHUB_ACTIONS annotations stay on stderr (JSON stdout intact)", () => {
  const { stdout, stderr } = runCheckPin({ githubActions: true });
  const report = JSON.parse(stdout);
  assert.ok(PIN_DECISIONS.has(report.decision));
  assert.doesNotMatch(stdout, /::notice::|::warning::/, "stdout must remain JSON-only under Actions");
  assert.match(stderr, /::(?:notice|warning)::/, "Actions annotations must emit on stderr");
});

test("GS-49 / BDD-002: Freeze Pin lag ritual doc + package script exist", () => {
  const ritualRel = "docs/governance/FREEZE_PIN_LAG.md";
  const ritualPath = path.join(root, ritualRel);
  assert.ok(fs.existsSync(ritualPath), `${ritualRel} must exist`);
  const body = fs.readFileSync(ritualPath, "utf8");
  assert.match(body, /NO_OP/);
  assert.match(body, /RESEAL_REQUIRED/);
  assert.match(body, /ORPHANED_PIN/);
  assert.match(body, /SHALLOW_HISTORY/);
  assert.match(body, /UNRESOLVED_PIN/);
  assert.match(body, /PIN_HYGIENE_ONLY/);
  assert.match(body, /tip-refresh:check-pin/);
  assert.match(body, /lag ≤ 2|lag <= 2|maxLag/i);
  assert.match(body, /stderr|JSON\.parse|stdout/i);

  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.equal(pkg.scripts?.["tip-refresh:check-pin"]?.trim(), "node scripts/tip-refresh.mjs --check-pin");

  const tipSrc = fs.readFileSync(path.join(root, "scripts/tip-refresh.mjs"), "utf8");
  assert.match(tipSrc, /--check-pin/);
  assert.match(tipSrc, /PIN_HYGIENE_ONLY/);
  assert.match(tipSrc, /FREEZE_PIN_MAX_LAG\s*=\s*2/);
  assert.match(tipSrc, /SHALLOW_HISTORY/);
  assert.match(tipSrc, /UNRESOLVED_PIN/);
  assert.match(tipSrc, /is-shallow-repository/);
  // Annotations must use console.error (stderr), not console.log after the JSON receipt.
  assert.match(tipSrc, /console\.error\(\s*`::(?:notice|warning)::/);
  assert.doesNotMatch(
    tipSrc,
    /console\.log\(\s*`::(?:notice|warning)::/,
    "Actions annotations must not use console.log (stdout)",
  );
  // Per-decision remediation: never urge tip-refresh/seal for shallow/unresolved.
  assert.match(tipSrc, /freezePinActionsRemediation|SHALLOW_HISTORY[\s\S]*deepen fetch/i);
  assert.match(tipSrc, /UNRESOLVED_PIN[\s\S]*investigate/i);
  const shallowCase = tipSrc.slice(tipSrc.indexOf('case "SHALLOW_HISTORY"'));
  assert.doesNotMatch(
    shallowCase.slice(0, 280),
    /tip-refresh:seal/,
    "SHALLOW_HISTORY remediation must not urge tip-refresh:seal",
  );
  const unresolvedCase = tipSrc.slice(tipSrc.indexOf('case "UNRESOLVED_PIN"'));
  assert.doesNotMatch(
    unresolvedCase.slice(0, 280),
    /tip-refresh:seal/,
    "UNRESOLVED_PIN remediation must not urge tip-refresh:seal",
  );
});
