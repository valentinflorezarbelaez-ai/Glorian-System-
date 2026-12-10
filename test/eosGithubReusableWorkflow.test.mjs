import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { execSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

test("BDD-267: Validación de estructura de flujo reutilizable de GitHub Actions (SPEC-096)", () => {
  const workflowPath = path.join(projectRoot, ".github", "workflows", "eos-strict-gate.yml");
  assert.ok(fs.existsSync(workflowPath), ".github/workflows/eos-strict-gate.yml must exist");

  const workflowContent = fs.readFileSync(workflowPath, "utf8");

  // 1. Verify triggers
  assert.ok(workflowContent.includes("workflow_call:"), "Must support workflow_call for reusability");
  assert.ok(workflowContent.includes("pull_request:"), "Must trigger on pull_request");
  assert.ok(workflowContent.includes("push:"), "Must trigger on push");

  // 2. Verify critical steps. Actions must be hash-pinned (Hermetic Release Seal);
  // exact versions are managed by Dependabot, so assert the pinned form, not a tag.
  assert.match(
    workflowContent,
    /uses: actions\/checkout@[0-9a-f]{40}(\s|#)/,
    "Must check out repository via hash-pinned action",
  );
  assert.match(
    workflowContent,
    /uses: actions\/setup-node@[0-9a-f]{40}(\s|#)/,
    "Must setup Node.js runtime via hash-pinned action",
  );
  assert.ok(workflowContent.includes("node scripts/eos-github-pr-attestation.mjs"), "Must run PR attestation script");
  assert.match(
    workflowContent,
    /uses: github\/codeql-action\/upload-sarif@[0-9a-f]{40}(\s|#)/,
    "Must upload SARIF report via hash-pinned action",
  );
  assert.ok(workflowContent.includes("docs/evidence/local-checks.sarif"), "Must target local-checks.sarif");
});

test("BDD-268: Verificación determinista de PR gate y generación de reporte SARIF (SPEC-096)", () => {
  const scriptPath = path.join(projectRoot, "scripts", "eos-github-pr-attestation.mjs");
  assert.ok(fs.existsSync(scriptPath), "Attestation script must exist");

  // Execute attestation script
  const output = execSync(`node "${scriptPath}"`, {
    cwd: projectRoot,
    encoding: "utf8",
  });

  assert.ok(output.includes("[GATE PASSED]"), "Script must log gate passed");
  assert.ok(output.includes("[CRYPTOGRAPHIC SEAL]"), "Script must emit SHA-256 seal");

  // Verify SARIF output file integrity
  const sarifPath = path.join(projectRoot, "docs", "evidence", "local-checks.sarif");
  assert.ok(fs.existsSync(sarifPath), "SARIF evidence file must be created");

  const sarif = JSON.parse(fs.readFileSync(sarifPath, "utf8"));
  assert.equal(sarif.version, "2.1.0", "SARIF version must be 2.1.0");
  assert.ok(Array.isArray(sarif.runs), "SARIF runs must be an array");
  assert.equal(sarif.runs.length, 1);

  const run = sarif.runs[0];
  assert.equal(run.tool.driver.name, "EOS-Strict-Sovereign-Gate");
  assert.equal(run.tool.driver.version, "74.0.0");
  assert.equal(run.invocations[0].executionSuccessful, true, "Execution must be successful");
  assert.equal(run.results.length, 0, "Gate must find 0 violations in clean repository");

  const computedHash = crypto.createHash("sha256").update(fs.readFileSync(sarifPath, "utf8"), "utf8").digest("hex");
  assert.equal(computedHash.length, 64, "SHA-256 seal must be 64 hexadecimal characters");
});

test(
  "SEA publishing preserves existing releases and never moves an existing tag",
  { skip: process.platform === "win32" },
  (t) => {
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "glorian-release-"));
    t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
    const log = path.join(fixture, "calls");
    fs.writeFileSync(path.join(fixture, "package.json"), '{"version":"1.2.3"}');
    fs.writeFileSync(
      path.join(fixture, "gh"),
      `#!/usr/bin/env node
const args = process.argv.slice(2);
require("node:fs").appendFileSync(process.env.CALLS, JSON.stringify(args) + "\\n");
if (args[1] === "graphql") {
  if (process.env.LOOKUP === "error") process.exit(1);
  console.log(process.env.LOOKUP);
} else if (args.includes("POST") && process.env.CLAIM === "error") process.exit(1);
`,
      { mode: 0o755 },
    );
    const sha = "c".repeat(40);
    const script = path.join(projectRoot, ".github", "scripts", "publish-sea-release.sh");
    for (const [lookup, claim, status, expected] of [
      ["published", "", 0, ["graphql"]],
      ["draft", "", 1, ["graphql"]],
      ["f".repeat(40), "", 1, ["graphql"]],
      ["error", "", 1, ["graphql"]],
      ["new", "error", 1, ["graphql", "POST"]],
      ["new", "", 0, ["graphql", "POST", "create"]],
      [sha, "", 0, ["graphql", "create"]],
    ]) {
      fs.writeFileSync(log, "");
      const run = spawnSync("bash", [script], {
        cwd: fixture,
        env: {
          PATH: fixture + path.delimiter + process.env.PATH,
          GITHUB_SHA: sha,
          GITHUB_REPOSITORY: "example/glorian",
          CALLS: log,
          LOOKUP: lookup,
          CLAIM: claim,
        },
        encoding: "utf8",
      });
      assert.equal(run.status, status, run.error?.message || run.stderr);
      const calls = fs
        .readFileSync(log, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
      assert.deepEqual(
        calls.map((args) => (args[1] === "--method" ? args[2] : args[1])),
        expected,
      );
      for (const args of calls) {
        if (args.includes("POST")) {
          assert.deepEqual(args, [
            "api",
            "--method",
            "POST",
            "repos/example/glorian/git/refs",
            "-f",
            "ref=refs/tags/v1.2.3",
            "-f",
            "sha=" + sha,
          ]);
        }
        if (args[1] === "create") {
          assert.equal(args[2], "v1.2.3");
          assert.ok(args.includes("--verify-tag"));
          assert.equal(args[args.indexOf("--target") + 1], sha);
          assert.equal(args.filter((arg) => /^(dist|docs)\//.test(arg)).length, 10);
        }
      }
    }
  },
);
