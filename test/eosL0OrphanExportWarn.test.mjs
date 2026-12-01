/**
 * Contract tests — L0 public export-surface orphan warn job (PR-J / WS-5 phase-1)
 *
 * Grounded in SPEC-270 FR-270-006 + remediation P2-1 / PR-J.
 * Phase-1 is warn-only; verify:strict Stage 3.03 remains the module moratorium.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildOrphanExportInventory,
  emitOrphanWarnPathAnnotations,
  extractImportSpecifiers,
  loadOrphanExportBudget,
  resolveOrphanAxisStatus,
  resolveOrphanRatchetStatus,
  verifyOrphanExports,
} from "../scripts/verify-orphan-exports.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workflowRel = ".github/workflows/eos-l0-orphan-export-warn.yml";
const ritualRel = "docs/governance/L0_ORPHAN_EXPORT_WARN.md";
const budgetRel = "docs/quality/l0-orphan-export-budget.json";

test("PR-J phase-1: orphan export warn workflow is scheduled weekly and warn-only", () => {
  const workflowPath = path.join(root, workflowRel);
  assert.ok(fs.existsSync(workflowPath), `${workflowRel} must exist`);
  const source = fs.readFileSync(workflowPath, "utf8");

  assert.match(source, /^\s*schedule:\s*$/m, "must declare a schedule trigger");
  assert.match(source, /cron:\s*"30 3 \* \* 1"/, "must run weekly (Monday 03:30 UTC)");
  assert.match(source, /workflow_dispatch:/, "must remain manually dispatchable");
  assert.match(source, /npm run exports:orphan-warn/, "must invoke the warn npm script");
  assert.doesNotMatch(
    source,
    /^\s+run:[\s\S]*fail-on-orphans/m,
    "phase-1 workflow run steps must not invoke fail-on-orphans",
  );
  assert.match(source, /name:\s*L0_ORPHAN_EXPORT_WARN/, "must upload L0_ORPHAN_EXPORT_WARN artifact");
  assert.match(source, /L0_ORPHAN_EXPORT_WARN\.json/, "must seal warn receipt JSON");
  assert.match(source, /Print warn-path honesty summary/, "must print warn-path honesty summary");
  assert.match(source, /ratchetStatus/, "must seal/print ratchetStatus");
  assert.match(source, /AT_FLOOR/, "must document AT_FLOOR honesty in workflow");
  assert.match(source, /not PRODUCTION_READY|≠ PRODUCTION_READY|Green job ≠ PRODUCTION_READY/i);
});

test("PR-J phase-1: PR / verify:strict paths must not force orphan-export fail-closed", () => {
  const strict = fs.readFileSync(path.join(root, ".github/workflows/eos-strict-gate.yml"), "utf8");
  const sovereign = fs.readFileSync(path.join(root, ".github/workflows/eos-sovereign-cicd.yml"), "utf8");
  const pipeline = fs.readFileSync(path.join(root, "scripts", "verify-cicd-pipeline.mjs"), "utf8");

  assert.doesNotMatch(strict, /verify-orphan-exports/, "strict gate must stay clear of orphan-export script");
  assert.doesNotMatch(sovereign, /verify-orphan-exports/, "sovereign CI must not run orphan-export fail-closed");
  assert.doesNotMatch(
    pipeline,
    /verify-orphan-exports\.mjs/,
    "verify:strict pipeline must not absorb orphan-export warn into Stage 3",
  );
});

test("PR-J phase-1: budget + ritual + npm script are published", () => {
  const budgetPath = path.join(root, budgetRel);
  const ritualPath = path.join(root, ritualRel);
  assert.ok(fs.existsSync(budgetPath), `${budgetRel} must exist`);
  assert.ok(fs.existsSync(ritualPath), `${ritualRel} must exist`);

  const budget = loadOrphanExportBudget(budgetPath);
  assert.equal(budget.phase, 1);
  assert.equal(budget.mode, "warn");
  assert.equal(budget.failClosedPhase, 2);
  assert.equal(typeof budget.warnOrphanExportsAbove, "number");
  assert.equal(typeof budget.warnExportSurfaceAbove, "number");
  assert.ok(budget.warnOrphanExportsAbove >= 0);
  assert.ok(budget.warnExportSurfaceAbove >= 0);
  // Warn-path ratchet floor honesty: sealed measured counts must match thresholds at tip.
  assert.equal(budget.measuredOrphanExportsAtTip, budget.warnOrphanExportsAbove);
  assert.equal(budget.measuredExportSurfaceAtTip, budget.warnExportSurfaceAbove);
  assert.equal(budget.ratchetStatus, "AT_FLOOR");

  const ritual = fs.readFileSync(ritualPath, "utf8");
  assert.match(ritual, /exports:orphan-warn/);
  assert.match(ritual, /warn-only/i);
  assert.match(ritual, /verify:strict/);
  assert.match(ritual, /SPEC-270/);
  assert.match(ritual, /AT_FLOOR/);
  assert.match(ritual, /WARN_PATH_ONLY|claimBoundary/);
  assert.match(ritual, /HEADROOM/);
  assert.match(ritual, /BREACHED/);

  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.ok(String(pkg.scripts["exports:orphan-warn"] || "").includes("verify-orphan-exports.mjs"));
  assert.equal(pkg.dependencies && Object.keys(pkg.dependencies).length, undefined);
  assert.deepEqual(pkg.dependencies ?? {}, {});
});

test("GS-47 / BDD-001: resolveOrphanRatchetStatus distinguishes HEADROOM / AT_FLOOR / BREACHED", () => {
  assert.deepEqual(
    resolveOrphanRatchetStatus({
      orphanPublicExports: 90,
      exportSurfaceSize: 90,
      warnOrphanExportsAbove: 96,
      warnExportSurfaceAbove: 96,
      warned: false,
    }),
    { ratchetStatus: "HEADROOM", orphanAxis: "HEADROOM", surfaceAxis: "HEADROOM" },
  );
  assert.deepEqual(
    resolveOrphanRatchetStatus({
      orphanPublicExports: 96,
      exportSurfaceSize: 96,
      warnOrphanExportsAbove: 96,
      warnExportSurfaceAbove: 96,
      warned: false,
    }),
    { ratchetStatus: "AT_FLOOR", orphanAxis: "AT_FLOOR", surfaceAxis: "AT_FLOOR" },
  );
  assert.deepEqual(
    resolveOrphanRatchetStatus({
      orphanPublicExports: 97,
      exportSurfaceSize: 96,
      warnOrphanExportsAbove: 96,
      warnExportSurfaceAbove: 96,
      warned: true,
    }),
    { ratchetStatus: "BREACHED", orphanAxis: "BREACHED", surfaceAxis: "AT_FLOOR" },
  );
});

test("GS-47 / BDD-001b: mixed axes stay composite AT_FLOOR (never false HEADROOM)", () => {
  // Consumers land → orphan count drops; surface size still at budget ceiling.
  const mixed = resolveOrphanRatchetStatus({
    orphanPublicExports: 90,
    exportSurfaceSize: 96,
    warnOrphanExportsAbove: 96,
    warnExportSurfaceAbove: 96,
    warned: false,
  });
  assert.equal(mixed.orphanAxis, "HEADROOM");
  assert.equal(mixed.surfaceAxis, "AT_FLOOR");
  assert.equal(mixed.ratchetStatus, "AT_FLOOR");
  assert.notEqual(mixed.ratchetStatus, "HEADROOM");

  // Mirror: surface shrinks via export deletion; orphans still at floor.
  const mirror = resolveOrphanRatchetStatus({
    orphanPublicExports: 96,
    exportSurfaceSize: 90,
    warnOrphanExportsAbove: 96,
    warnExportSurfaceAbove: 96,
    warned: false,
  });
  assert.equal(mirror.orphanAxis, "AT_FLOOR");
  assert.equal(mirror.surfaceAxis, "HEADROOM");
  assert.equal(mirror.ratchetStatus, "AT_FLOOR");

  assert.equal(resolveOrphanAxisStatus(96, 96), "AT_FLOOR");
  assert.equal(resolveOrphanAxisStatus(90, 96), "HEADROOM");
  assert.equal(resolveOrphanAxisStatus(97, 96), "BREACHED");
});

test("GS-47 / BDD-002: tip receipt seals AT_FLOOR + WARN_PATH_ONLY claim boundary", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "eos-orphan-floor-"));
  const receiptPath = path.join(tmpDir, "L0_ORPHAN_EXPORT_WARN.json");
  try {
    const receipt = verifyOrphanExports({
      root,
      writeReceipt: true,
      receiptPath,
      failOnOrphans: false,
    });
    assert.equal(receipt.ratchetStatus, "AT_FLOOR");
    assert.equal(receipt.orphanAxis, "AT_FLOOR");
    assert.equal(receipt.surfaceAxis, "AT_FLOOR");
    assert.equal(receipt.claimBoundary, "WARN_PATH_ONLY");
    assert.equal(receipt.budgetRatchetStatus, "AT_FLOOR");
    assert.equal(receipt.measuredOrphanExportsAtTip, receipt.warnOrphanExportsAbove);
    assert.equal(receipt.measuredExportSurfaceAtTip, receipt.warnExportSurfaceAbove);
    assert.equal(receipt.warned, false);
    const written = JSON.parse(fs.readFileSync(receiptPath, "utf8"));
    assert.equal(written.ratchetStatus, "AT_FLOOR");
    assert.equal(written.orphanAxis, "AT_FLOOR");
    assert.equal(written.surfaceAxis, "AT_FLOOR");
    assert.equal(written.claimBoundary, "WARN_PATH_ONLY");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("GS-47 / BDD-003: emitOrphanWarnPathAnnotations prints Actions notice for AT_FLOOR", () => {
  const previous = process.env.GITHUB_ACTIONS;
  process.env.GITHUB_ACTIONS = "true";
  const lines = [];
  const originalLog = console.log;
  const originalWarn = console.warn;
  console.log = (msg) => lines.push(String(msg));
  console.warn = (msg) => lines.push(String(msg));
  try {
    emitOrphanWarnPathAnnotations({
      ratchetStatus: "AT_FLOOR",
      orphanAxis: "HEADROOM",
      surfaceAxis: "AT_FLOOR",
      warned: false,
      orphanPublicExports: 90,
      exportSurfaceSize: 96,
      warnOrphanExportsAbove: 96,
      warnExportSurfaceAbove: 96,
    });
    assert.ok(lines.some((l) => l.includes("::notice title=L0 orphan export AT_FLOOR::")));
    assert.ok(lines.some((l) => /mixed-axis floor/i.test(l)));
    assert.ok(lines.some((l) => /surfaceAxis=AT_FLOOR/.test(l)));
  } finally {
    console.log = originalLog;
    console.warn = originalWarn;
    if (previous === undefined) delete process.env.GITHUB_ACTIONS;
    else process.env.GITHUB_ACTIONS = previous;
  }
});

test("BDD-PR-J-001: extractImportSpecifiers captures static and dynamic forms", () => {
  // Use a non-tip package name so this fixture cannot inflate the live orphan inventory.
  const specs = extractImportSpecifiers(`
    import x from "@fixture/orphan-probe/enterprise";
    const y = await import("@fixture/orphan-probe/telemetry");
    const z = require("@fixture/orphan-probe/tracing");
  `);
  assert.ok(specs.includes("@fixture/orphan-probe/enterprise"));
  assert.ok(specs.includes("@fixture/orphan-probe/telemetry"));
  assert.ok(specs.includes("@fixture/orphan-probe/tracing"));
});

test("BDD-PR-J-002: tip inventory stays within committed warn baselines (exit 0)", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "eos-orphan-export-"));
  const receiptPath = path.join(tmpDir, "L0_ORPHAN_EXPORT_WARN.json");
  try {
    const receipt = verifyOrphanExports({
      root,
      writeReceipt: true,
      receiptPath,
      failOnOrphans: false,
    });
    assert.equal(receipt.kind, "L0_ORPHAN_EXPORT_WARN");
    assert.equal(receipt.mode, "warn");
    assert.equal(receipt.exitPolicy, "warn-only");
    assert.equal(receipt.warned, false, "tip must not breach warn baselines at introduction");
    assert.equal(receipt.exportSurfaceSize, receipt.warnExportSurfaceAbove);
    assert.equal(receipt.orphanPublicExports, receipt.warnOrphanExportsAbove);
    assert.ok(fs.existsSync(receiptPath));
    const written = JSON.parse(fs.readFileSync(receiptPath, "utf8"));
    assert.equal(written.orphanPublicExports, receipt.orphanPublicExports);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("BDD-PR-J-003: inventory classifies package export subpaths; growth warns then can fail-closed", () => {
  const inventory = buildOrphanExportInventory({ root });
  assert.ok(inventory.exportSurfaceSize >= 90, "tip should retain a large public export surface");
  assert.equal(inventory.exportSurfaceSize, inventory.orphanPublicExports + inventory.consumedPublicExports);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "eos-orphan-export-fail-"));
  const budgetPath = path.join(tmpDir, "budget.json");
  const receiptPath = path.join(tmpDir, "receipt.json");
  try {
    fs.writeFileSync(
      budgetPath,
      JSON.stringify(
        {
          schemaVersion: "1.0.0",
          phase: 1,
          mode: "warn",
          failClosedPhase: 2,
          warnOrphanExportsAbove: Math.max(0, inventory.orphanPublicExports - 1),
          warnExportSurfaceAbove: Math.max(0, inventory.exportSurfaceSize - 1),
          specRef: "SPEC-270",
        },
        null,
        2,
      ),
      "utf8",
    );

    const warned = verifyOrphanExports({
      root,
      budgetPath,
      receiptPath,
      writeReceipt: true,
      failOnOrphans: false,
    });
    assert.equal(warned.warned, true);
    assert.equal(warned.epistemicState, "FINDINGS_IDENTIFIED");

    assert.throws(
      () =>
        verifyOrphanExports({
          root,
          budgetPath,
          receiptPath,
          writeReceipt: false,
          failOnOrphans: true,
        }),
      /Orphan export fail-closed/,
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
