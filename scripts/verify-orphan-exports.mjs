#!/usr/bin/env node
/**
 * Glorian System — Layer-0 public export-surface orphan warn auditor (PR-J / WS-5 phase-1)
 *
 * Grounded in SPEC-270 FR-270-006 (consumer governance) + remediation P2-1 / PR-J:
 *   - Stage 3.03 already fail-closes on unconsumed *modules* (MODULE_CONSUMER_GRAPH).
 *   - This script audits the *package.json exports map* (public API vanity surface):
 *     subpaths with zero in-repo package-name import consumers are orphan public exports.
 *   - Phase-1: warn-only (exit 0) when orphan count or surface size exceeds the committed
 *     baseline budget. Phase-2 (--fail-on-orphans) fail-closed is intentionally not wired
 *     into verify:strict / PR gates yet (no invented vanity ceiling).
 *
 * Invariant: Zero external npm dependencies. Max cyclomatic complexity <= 15.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const DEFAULT_BUDGET_PATH = path.join(ROOT, "docs/quality", "l0-orphan-export-budget.json");
const DEFAULT_RECEIPT_PATH = path.join(ROOT, "docs/evidence", "L0_ORPHAN_EXPORT_WARN.json");

const CODE_EXTENSIONS = new Set([".ts", ".js", ".mjs"]);
const IMPORT_SPEC_RE = /(?:from\s+|import\s*\(|require\s*\()\s*["']([^"']+)["']/g;

/**
 * Recursively lists code files under root, skipping VCS / vendor trees.
 * @param {string} dirPath
 * @param {string[]} [results]
 * @returns {string[]}
 */
export function scanCodeFiles(dirPath, results = []) {
  if (!fs.existsSync(dirPath)) return results;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === ".git" || entry.name.startsWith(".")) continue;
    if (entry.name === "_sandbox" || entry.name === "coverage" || entry.name === "dist") continue;
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      scanCodeFiles(fullPath, results);
      continue;
    }
    const ext = path.extname(entry.name);
    if (CODE_EXTENSIONS.has(ext)) results.push(fullPath);
  }
  return results;
}

/**
 * Collects static / dynamic / require string specifiers from source text.
 * @param {string} sourceText
 * @returns {string[]}
 */
export function extractImportSpecifiers(sourceText) {
  const specs = [];
  const text = String(sourceText ?? "");
  for (const match of text.matchAll(IMPORT_SPEC_RE)) {
    if (match[1]) specs.push(match[1]);
  }
  return specs;
}

/**
 * Builds the public export-surface orphan inventory from package.json exports.
 * @param {object} [options]
 * @param {string} [options.root]
 * @returns {{
 *   packageName: string,
 *   exportSurfaceSize: number,
 *   orphanPublicExports: number,
 *   consumedPublicExports: number,
 *   orphans: Array<{ subpath: string, target: string, importSpec: string }>,
 *   consumed: Array<{ subpath: string, target: string, importSpec: string, consumerCount: number }>
 * }}
 */
