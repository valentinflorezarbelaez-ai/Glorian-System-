/**
 * Contract tests — OpenSpec catalog freshness Actions job (GS-52)
 *
 * Wires P1-1 `catalog:freshness` onto main. claimBoundary: CATALOG_FRESHNESS_ONLY.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workflowRel = ".github/workflows/eos-openspec-catalog-freshness.yml";
const ritualRel = "docs/governance/OPENSPEC_CATALOG_FRESHNESS.md";
const honestyRel = "docs/governance/CI_GATE_EPISTEMIC_HONESTY.md";

test("GS-52 / BDD-001: catalog freshness workflow is main-only with stderr replay", () => {
  const workflowPath = path.join(root, workflowRel);
  assert.ok(fs.existsSync(workflowPath), `${workflowRel} must exist`);
  const source = fs.readFileSync(workflowPath, "utf8");

  assert.match(source, /push:\s*\n\s*branches:\s*\n\s*-\s*main/m, "must trigger on push to main");
  assert.match(source, /workflow_dispatch:/, "must remain manually dispatchable");
  assert.doesNotMatch(source, /^\s*pull_request:\s*$/m, "must not run on pull_request");
  assert.match(
    source,
    /node scripts\/tip-refresh\.mjs --check-catalog/,
    "must invoke tip-refresh --check-catalog via node (not npm run banners)",
  );
  assert.doesNotMatch(
    source,
    /npm run catalog:freshness/,
    "must not use npm run (banners corrupt JSON tee)",
  );
  assert.match(source, /CATALOG_FRESHNESS_ONLY|claimBoundary/, "must document CATALOG_FRESHNESS_ONLY");
  assert.match(source, /not PRODUCTION_READY|≠ PRODUCTION_READY|Green job ≠ PRODUCTION_READY/i);
  assert.match(source, /name:\s*OPENSPEC_CATALOG_FRESHNESS/, "must upload OPENSPEC_CATALOG_FRESHNESS artifact");
  assert.match(source, /Print catalog freshness honesty summary/, "must print honesty summary");
  assert.match(source, /PIPESTATUS\[0\]/, "must capture exit via PIPESTATUS under pipefail");
  assert.match(source, /set \+e/, "must disable -e so stderr can replay");
  assert.match(source, /cat catalog-freshness\.stderr\.txt/, "must replay stderr annotations");
  assert.match(source, /exit "\$\{status\}"/, "must re-exit with original status after replay");
});

test("GS-52 / BDD-002: PR / verify:strict paths must not absorb catalog:freshness as Stage gate", () => {
  const strict = fs.readFileSync(path.join(root, ".github/workflows/eos-strict-gate.yml"), "utf8");
  const sovereign = fs.readFileSync(path.join(root, ".github/workflows/eos-sovereign-cicd.yml"), "utf8");
  const pipeline = fs.readFileSync(path.join(root, "scripts", "verify-cicd-pipeline.mjs"), "utf8");

  assert.doesNotMatch(strict, /catalog:freshness|tip-refresh\.mjs --check-catalog/, "strict gate stays clear");
  assert.doesNotMatch(
    sovereign,
    /catalog:freshness|tip-refresh\.mjs --check-catalog/,
    "sovereign PR matrix must not run catalog:freshness",
  );
  assert.doesNotMatch(
    pipeline,
    /tip-refresh\.mjs --check-catalog|catalog:freshness/,
    "verify:strict pipeline must not absorb catalog:freshness into Stage path",
  );
});

test("GS-52 / BDD-003: ritual + honesty docs + CLI claimBoundary", () => {
  const ritual = fs.readFileSync(path.join(root, ritualRel), "utf8");
  assert.match(ritual, /eos-openspec-catalog-freshness\.yml/);
  assert.match(ritual, /catalog:freshness/);
  assert.match(ritual, /CATALOG_FRESHNESS_ONLY/);
  assert.match(ritual, /main/);

  const honesty = fs.readFileSync(path.join(root, honestyRel), "utf8");
  assert.match(honesty, /eos-openspec-catalog-freshness\.yml|catalog:freshness/);
  assert.match(honesty, /CATALOG_FRESHNESS_ONLY/);

  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.equal(pkg.scripts?.["catalog:freshness"]?.trim(), "node scripts/tip-refresh.mjs --check-catalog");
  assert.deepEqual(pkg.dependencies ?? {}, {});

  const tipSrc = fs.readFileSync(path.join(root, "scripts/tip-refresh.mjs"), "utf8");
  assert.match(tipSrc, /CATALOG_FRESHNESS_ONLY/);
  assert.match(tipSrc, /console\.error\(\s*`::(?:notice|warning)::/);
});

test("GS-52 / BDD-004: catalog:freshness emits parseable receipt with claimBoundary", () => {
  const tipRefresh = path.join(root, "scripts/tip-refresh.mjs");
  const env = { ...process.env };
  delete env.GITHUB_ACTIONS;
  const result = spawnSync(process.execPath, [tipRefresh, "--check-catalog"], {
    cwd: root,
    encoding: "utf8",
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  assert.equal(result.status, 0);
  const report = JSON.parse(String(result.stdout || ""));
  assert.equal(report.ok, true);
  assert.equal(report.claimBoundary, "CATALOG_FRESHNESS_ONLY");
  assert.equal(report.unknown, 0);
  assert.doesNotMatch(String(result.stdout || ""), /::notice::|::warning::/);
});
