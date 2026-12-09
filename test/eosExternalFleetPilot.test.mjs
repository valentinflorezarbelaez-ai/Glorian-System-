/**
 * Test Suite: External Fleet Lifecycle Pilot Benchmark (SPEC-124 / T4)
 * Exercises real ephemeral `git clone` -> `inspect/plan/guard/start/commit/validate/review/tamper-reject/apply/revert/close`
 * across synthetic temporary repositories with complete cleanup under `os.tmpdir()`.
 */

import "./lib/testEvidence.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EosContainerSandbox } from "../src/core/eosContainerSandbox.ts";
import {
  DEFAULT_PILOT_RECEIPT_PATH,
  getDefaultFleetTargets,
  runExternalFleetPilot,
} from "../scripts/run-external-fleet-pilot.mjs";

const pilotScript = fileURLToPath(new URL("../scripts/run-external-fleet-pilot.mjs", import.meta.url));

function createTempRepo(parentDir, name, files) {
  const repoDir = path.join(parentDir, name);
  fs.mkdirSync(repoDir, { recursive: true });
  execFileSync("git", ["init", "-b", "main"], { cwd: repoDir, stdio: "ignore" });
  execFileSync("git", ["config", "user.name", "Pilot Test"], { cwd: repoDir, stdio: "ignore" });
  execFileSync("git", ["config", "user.email", "test@glorian.local"], { cwd: repoDir, stdio: "ignore" });
  for (const [relPath, content] of Object.entries(files)) {
    const absPath = path.join(repoDir, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, content, "utf8");
  }
  execFileSync("git", ["add", "-A"], { cwd: repoDir, stdio: "ignore" });
  execFileSync("git", ["commit", "-m", "chore: seed pilot repository"], { cwd: repoDir, stdio: "ignore" });
  return repoDir;
}

test("BDD-1201: runExternalFleetPilot exercises full lifecycle, tamper rejection, and reversibility on 2 isolated repos", async (t) => {
  const scratch = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), "eos-pilot-fixture-"));
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 }));

  const nodeRepo = createTempRepo(scratch, "node-sample", {
    "package.json": JSON.stringify({ name: "node-sample", scripts: { test: 'node -e "process.exit(0)"' } }, null, 2),
    "src/index.js": "export function ping() {\n  return 'pong';\n}\n",
  });
  const staticRepo = createTempRepo(scratch, "static-sample", {
    "index.html": "<!doctype html><html><body>Hello</body></html>\n",
    "app.js": "export const ready = true;\n",
  });

  const receiptPath = path.join(scratch, "EXTERNAL_FLEET_PILOT_RECEIPT.json");
  const receipt = await runExternalFleetPilot({
    writeReceipt: true,
    receiptPath,
    doctorOverride: {
      ready: false,
      image: null,
      runtimes: [],
      gvisorAvailable: false,
      message: "Synthetic Docker-offline pilot verification",
    },
    targets: [
      { id: "node-sample", name: "Node Sample", cloneSource: nodeRepo, sourceType: "temp_fixture" },
      { id: "static-sample", name: "Static Sample", cloneSource: staticRepo, sourceType: "temp_fixture" },
    ],
  });

  assert.equal(receipt.environment.validationBackend, "HOST_SUBPROCESS_DOCKER_OFFLINE");
  assert.equal(receipt.summary.repositoriesTested, 2);
  assert.equal(receipt.summary.lifecyclePassCount, 2);
  assert.equal(receipt.summary.tamperRejectionsVerified, 2);
  assert.equal(receipt.summary.reversibilityPassCount, 2);
  assert.equal(receipt.summary.worktreeCleanupCount, 2);
  assert.ok(fs.existsSync(receiptPath), "Pilot receipt must be written to requested output path");

  for (const repo of receipt.repositories) {
    assert.equal(repo.passed, true);
    assert.equal(repo.tamperRejected, true);
    assert.equal(repo.appliedFastForwardVerified, true);
    assert.equal(repo.reversibilityVerified, true);
    assert.equal(repo.worktreeRemoved, true);
    assert.equal(/^[a-f0-9]{64}$/.test(repo.reviewedDiffSha256), true);
    assert.ok(repo.timingsMs.total > 0);
  }
});

test("local Docker pilot reports missing prerequisites before cloning and rejects ambiguous CLI arguments", () => {
  const env = { ...process.env };
  delete env.EOS_SANDBOX_IMAGE;
  const run = (...args) => spawnSync(process.execPath, [pilotScript, ...args], { encoding: "utf8", env });
  const absent = run("--docker-repo", "unused path with spaces");
  assert.equal(absent.status, 1);
  assert.match(absent.stderr, /Docker is required.*EOS_SANDBOX_IMAGE/);
  assert.doesNotMatch(absent.stdout, /PASS/);
  for (const args of [
    ["--docker-repo"],
    ["--docker-repo", "--live-fleet"],
    ["--docker-repo", ".", "--write-receipt"],
  ]) {
    const invalid = run(...args);
    assert.equal(invalid.status, 2);
    assert.match(invalid.stderr, /Usage:/);
  }
});

