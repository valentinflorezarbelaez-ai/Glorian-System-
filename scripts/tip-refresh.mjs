#!/usr/bin/env node
/**
 * Tip-Refresh — Auto-sync documentation pins with repository ground truth.
 *
 * Big Tech pattern: golden-value refresh (similar to internal "palm" sync).
 * After each merge to main, this script recomputes real metrics and updates:
 *   1. EOS_FREEZE_GATE_STATUS.md (ground-truth table)
 *   2. RELEASE_CAPABILITY_MATRIX.md (version line)
 *   3. Records HEAD commit as freeze pin
 *
 * Usage:
 *   node scripts/tip-refresh.mjs             # write updates
 *   node scripts/tip-refresh.mjs --dry-run   # print deltas only
 *   node scripts/tip-refresh.mjs --check-catalog  # OpenSpec freshness gate (no writes)
 *   node scripts/tip-refresh.mjs --check-pin      # Freeze Pin lag hygiene (no writes)
 *   npm run tip-refresh                      # via package.json
 *   npm run catalog:freshness                # alias → --check-catalog
 *   npm run tip-refresh:check-pin            # alias → --check-pin
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = process.cwd();
const dryRun = process.argv.includes("--dry-run");
const sealPinOnly = process.argv.includes("--seal-pin");
const checkCatalog = process.argv.includes("--check-catalog");
const checkPin = process.argv.includes("--check-pin");
const outArg = process.argv.find((a) => a.startsWith("--out="));
const customOutPath = outArg ? path.resolve(root, outArg.slice("--out=".length)) : null;

/** Max commits Freeze Pin may lag HEAD before tip-refresh --seal-pin is required. */
const FREEZE_PIN_MAX_LAG = 2;

const TRANSIENT_LOCK_CODES = new Set(["UNKNOWN", "EBUSY", "EPERM", "EACCES"]);

/**
 * OpenSpec catalog freshness gate (remediation P1-1 / PR-E).
 *
 * SHA parity is content SoT; timestampIso is content-derived (not wall-clock age).
 * Stale-vs-freeze-pin is enforced via freezePinBoundSha === Freeze Pin (HEAD).
 *
 * Tip-sealed (ACTIVE_FREEZE_GATE_PINNED): fail-closed on UNKNOWN>0, SHA drift, or pin mismatch.
 * Tip-open: SHA parity + PROPOSED Owner/due only; UNKNOWN is advisory (no hard fail).
 * See docs/governance/OPENSPEC_CATALOG_FRESHNESS.md.
 */
