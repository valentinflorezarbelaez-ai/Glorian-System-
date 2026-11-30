#!/usr/bin/env node
/**
 * Fail-closed isolation check for the Backstage portal host stub.
 * Ensures this package does not leak into Layer-0 and keeps its own deps empty
 * until a HITL-authorized create-app provisions @backstage/* here only.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const portalRoot = path.resolve(here, "..");
const repoRoot = path.resolve(portalRoot, "../..");

function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

const portalPkg = JSON.parse(fs.readFileSync(path.join(portalRoot, "package.json"), "utf8"));
const rootPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));

if (JSON.stringify(portalPkg.dependencies ?? {}) !== "{}") {
  // Scaffold phase: dependencies must stay empty. When create-app lands, update
  // this gate to require every key to match /^@backstage\// or approved peers.
  fail("apps/backstage dependencies must remain {} until create-app is authorized");
}

if (JSON.stringify(rootPkg.dependencies ?? {}) !== "{}") {
  fail("control-plane root package.json dependencies must remain {}");
}

const rootBlob = JSON.stringify(rootPkg);
if (rootBlob.includes("@backstage/")) {
  fail("@backstage/* must not appear in root package.json");
}

if (rootPkg.workspaces) {
  fail("root package.json must not declare workspaces that would hoist portal deps into Layer-0");
}

const coreDir = path.join(repoRoot, "src", "core");
const coreFiles = fs.readdirSync(coreDir, { withFileTypes: true });
for (const ent of coreFiles) {
  if (!ent.isFile()) continue;
  if (!/\.(ts|mjs|js)$/.test(ent.name)) continue;
  const text = fs.readFileSync(path.join(coreDir, ent.name), "utf8");
  if (text.includes("@backstage/") || text.includes("apps/backstage")) {
    fail(`src/core/${ent.name} must not reference @backstage/* or apps/backstage`);
  }
}

const appConfig = fs.readFileSync(path.join(portalRoot, "app-config.yaml"), "utf8");
if (!appConfig.includes("Glorian-System-/blob/main/catalog-info.yaml")) {
  fail("apps/backstage/app-config.yaml must target root catalog-info.yaml");
}

console.log("OK: apps/backstage isolation contract holds (OPTIONAL_HOST_TBD)");
process.exit(0);