test("local Docker pilot requests the image's Node executable and requires a sandbox receipt", async (t) => {
  const scratch = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), "eos-pilot-docker-fixture-"));
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 }));
  const dockerRepo = createTempRepo(scratch, "local source", { "index.html": "<title>Pilot</title>" });
  const head = () => execFileSync("git", ["rev-parse", "HEAD"], { cwd: dockerRepo, encoding: "utf8" }).trim();
  const originalHead = head();
  const receiptPath = path.join(scratch, "mock-sandbox-receipt.json");
  t.mock.method(EosContainerSandbox.prototype, "doctor", () => ({ ready: true, message: "Test double" }));
  let writeReceipt = true;
  t.mock.method(EosContainerSandbox.prototype, "run", async (options) => {
    assert.equal(options.command, "node");
    assert.equal(options.applyChanges, false);
    assert.equal(fs.existsSync(path.join(options.worktreePath, ".eos-pilot-probe.json")), true);
    if (writeReceipt) fs.writeFileSync(receiptPath, JSON.stringify({ status: "COMPLETED" }));
    return { success: true, status: "COMPLETED", receiptPath: writeReceipt ? receiptPath : null };
  });
  const report = await runExternalFleetPilot({ dockerRepo });
  assert.equal(report.environment.validationBackend, "DOCKER_ENGINE");
  assert.equal(report.summary.lifecyclePassCount, 1);
  assert.equal(report.repositories[0].sandboxReceiptPath, receiptPath);
  writeReceipt = false;
  await assert.rejects(runExternalFleetPilot({ dockerRepo }), /did not produce a sandbox receipt/);
  assert.equal(head(), originalHead);
  assert.equal(execFileSync("git", ["status", "--porcelain"], { cwd: dockerRepo, encoding: "utf8" }), "");
  assert.equal(fs.existsSync(path.join(dockerRepo, ".eos")), false);
  assert.equal(fs.existsSync(path.join(dockerRepo, ".worktrees")), false);
});

test("pilot CLI previews fleet and local targets with filesystem writes and child processes disabled", () => {
  const preview = (...args) => {
    const result = spawnSync(process.execPath, ["--permission", "--allow-fs-read=*", pilotScript, ...args], {
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /DRY_RUN/);
    assert.doesNotMatch(result.stdout, /\bPASS\b|Sandbox receipt:/);
    return result.stdout;
  };
  const fleet = preview("--dry-run");
  for (const target of getDefaultFleetTargets()) assert.ok(fleet.includes(target.cloneSource));
  const withReceipt = preview("--live-fleet", "--write-receipt", "--dry-run");
  assert.ok(withReceipt.includes(DEFAULT_PILOT_RECEIPT_PATH));
  const localRepo = path.join(os.tmpdir(), "preview only", "PTG");
  const local = preview("--dry-run", "--docker-repo", localRepo);
  assert.ok(local.includes(localRepo));
  assert.doesNotMatch(local, /Trading Family Office/);
});

test("programmatic dry run returns the configured targets before inspecting Docker or writing evidence", async (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "glorian-preview-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const receiptPath = path.join(temp, "receipt.json");
  fs.writeFileSync(receiptPath, "prior receipt");
  const targets = [{ id: "fixture", name: "Preview fixture", cloneSource: path.join(temp, "source") }];
  t.mock.method(EosContainerSandbox.prototype, "doctor", () =>
    assert.fail("a preview must return before Docker discovery"),
  );
  const preview = await runExternalFleetPilot({
    dryRun: true,
    targets,
    writeReceipt: true,
    receiptPath,
  });
  assert.equal(preview.mode, "DRY_RUN");
  assert.deepEqual(preview.targets, targets);
  assert.equal(preview.plannedReceiptPath, receiptPath);
  assert.equal(fs.readFileSync(receiptPath, "utf8"), "prior receipt");
});

test("pilot CLI rejects conflicting or unknown execution flags before running", () => {
  for (const args of [
    ["--live-fleet", "--dryrun"],
    ["--write-receipt"],
    ["--dry-run", "--live-fleet", "--docker-repo", "."],
    ["--docker-repo", ".", "--docker-repo", "elsewhere"],
    ["--dry-run", "unexpected"],
  ]) {
    const result = spawnSync(process.execPath, ["--permission", "--allow-fs-read=*", pilotScript, ...args], {
      encoding: "utf8",
    });
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /Usage:/);
  }
});