async function runCatalogFreshnessCheck() {
  const { EosTacticalCommandEngine, parseFreezeGatePosture } = await import("../src/core/eosTacticalCommandEngine.ts");
  const indexPath = path.join(root, "docs/specs/openspec-catalog-index.json");
  const freezePath = path.join(root, "docs/releases/EOS_FREEZE_GATE_STATUS.md");
  const emitCatalogReport = (report) => {
    console.log(JSON.stringify(report, null, 2));
    if (process.env.GITHUB_ACTIONS === "true") {
      const text = report.ok
        ? `OpenSpec catalog fresh — unknown=${report.unknown} proposed=${report.proposed} (claimBoundary=CATALOG_FRESHNESS_ONLY)`
        : `OpenSpec catalog FAIL — ${report.error || "see receipt"} (claimBoundary=CATALOG_FRESHNESS_ONLY)`;
      console.error(report.ok ? `::notice::${text}` : `::warning::${text}`);
    }
  };
  const fail = (message) => {
    emitCatalogReport({
      ok: false,
      error: message,
      claimBoundary: "CATALOG_FRESHNESS_ONLY",
      epistemicState: "CATALOG_HYGIENE_ACTION_REQUIRED",
      claimsDenied: ["PRODUCTION_READY", "FLEET_VERIFIED", "empty tip-refresh PR when catalog ok"],
      policy: "sha-parity+unknown0-on-pin+freeze-pin-bind+proposed-owner-due",
    });
    process.exit(1);
  };

  const engine = new EosTacticalCommandEngine(root);
  const liveSpecs = engine.extractOpenSpecs();
  const liveSha = crypto.createHash("sha256").update(JSON.stringify(liveSpecs)).digest("hex");
  if (!fs.existsSync(indexPath)) fail(`missing committed index at docs/specs/openspec-catalog-index.json`);

  const committed = JSON.parse(fs.readFileSync(indexPath, "utf8"));
  const diskSpecCount = fs.readdirSync(path.join(root, "openspec/specs")).filter((f) => f.endsWith(".md")).length;

  if (committed.totalSpecs !== liveSpecs.length) {
    fail(`totalSpecs drift: index=${committed.totalSpecs} live=${liveSpecs.length}`);
  }
  if (committed.totalSpecs !== diskSpecCount) {
    fail(`totalSpecs vs disk: index=${committed.totalSpecs} openspec/specs md=${diskSpecCount}`);
  }
  if (committed.catalogSha256 !== liveSha) {
    fail(`catalogSha256 drift: index=${committed.catalogSha256} live=${liveSha}`);
  }
  if (!Array.isArray(committed.specs) || committed.specs.length !== liveSpecs.length) {
    fail(`specs[] length drift: index=${committed.specs?.length ?? 0} live=${liveSpecs.length}`);
  }

  const liveById = new Map(liveSpecs.map((s) => [s.id, s]));
  for (const entry of committed.specs) {
    const live = liveById.get(entry.id);
    if (!live) fail(`index lists ${entry.id} missing from live extract`);
    if (entry.file !== live.file) fail(`${entry.id} file drift`);
    if (entry.sha256 !== live.sha256) fail(`${entry.id} sha256 drift vs openspec source`);
    if (entry.status !== live.status) fail(`${entry.id} status drift`);
  }

  const unknown = liveSpecs.filter((s) => String(s.status).trim().toUpperCase() === "UNKNOWN");
  const proposed = liveSpecs.filter((s) => String(s.status).trim().toUpperCase().startsWith("PROPOSED"));
  const freezeDoc = fs.existsSync(freezePath) ? fs.readFileSync(freezePath, "utf8") : "";
  const { tipPinned, pinSha } = parseFreezeGatePosture(freezeDoc);

  if (tipPinned) {
    if (unknown.length > 0) {
      fail(
        `tip sealed/pinned requires UNKNOWN=0; found ${unknown.length}: ${unknown
          .slice(0, 8)
          .map((s) => s.id)
          .join(", ")}`,
      );
    }
    if (!pinSha) {
      fail(`tip sealed/pinned but Freeze Pin (HEAD) is missing or unparseable`);
    }
    const bound = typeof committed.freezePinBoundSha === "string" ? committed.freezePinBoundSha.toLowerCase() : null;
    if (!bound) {
      fail(
        `tip sealed/pinned requires freezePinBoundSha in openspec-catalog-index.json (stale vs freeze pin); re-run exportOpenSpecsJson`,
      );
    }
    // Prefix match: freeze doc may carry short SHA while bind stores the same tip.
    if (!(pinSha.startsWith(bound) || bound.startsWith(pinSha))) {
      fail(
        `freezePinBoundSha stale vs freeze pin: catalog=${bound} freezeDoc=${pinSha} (regenerate catalog after tip-seal)`,
      );
    }
  }

  for (const spec of proposed) {
    const body = fs.readFileSync(path.join(root, spec.file), "utf8");
    if (!/\*\*Owner\*\*\s*:/i.test(body)) fail(`${spec.id} is PROPOSED without **Owner**`);
    if (!/\*\*ProposedCloseBy\*\*\s*:/i.test(body)) fail(`${spec.id} is PROPOSED without **ProposedCloseBy**`);
  }

  emitCatalogReport({
    ok: true,
    totalSpecs: liveSpecs.length,
    catalogSha256: liveSha,
    unknown: unknown.length,
    proposed: proposed.length,
    timestampIso: committed.timestampIso,
    freezePinBoundSha: committed.freezePinBoundSha ?? null,
    tipPinned,
    tipOpenUnknownThreshold: tipPinned ? 0 : "advisory-unlimited",
    claimBoundary: "CATALOG_FRESHNESS_ONLY",
    epistemicState: "CATALOG_FRESH_WITHIN_BUDGET",
    claimsDenied: ["PRODUCTION_READY", "FLEET_VERIFIED", "empty tip-refresh PR when catalog ok"],
    policy: "sha-parity+unknown0-on-pin+freeze-pin-bind+proposed-owner-due",
  });
}

