/**
 * Contract tests — fleet posture CONTROL_PLANE_ONLY vs FLEET_VERIFIED (P1-2 / PR-G).
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateFleetPosture, fleetPostureReceiptFields } from "../src/core/eosFleetPathResolver.ts";
import { EosFleetDogfoodingEngine } from "../src/core/eosFleetDogfoodingEngine.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

function makeSiblingCheckout(rootDir, name) {
  const dir = path.join(rootDir, name);
  fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
  fs.writeFileSync(path.join(dir, "package.json"), `${JSON.stringify({ name }, null, 2)}\n`, "utf8");
  return dir;
}

test("BDD-PR-G-001: GIVEN unset EOS_FLEET_*_PATH WHEN posture evaluated THEN CONTROL_PLANE_ONLY and fleetLiveAudit false", () => {
  const projects = [
    { id: "eos-system", localPathEnv: "EOS_FLEET_EOS_SYSTEM_PATH" },
    { id: "crud-slack", localPathEnv: "EOS_FLEET_CRUD_SLACK_PATH", resolvedLocalDir: "Crud-slack" },
  ];
  const env = { ...process.env };
  delete env.EOS_FLEET_EOS_SYSTEM_PATH;
  delete env.EOS_FLEET_CRUD_SLACK_PATH;

  const snapshot = evaluateFleetPosture(projectRoot, projects, env);
  assert.equal(snapshot.posture, "CONTROL_PLANE_ONLY");
  assert.equal(snapshot.fleetLiveAudit, false);
  assert.ok(snapshot.envPathsUnset.includes("EOS_FLEET_CRUD_SLACK_PATH"));
  assert.ok(snapshot.envPathsUnset.includes("EOS_FLEET_EOS_SYSTEM_PATH"));

  const fields = fleetPostureReceiptFields(snapshot);
  assert.equal(fields.posture, "CONTROL_PLANE_ONLY");
  assert.equal(fields.fleetLiveAudit, false);
  assert.ok(fields.envPathsUnsetCount >= 1);
});

test("BDD-PR-G-002: GIVEN mounted paths + set envs WHEN posture evaluated THEN FLEET_VERIFIED and fleetLiveAudit true", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "eos-fleet-posture-"));
  try {
    const sibling = makeSiblingCheckout(tmp, "Crud-slack");
    const projects = [
      { id: "eos-system", localPathEnv: "EOS_FLEET_EOS_SYSTEM_PATH" },
      { id: "crud-slack", localPathEnv: "EOS_FLEET_CRUD_SLACK_PATH", resolvedLocalDir: "Crud-slack" },
    ];
    const env = {
      ...process.env,
      EOS_FLEET_EOS_SYSTEM_PATH: projectRoot,
      EOS_FLEET_CRUD_SLACK_PATH: sibling,
    };

    const snapshot = evaluateFleetPosture(projectRoot, projects, env);
    assert.equal(snapshot.posture, "FLEET_VERIFIED");
    assert.equal(snapshot.fleetLiveAudit, true);
    assert.equal(snapshot.envPathsUnset.length, 0);
    assert.equal(snapshot.siblingsSkipped, 0);
    assert.equal(snapshot.siblingsAvailable, 1);

    const fields = fleetPostureReceiptFields(snapshot);
    assert.equal(fields.posture, "FLEET_VERIFIED");
    assert.equal(fields.fleetLiveAudit, true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("BDD-PR-G-003: GIVEN cloud-like unset paths WHEN fleet:audit runs THEN receipt is CONTROL_PLANE_ONLY never FLEET_VERIFIED", () => {
  const previous = {};
  const keys = Object.keys(process.env).filter((k) => /^EOS_FLEET_[A-Z0-9_]+_PATH$/.test(k));
  for (const key of keys) {
    previous[key] = process.env[key];
    delete process.env[key];
  }

  try {
    const engine = new EosFleetDogfoodingEngine(projectRoot);
    const summary = engine.auditEntireFleet();
    assert.equal(summary.posture, "CONTROL_PLANE_ONLY");
    assert.equal(summary.fleetLiveAudit, false);
    assert.equal(summary.epistemicState, "CONTROL_PLANE_ONLY");
    assert.notEqual(summary.posture, "FLEET_VERIFIED");
    assert.ok(summary.postureReceipt);
    assert.equal(summary.postureReceipt.fleetLiveAudit, false);

    for (const project of summary.auditedProjects) {
      assert.notEqual(
        project.epistemicState,
        "PRODUCTION_READY_WITHIN_TESTED_SCOPE",
        `${project.projectId} must not claim live PRODUCTION_READY without FLEET_VERIFIED`,
      );
    }
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("BDD-PR-G-004: Cursor environment posture doc exists and names both modes", () => {
  const docPath = path.join(projectRoot, "docs", "governance", "CURSOR_ENVIRONMENT_FLEET_POSTURE.md");
  assert.ok(fs.existsSync(docPath), "CURSOR_ENVIRONMENT_FLEET_POSTURE.md must exist");
  const body = fs.readFileSync(docPath, "utf8");
  assert.ok(body.includes("CONTROL_PLANE_ONLY"));
  assert.ok(body.includes("FLEET_VERIFIED"));
  assert.ok(body.includes("EOS_FLEET_"));
  assert.ok(body.includes("fleetLiveAudit"));
});

test("BDD-WS-3-001: GIVEN cloud default WHEN docs sealed THEN CONTROL_PLANE_ONLY is stable default without LEVEL_3 inflation", () => {
  const postureDoc = fs.readFileSync(
    path.join(projectRoot, "docs", "governance", "CURSOR_ENVIRONMENT_FLEET_POSTURE.md"),
    "utf8",
  );
  assert.match(postureDoc, /SEALED/i);
  assert.match(postureDoc, /stable cloud default/i);
  assert.match(postureDoc, /must not.*inflate|LEVEL_3_PRODUCTION_AUTHORIZED/i);
  assert.ok(postureDoc.includes("PRODUCTION_READY"));

  const fleetDoc = fs.readFileSync(path.join(projectRoot, "docs", "fleet.md"), "utf8");
  assert.match(fleetDoc, /Cloud default \(WS-3 sealed\)/);
  assert.ok(fleetDoc.includes("CONTROL_PLANE_ONLY"));
  assert.match(fleetDoc, /LEVEL_3_PRODUCTION_AUTHORIZED|LEVEL_3 ≠ live/i);

  const agents = fs.readFileSync(path.join(projectRoot, "AGENTS.md"), "utf8");
  assert.ok(agents.includes("CONTROL_PLANE_ONLY"));
  assert.ok(agents.includes("CURSOR_ENVIRONMENT_FLEET_POSTURE"));

  const sealNote = path.join(projectRoot, "docs", "evidence", "FLEET_CLOUD_DEFAULT_POSTURE_NOTE.md");
  assert.ok(fs.existsSync(sealNote), "WS-3 seal note must exist");
  const note = fs.readFileSync(sealNote, "utf8");
  assert.ok(note.includes("CONTROL_PLANE_ONLY"));
  assert.match(note, /SHALL NOT|must not/i);

  const receipt = JSON.parse(
    fs.readFileSync(path.join(projectRoot, "docs", "evidence", "FLEET_POSTURE_RECEIPT.json"), "utf8"),
  );
  assert.equal(receipt.posture, "CONTROL_PLANE_ONLY");
  assert.equal(receipt.fleetLiveAudit, false);
  assert.notEqual(receipt.posture, "FLEET_VERIFIED");
});

test("BDD-GS-43-001: GIVEN BS-PR-5 canceled WHEN control-plane discovery docs are read THEN stubs remain SoT and sibling writes are not advertised as next", () => {
  const fleetDoc = fs.readFileSync(path.join(projectRoot, "docs", "fleet.md"), "utf8");
  assert.match(fleetDoc, /BS-PR-5[\s\S]*CANCELED/i);
  assert.match(fleetDoc, /control-plane discovery SoT/i);
  assert.doesNotMatch(
    fleetDoc,
    /until sibling repos land their own `catalog-info\.yaml`/,
    "fleet.md must not advertise sibling catalog landings as the active next step",
  );

  const fleetYaml = fs.readFileSync(
    path.join(projectRoot, "docs", "backstage", "fleet-components.yaml"),
    "utf8",
  );
  assert.match(fleetYaml, /BS-PR-5[\s\S]*CANCELED/i);
  assert.match(fleetYaml, /discovery SoT/i);
  assert.doesNotMatch(
    fleetYaml,
    /until sibling repos land their own catalog-info\.yaml/,
    "fleet stubs header must not imply sibling catalog-info.yaml landings are pending",
  );
  assert.doesNotMatch(
    fleetYaml,
    /catalog stub until sibling catalog-info\.yaml exists/,
    "per-component descriptions must not imply pending sibling catalogs",
  );

  const appConfig = fs.readFileSync(
    path.join(projectRoot, "docs", "backstage", "app-config.snippet.yaml"),
    "utf8",
  );
  assert.match(appConfig, /BS-PR-5[\s\S]*CANCELED/i);
  assert.doesNotMatch(
    appConfig,
    /enable after per-repo BS-PR-5/,
    "app-config must not instruct enabling sibling catalog.locations after BS-PR-5",
  );

  const backstageReadme = fs.readFileSync(
    path.join(projectRoot, "docs", "backstage", "README.md"),
    "utf8",
  );
  assert.match(backstageReadme, /BS-PR-5[\s\S]*CANCELED/i);

  const postureDoc = fs.readFileSync(
    path.join(projectRoot, "docs", "governance", "CURSOR_ENVIRONMENT_FLEET_POSTURE.md"),
    "utf8",
  );
  assert.match(postureDoc, /BS-PR-5[\s\S]*CANCELED/i);
});
