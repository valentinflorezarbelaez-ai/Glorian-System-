/**
 * Contract: Backstage portal host scaffold outside Layer-0 (BS-PR-4 / P2-H / GS-27).
 * Asserts apps/backstage isolation — no @backstage/* in root, no portal bleed into src/core/.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const portal = path.join(root, "apps", "backstage");

test("BDD-BS-H-001: apps/backstage stub package exists and is private", () => {
  const pkgPath = path.join(portal, "package.json");
  assert.ok(fs.existsSync(pkgPath), "apps/backstage/package.json must exist");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  assert.equal(pkg.name, "@glorian/backstage-portal-host");
  assert.equal(pkg.private, true);
  assert.deepEqual(pkg.dependencies ?? {}, {}, "portal stub deps must stay {} until create-app");
  assert.equal(pkg.glorian?.isolation, "outside-layer-0");
  assert.equal(pkg.glorian?.runtimeStatus, "OPTIONAL_HOST_TBD");
  assert.ok(fs.existsSync(path.join(portal, "README.md")));
  assert.ok(fs.existsSync(path.join(portal, "app-config.yaml")));
  assert.ok(fs.existsSync(path.join(portal, "scripts", "verify-isolation.mjs")));
});

test("BDD-BS-H-002: Layer-0 root stays zero runtime deps and free of @backstage", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.deepEqual(pkg.dependencies ?? {}, {}, "root package.json dependencies must remain {}");
  assert.equal("workspaces" in pkg, false, "root must not declare npm workspaces for portal hoist");
  const serialized = JSON.stringify(pkg);
  assert.equal(serialized.includes("@backstage/"), false, "@backstage/* forbidden in root package.json");
});

test("BDD-BS-H-003: src/core must not import portal host or @backstage packages", () => {
  const coreDir = path.join(root, "src", "core");
  const offenders = [];
  for (const name of fs.readdirSync(coreDir)) {
    if (!/\.(ts|mjs|js)$/.test(name)) continue;
    const text = fs.readFileSync(path.join(coreDir, name), "utf8");
    if (text.includes("@backstage/") || text.includes("apps/backstage")) {
      offenders.push(name);
    }
  }
  assert.deepEqual(offenders, [], `src/core must not reference portal/@backstage: ${offenders.join(", ")}`);
});

test("BDD-BS-H-004: portal app-config mirrors single catalog ingestion path", () => {
  const appConfig = fs.readFileSync(path.join(portal, "app-config.yaml"), "utf8");
  const snippet = fs.readFileSync(path.join(root, "docs", "backstage", "app-config.snippet.yaml"), "utf8");
  const target =
    "https://github.com/valentinflorezarbelaez-ai/Glorian-System-/blob/main/catalog-info.yaml";
  assert.ok(appConfig.includes(target), "portal app-config must target root catalog-info.yaml");
  assert.ok(snippet.includes(target), "docs snippet must remain the SoT ingestion URL");
  assert.equal(
    /locations:[\s\S]*fleet-components\.yaml/.test(appConfig),
    false,
    "portal app-config must not double-register fleet-components.yaml",
  );
});

test("BDD-BS-H-005: operator docs declare optional host + apps/backstage path", () => {
  const portalReadme = fs.readFileSync(path.join(portal, "README.md"), "utf8");
  assert.match(portalReadme, /OPTIONAL|optional|host TBD|OPTIONAL_HOST_TBD/i);
  assert.match(portalReadme, /Law V|dependencies:\s*\{\}/);
  assert.match(portalReadme, /app-config\.snippet\.yaml/);

  const backstageReadme = fs.readFileSync(path.join(root, "docs", "backstage", "README.md"), "utf8");
  assert.match(backstageReadme, /apps\/backstage/);
  assert.match(backstageReadme, /OPTIONAL_HOST_TBD|optional \/ host TBD|Portal host/i);
});

test("BDD-BS-H-006: apps/backstage verify:isolation exits 0", () => {
  const result = spawnSync(process.execPath, [path.join(portal, "scripts", "verify-isolation.mjs")], {
    cwd: portal,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /OK: apps\/backstage isolation/);
});