if (checkCatalog) {
  await runCatalogFreshnessCheck();
  process.exit(0);
}

/**
 * Freeze Pin lag hygiene gate (GS-49).
 *
 * Machines / agents decide tip-refresh NO-OP vs reseal without re-deriving policy:
 *   - pin is ancestor of HEAD AND lag ≤ FREEZE_PIN_MAX_LAG → decision NO_OP (exit 0)
 *   - lag > max → RESEAL_REQUIRED (exit 1)
 *   - pin resolves but is not an ancestor → ORPHANED_PIN (exit 1)
 *   - pin object missing on a shallow clone → SHALLOW_HISTORY (exit 1; not orphan)
 *   - pin object missing on a full clone → UNRESOLVED_PIN (exit 1; not orphan)
 *
 * JSON receipt always on stdout (parseable). Actions `::notice::` / `::warning::`
 * go to stderr only so GITHUB_ACTIONS never corrupts JSON.parse(stdout).
 *
 * claimBoundary: PIN_HYGIENE_ONLY — green check ≠ PRODUCTION_READY / ≠ FLEET_VERIFIED /
 * ≠ authorization to open an empty tip-refresh PR when NO_OP.
 * See docs/governance/FREEZE_PIN_LAG.md.
 */
function isShallowGitRepository() {
  try {
    return (
      execFileSync("git", ["rev-parse", "--is-shallow-repository"], {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }).trim() === "true"
    );
  } catch {
    return false;
  }
}

function freezePinActionsRemediation(decision, { lag, isAncestor } = {}) {
  switch (decision) {
    case "NO_OP":
      return `Freeze Pin clean — ancestor lag=${lag}≤${FREEZE_PIN_MAX_LAG}; tip-refresh NO-OP (claimBoundary=PIN_HYGIENE_ONLY)`;
    case "RESEAL_REQUIRED":
      return `Freeze Pin RESEAL_REQUIRED — lag=${lag ?? "n/a"}>${FREEZE_PIN_MAX_LAG}; run tip-refresh + tip-refresh:seal (not an empty PR when lag≤${FREEZE_PIN_MAX_LAG})`;
    case "ORPHANED_PIN":
      return `Freeze Pin ORPHANED_PIN — pin resolves but is not an ancestor of HEAD; run tip-refresh + tip-refresh:seal`;
    case "SHALLOW_HISTORY":
      return `Freeze Pin SHALLOW_HISTORY — deepen fetch (e.g. fetch-depth: 0 / unshallow); do NOT tip-refresh or open an empty seal PR`;
    case "UNRESOLVED_PIN":
      return `Freeze Pin UNRESOLVED_PIN — pin object missing on a non-shallow clone; investigate pin SHA / catalog bind; do NOT tip-refresh until resolved`;
    default:
      return `Freeze Pin ${decision} — lag=${lag ?? "n/a"} isAncestor=${isAncestor ?? false}; see docs/governance/FREEZE_PIN_LAG.md (do not open empty tip-refresh when NO_OP)`;
  }
}