export function buildOrphanExportInventory(options = {}) {
  const root = options.root || ROOT;
  const pkgPath = path.join(root, "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const packageName = String(pkg.name || "");
  const exportsMap = pkg.exports && typeof pkg.exports === "object" ? pkg.exports : {};

  const allSpecs = [];
  for (const filePath of scanCodeFiles(root)) {
    const rel = path.relative(root, filePath).replace(/\\/g, "/");
    if (rel === "package.json") continue;
    const content = fs.readFileSync(filePath, "utf8");
    allSpecs.push(...extractImportSpecifiers(content));
  }

  const orphans = [];
  const consumed = [];

  for (const [subpath, targetRaw] of Object.entries(exportsMap)) {
    // Root "." and the metadata "./package.json" subpath are not vanity API surface.
    if (subpath === "." || subpath === "./package.json") continue;
    const normalizedSub = String(subpath);
    const target = typeof targetRaw === "string" ? targetRaw : String(targetRaw?.default || targetRaw?.import || "");
    const importSpec = `${packageName}/${normalizedSub.replace(/^\.\//, "")}`;
    const consumerCount = allSpecs.filter(
      (spec) => spec === importSpec || spec.startsWith(`${importSpec}/`),
    ).length;
    const row = { subpath: normalizedSub, target, importSpec, consumerCount };
    if (consumerCount === 0) orphans.push(row);
    else consumed.push(row);
  }

  orphans.sort((a, b) => a.subpath.localeCompare(b.subpath));
  consumed.sort((a, b) => a.subpath.localeCompare(b.subpath));

  return {
    packageName,
    exportSurfaceSize: orphans.length + consumed.length,
    orphanPublicExports: orphans.length,
    consumedPublicExports: consumed.length,
    orphans,
    consumed,
  };
}

/**
 * Loads the committed warn-phase budget (baseline ratchet; must only shrink or stay).
 * @param {string} [budgetPath]
 * @returns {{
 *   schemaVersion: string,
 *   phase: number,
 *   mode: string,
 *   warnOrphanExportsAbove: number,
 *   warnExportSurfaceAbove: number,
 *   failClosedPhase: number
 * }}
 */
export function loadOrphanExportBudget(budgetPath = DEFAULT_BUDGET_PATH) {
  if (!fs.existsSync(budgetPath)) {
    throw new Error(
      `Missing orphan-export budget at ${path.relative(ROOT, budgetPath)}. Expected docs/quality/l0-orphan-export-budget.json`,
    );
  }
  const budget = JSON.parse(fs.readFileSync(budgetPath, "utf8"));
  for (const field of ["warnOrphanExportsAbove", "warnExportSurfaceAbove", "phase", "mode"]) {
    if (!(field in budget)) {
      throw new Error(`l0-orphan-export-budget.json missing required field: ${field}`);
    }
  }
  if (typeof budget.warnOrphanExportsAbove !== "number" || typeof budget.warnExportSurfaceAbove !== "number") {
    throw new Error("warnOrphanExportsAbove / warnExportSurfaceAbove must be numbers");
  }
  return budget;
}

/**
 * Audits orphan public exports against the committed baseline budget.
 * Phase-1 warn mode never throws for threshold breaches; phase-2 fail flag does.
 * @param {object} [options]
 * @returns {object} receipt
 */
export function verifyOrphanExports(options = {}) {
  const root = options.root || ROOT;
  const budgetPath = options.budgetPath || path.join(root, "docs/quality", "l0-orphan-export-budget.json");
  const receiptPath = options.receiptPath || path.join(root, "docs/evidence", "L0_ORPHAN_EXPORT_WARN.json");
  const failOnOrphans = options.failOnOrphans === true;
  const writeReceipt = options.writeReceipt !== false;

  const budget = loadOrphanExportBudget(budgetPath);
  const inventory = buildOrphanExportInventory({ root });

  const orphanBreach = inventory.orphanPublicExports > budget.warnOrphanExportsAbove;
  const surfaceBreach = inventory.exportSurfaceSize > budget.warnExportSurfaceAbove;
  const warned = orphanBreach || surfaceBreach;

  const receipt = {
    kind: "L0_ORPHAN_EXPORT_WARN",
    schemaVersion: "1.0.0",
    phase: budget.phase,
    mode: failOnOrphans ? "fail-closed" : "warn",
    specRef: budget.specRef || "SPEC-270",
    remediationRef: budget.remediationRef || "P2-1/PR-J",
    epistemicState: warned ? "FINDINGS_IDENTIFIED" : "AUDIT_EXECUTED",
    packageName: inventory.packageName,
    exportSurfaceSize: inventory.exportSurfaceSize,
    orphanPublicExports: inventory.orphanPublicExports,
    consumedPublicExports: inventory.consumedPublicExports,
    warnOrphanExportsAbove: budget.warnOrphanExportsAbove,
    warnExportSurfaceAbove: budget.warnExportSurfaceAbove,
    orphanBreach,
    surfaceBreach,
    warned,
    exitPolicy: failOnOrphans ? "fail-closed" : "warn-only",
    orphans: inventory.orphans.map((o) => ({
      subpath: o.subpath,
      target: o.target,
      importSpec: o.importSpec,
    })),
    timestampIso: new Date().toISOString(),
  };

  if (writeReceipt) {
    fs.mkdirSync(path.dirname(receiptPath), { recursive: true });
    fs.writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, "utf8");
  }

  if (failOnOrphans && warned) {
    const err = new Error(
      `Orphan export fail-closed: orphans=${inventory.orphanPublicExports} (budget≤${budget.warnOrphanExportsAbove}), surface=${inventory.exportSurfaceSize} (budget≤${budget.warnExportSurfaceAbove})`,
    );
    err.receipt = receipt;
    throw err;
  }

  return receipt;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const failOnOrphans = process.argv.includes("--fail-on-orphans");
  const noWrite = process.argv.includes("--no-write");
  const listOrphans = process.argv.includes("--list");

  console.log("======================================================================");
  console.log(" GLORIAN SYSTEM — L0 Public Export-Surface Orphan Warn (PR-J phase-1)");
  console.log("======================================================================");
  console.log(` Mode                       : ${failOnOrphans ? "FAIL-CLOSED (phase-2 flag)" : "WARN-ONLY (phase-1)"}`);

  let receipt;
  try {
    receipt = verifyOrphanExports({ failOnOrphans, writeReceipt: !noWrite });
  } catch (err) {
    console.error(` FAIL — ${err.message}`);
    if (err.receipt?.orphans) {
      for (const row of err.receipt.orphans.slice(0, 40)) {
        console.error(`  [ORPHAN] ${row.subpath} → ${row.target}`);
      }
    }
    process.exit(1);
  }

  console.log(` Package                    : ${receipt.packageName}`);
  console.log(` Export surface size        : ${receipt.exportSurfaceSize} (warn above ${receipt.warnExportSurfaceAbove})`);
  console.log(` Orphan public exports      : ${receipt.orphanPublicExports} (warn above ${receipt.warnOrphanExportsAbove})`);
  console.log(` Consumed public exports    : ${receipt.consumedPublicExports}`);
  console.log(` Warned                     : ${receipt.warned}`);
  console.log(` Epistemic state            : ${receipt.epistemicState}`);
  console.log(` Receipt                    : ${DEFAULT_RECEIPT_PATH}${noWrite ? " (not written)" : ""}`);
  console.log("----------------------------------------------------------------------");

  if (receipt.warned) {
    console.warn(
      ` WARN — export-surface orphan ratchet breached (phase-1 advisory). orphans=${receipt.orphanPublicExports}/${receipt.warnOrphanExportsAbove} surface=${receipt.exportSurfaceSize}/${receipt.warnExportSurfaceAbove}`,
    );
    console.warn(" Phase-2 will fail-closed via --fail-on-orphans (not wired to verify:strict yet).");
  } else {
    console.log(" OK — within committed warn baselines (no new vanity export-surface growth).");
  }

  if (listOrphans) {
    console.log("Orphan public export subpaths (no in-repo package-name import consumer):");
    for (const row of receipt.orphans) {
      console.log(`  - ${row.subpath} → ${row.target}`);
    }
  }

  console.log("✅ Orphan export warn audit complete.");
  process.exit(0);
}