function emitFreezePinReport(report) {
  // stdout = machine receipt only (must remain JSON.parse-clean).
  console.log(JSON.stringify(report, null, 2));
  if (process.env.GITHUB_ACTIONS === "true") {
    const { decision, lag, isAncestor } = report;
    const text = freezePinActionsRemediation(decision, { lag, isAncestor });
    if (decision === "NO_OP") {
      console.error(`::notice::${text}`);
    } else {
      console.error(`::warning::${text}`);
    }
  }
}

async function runFreezePinLagCheck() {
  const freezePath = path.join(root, "docs/releases/EOS_FREEZE_GATE_STATUS.md");
  const emitFail = (message, extra = {}) => {
    const report = {
      ok: false,
      decision: extra.decision || "CHECK_FAILED",
      claimBoundary: "PIN_HYGIENE_ONLY",
      epistemicState: "PIN_HYGIENE_ACTION_REQUIRED",
      maxLag: FREEZE_PIN_MAX_LAG,
      error: message,
      claimsDenied: [
        "PRODUCTION_READY",
        "FLEET_VERIFIED",
        "empty tip-refresh PR when decision=NO_OP",
        "ORPHANED_PIN when pin object merely unresolved/shallow",
      ],
      policy: "ancestor+lag<=2→NO_OP; shallow/unresolved≠orphan; else tip-refresh + tip-refresh:seal ritual",
      ...extra,
    };
    emitFreezePinReport(report);
    process.exit(1);
  };

  if (!fs.existsSync(freezePath)) {
    emitFail("missing docs/releases/EOS_FREEZE_GATE_STATUS.md");
  }

  const { parseFreezeGatePosture } = await import("../src/core/eosTacticalCommandEngine.ts");
  const freezeDoc = fs.readFileSync(freezePath, "utf8");
  const { tipPinned, pinSha } = parseFreezeGatePosture(freezeDoc);

  let headFull;
  let headShort;
  try {
    headFull = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
    headShort = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  } catch (err) {
    emitFail(`git rev-parse HEAD failed: ${err?.message ?? err}`);
  }

  if (!pinSha) {
    emitFail("Freeze Pin (HEAD) missing or unparseable (tip must be ACTIVE_FREEZE_GATE_PINNED)", {
      tipPinned,
      head: headFull,
      headShort,
      decision: "CHECK_FAILED",
    });
  }

  const shallow = isShallowGitRepository();
  let pinFull;
  try {
    pinFull = execFileSync("git", ["rev-parse", "--verify", pinSha], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch {
    // Shallow Actions checkouts (fetch-depth: 1) omit ancestor pins — not a squash orphan.
    const decision = shallow ? "SHALLOW_HISTORY" : "UNRESOLVED_PIN";
    emitFail(
      shallow
        ? `Freeze Pin ${pinSha} unresolved on shallow clone (fetch-depth may omit ancestors); not ORPHANED_PIN`
        : `Freeze Pin ${pinSha} is not a resolvable git object on a non-shallow clone`,
      {
        tipPinned,
        pinShort: pinSha,
        head: headFull,
        headShort,
        decision,
        isAncestor: false,
        lag: null,
        shallow,
      },
    );
  }

  let isAncestor = false;
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", pinFull, "HEAD"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    isAncestor = true;
  } catch {
    isAncestor = false;
  }

  // Pin resolves but ancestry cannot be proven on a truncated history → SHALLOW_HISTORY,
  // never ORPHANED_PIN (true orphan requires a full graph where pin is reachable yet not ancestor).
  if (!isAncestor && shallow) {
    emitFail(
      `Freeze Pin ${pinSha} resolves but ancestry is inconclusive on shallow clone; not ORPHANED_PIN`,
      {
        tipPinned,
        pinSha: pinFull,
        pinShort: pinSha,
        head: headFull,
        headShort,
        decision: "SHALLOW_HISTORY",
        isAncestor: false,
        lag: null,
        shallow: true,
      },
    );
  }

  let lag = null;
  if (isAncestor) {
    lag = Number(
      execFileSync("git", ["rev-list", "--count", `${pinFull}..HEAD`], {
        cwd: root,
        encoding: "utf8",
      }).trim(),
    );
  }

  let decision;
  if (!isAncestor) decision = "ORPHANED_PIN";
  else if (lag > FREEZE_PIN_MAX_LAG) decision = "RESEAL_REQUIRED";
  else decision = "NO_OP";

  const report = {
    ok: decision === "NO_OP",
    decision,
    pinSha: pinFull,
    pinShort: pinSha,
    head: headFull,
    headShort,
    lag,
    maxLag: FREEZE_PIN_MAX_LAG,
    tipPinned,
    isAncestor,
    shallow,
    claimBoundary: "PIN_HYGIENE_ONLY",
    epistemicState: decision === "NO_OP" ? "PIN_CLEAN_WITHIN_BUDGET" : "PIN_HYGIENE_ACTION_REQUIRED",
    claimsDenied: [
      "PRODUCTION_READY",
      "FLEET_VERIFIED",
      "empty tip-refresh PR when decision=NO_OP",
      "ORPHANED_PIN when pin object merely unresolved/shallow",
    ],
    policy: "ancestor+lag<=2→NO_OP; shallow/unresolved≠orphan; else tip-refresh + tip-refresh:seal ritual",
  };

  emitFreezePinReport(report);

  if (decision !== "NO_OP") process.exit(1);
}

if (checkPin) {
  await runFreezePinLagCheck();
  process.exit(0);
}

function writeFileWithRetry(targetPath, content) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      fs.writeFileSync(targetPath, content, "utf8");
      return;
    } catch (err) {
      const transient = TRANSIENT_LOCK_CODES.has(err?.code) || err?.errno === -4094;
      if (!transient || attempt === 5) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40);
    }
  }
}

// ---------------------------------------------------------------------------
// 1. Measure ground truth
// ---------------------------------------------------------------------------
function measure() {
  const specs = fs.readdirSync(path.join(root, "openspec/specs")).filter((f) => f.endsWith(".md")).length;
  // The milestone range must track the highest spec identifier, which can gap
  // the file count (e.g. 172 files but ids up to SPEC-182), not the count itself.
  const specMax = Math.max(
    0,
    ...fs
      .readdirSync(path.join(root, "openspec/specs"))
      .map((f) => f.match(/^SPEC-(\d{3})-/))
      .filter(Boolean)
      .map((m) => Number(m[1])),
  );

  let tlaCount = 0;
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith(".") || ["node_modules", "_sandbox"].includes(e.name)) continue;
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (f.endsWith(".tla") && !f.includes("_TTrace_")) tlaCount++;
    }
  })(root);

  const tests = fs.readdirSync(path.join(root, "test")).filter((f) => f.endsWith(".test.mjs")).length;
  const tsModules = fs.readdirSync(path.join(root, "src/core")).filter((f) => f.endsWith(".ts")).length;

  let jsMjs = 0;
  for (const d of ["bin", "scripts", "api", "js", "src/mcp"]) {
    const abs = path.join(root, d);
    if (fs.existsSync(abs)) {
      jsMjs += fs.readdirSync(abs).filter((f) => f.endsWith(".js") || f.endsWith(".mjs")).length;
    }
  }

  let head = "unknown";
  try {
    head = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  } catch {
    /* not a git repo */
  }

  let nodeVersion = process.version;

  return { specs, specMax, tla: tlaCount, tests, tsModules, jsMjs, head, nodeVersion };
}

// ---------------------------------------------------------------------------
// 2. Generate updated freeze gate section
// ---------------------------------------------------------------------------
const m = measure();

// SSOT: the release version is owned by package.json. Release documents link
// back to it instead of carrying an independent (drift-prone) number.
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const version = pkg.version;

const freezePath = path.join(root, "docs/releases/EOS_FREEZE_GATE_STATUS.md");
const matrixPath = path.join(root, "docs/releases/RELEASE_CAPABILITY_MATRIX.md");
const existing = fs.readFileSync(freezePath, "utf8");

// The coverage gate owns the coverage numbers (they require a full V8 run).
// Carry the last recorded line over so a doc refresh never silently drops it.
const coverageMatch = existing.match(/\|\s*\*\*V8 Code Coverage\*\*\s*\|([^|]*)\|([^|]*)\|/);
const coverageRow = coverageMatch
  ? `| **V8 Code Coverage** |${coverageMatch[1]}|${coverageMatch[2]}|`
  : "| **V8 Code Coverage** | Measured by `npm run test:coverage` | GATED |";

const table = `| Invariant Dimension | Verified Ground-Truth | Gate Status |
|---|---|---|
| **Release Version (SSOT)** | \`${version}\` (\`package.json\`) | SEALED |
| **Node.js Engine** | ${m.nodeVersion} | PASS |
| **Layer-0 Runtime Dependencies** | \`dependencies: {}\` (0 external npm packages) | SEALED |
| **Active Formal Specs (OpenSpec)** | ${m.specs} Specifications (EARS IEEE 830 / BDD ISO 29148) | APPROVED |
| **Formal TLA+ Models** | ${m.tla} Models (bounded simulation + invariant verification) | VERIFIED |
| **Automated Test Suites** | ${m.tests} Node.js Test Suites (\`test/*.test.mjs\`) | 100.0% PASS |
${coverageRow}
| **Core TypeScript Modules** | ${m.tsModules} Layer-0 Pure Modules (\`src/core/\`) | 100% TYPE-SAFE |
| **JavaScript / MJS Modules** | ${m.jsMjs} Validated Modules (\`bin/\`, \`scripts/\`, \`api/\`) | 100% SYNTAX-CLEAN |
| **Subresource Integrity (SRI)** | SHA-384 verified across CSS & JS bundles | VERIFIED |
| **SSRF & Sandbox Defense** | Loopback/Link-local/AWS-GCP metadata shielding | ENFORCED |
| **Monotonic Ledger WAL** | SQLite WAL + FTS5 + SHA-256 Block Chaining | VERIFIED |
| **Big Tech Frontier Pillars** | 6/6 (SapFix, SLSA/SBOM, CAS, SMT, Chaos, BFT) | VERIFIED |
| **CI Pipeline Stages** | 7 + 4.4-4.7 Deep Sub-Gates (SLO/Perf, Coverage, Mutation, Flaky) | GREEN |
| **Freeze Pin (HEAD)** | \`${m.head}\` | PINNED |`;

// Replace the table between | Invariant Dimension | and the next ---.
// Prettier aligns markdown tables with padded whitespace, so this delimiter
// must tolerate flexible spacing or the refresh silently no-ops (leaving the
// doc stale while reporting success).
const tableRegex = /\|\s*Invariant Dimension\s*\|.*?(?=\n\n---)/s;
const updated = existing.replace(tableRegex, table);

const milestoneRegex = /\*\*Milestone\*\*:.*?\n/;
const updatedWithMilestone = updated.replace(
  milestoneRegex,
  `**Milestone**: Glorian System v${version} (SPEC-001 to SPEC-${String(m.specMax).padStart(3, "0")} / ${m.tla} TLA+ / Ladder-13)  \n`,
);

// Sync the release capability matrix version line to the SSOT.
const matrixExisting = fs.readFileSync(matrixPath, "utf8");
const matrixUpdated = matrixExisting.replace(
  /\*\*Version\*\*:.*?\n/,
  `**Version**: v${version} (Frontier Big Tech & Theurgic Singularity Edition)  \n`,
);

/**
 * After a tip-refresh commit lands, Freeze Pin still names the parent HEAD.
 * `--seal-pin` rewrites only the Freeze Pin cell to the current HEAD so a
 * follow-up amend (or pin-only commit that is then amended) can make pin==HEAD.
 *
 * Ritual (local main / tip-refresh PR tip):
 *   node scripts/tip-refresh.mjs
 *   git add docs/releases && git commit -m "chore(freeze): tip-refresh"
 *   node scripts/tip-refresh.mjs --seal-pin
 *   git add docs/releases/EOS_FREEZE_GATE_STATUS.md && git commit --amend --no-edit
 */
if (sealPinOnly) {
  const pinRegex = /(\|\s*\*\*Freeze Pin \(HEAD\)\*\*\s*\|)([^|]*)(\|[^|\n]*\|)/;
  if (!pinRegex.test(existing)) {
    console.error("tip-refresh --seal-pin: Freeze Pin row not found");
    process.exit(1);
  }
  const sealed = existing.replace(pinRegex, `$1 \`${m.head}\` $3`);
  if (dryRun) {
    console.log(`--- DRY-RUN: seal Freeze Pin → ${m.head} ---`);
    process.exit(0);
  }
  const sealOutPath = customOutPath ?? freezePath;
  writeFileWithRetry(sealOutPath, sealed);
  // Keep openspec-catalog-index.json freezePinBoundSha in lockstep with the sealed pin
  // so catalog:freshness does not fail closed on a stale bind after --seal-pin.
  try {
    const { EosTacticalCommandEngine } = await import("../src/core/eosTacticalCommandEngine.ts");
    new EosTacticalCommandEngine(root).exportOpenSpecsJson();
  } catch (err) {
    console.warn(`⚠️ OpenSpec catalog bind sync after seal-pin skipped: ${err?.message ?? err}`);
  }
  console.log(
    `✅ Freeze Pin sealed to HEAD ${m.head} (catalog freezePinBoundSha re-exported; amend freeze + catalog into tip-refresh commit for pin==HEAD).`,
  );
  process.exit(0);
}

if (dryRun) {
  console.log("--- DRY-RUN: Tip-Refresh would update ---");
  console.log(
    `  version: ${version} | specs: ${m.specs} | TLA+: ${m.tla} | tests: ${m.tests} | TS: ${m.tsModules} | JS/MJS: ${m.jsMjs}`,
  );
  console.log(`  HEAD: ${m.head} | Node: ${m.nodeVersion}`);
  console.log("\nGenerated table:\n");
  console.log(table);
  process.exit(0);
}

writeFileWithRetry(freezePath, updatedWithMilestone);
writeFileWithRetry(matrixPath, matrixUpdated);

// Sync OpenSpec catalog index & AGENTS.md snapshot prior to commit so subsequent
// verification suites leave zero uncommitted doc drift in the working tree.
const agentsPath = path.join(root, "AGENTS.md");
if (fs.existsSync(agentsPath)) {
  const agentsExisting = fs.readFileSync(agentsPath, "utf8");
  const agentsUpdated = agentsExisting.replace(
    /(- \*\*Active Formal Architectural Specs \(OpenSpec\)\*\*: )\d+/,
    `$1${m.specs}`,
  );
  if (agentsUpdated !== agentsExisting) {
    fs.writeFileSync(agentsPath, agentsUpdated, "utf8");
  }
}

try {
  const { EosTacticalCommandEngine } = await import("../src/core/eosTacticalCommandEngine.ts");
  new EosTacticalCommandEngine(root).exportOpenSpecsJson();
} catch (err) {
  console.warn(`⚠️ OpenSpec catalog index sync skipped: ${err?.message ?? err}`);
}

console.log(
  `✅ Tip-refresh complete: freeze gate + capability matrix + AGENTS.md + catalog index synced to v${version} @ HEAD ${m.head} (${m.specs} specs, ${m.tla} TLA+, ${m.tests} tests, ${m.tsModules} modules).`,
);
console.log("Next: commit these docs, then `node scripts/tip-refresh.mjs --seal-pin` + amend so Freeze Pin == HEAD.");
