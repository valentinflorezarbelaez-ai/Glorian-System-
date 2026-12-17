import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EosFleetMissionControl } from "../src/core/eosFleetMissionControl.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

describe("SPEC-125: EOS Fleet Mission Control Dashboard & Synthetic Health Sentinel", () => {
  const missionControl = new EosFleetMissionControl(projectRoot);

  describe("BDD-368: Dynamic Fleet Telemetry Retrieval", () => {
    it("retrieves the complete fleet inventory of 11 projects", () => {
      const overview = missionControl.getFleetOverview();
      assert.ok(Array.isArray(overview));
      assert.equal(overview.length, 11, "Expected exactly 11 projects in fleet");

      const ids = overview.map((p) => p.id);
      assert.ok(ids.includes("eos-system"));
      assert.ok(ids.includes("control-de-asistencia-abopack"));
      assert.ok(ids.includes("atp-strength"));
      assert.ok(ids.includes("biblioteca-gnostica-1"));
      assert.ok(ids.includes("crud-slack"));
      assert.ok(ids.includes("aberamentho"));
      assert.ok(ids.includes("performance-talent-group"));
      assert.ok(ids.includes("portafolio"));
      assert.ok(ids.includes("don-prospero"));
      assert.ok(ids.includes("donaciones"));
      assert.ok(ids.includes("trading-family-office"));
    });
  });

  describe("BDD-370: Hermetic Execution Safeguard (No Network in CI Default)", () => {
    it("generates a complete report without external network probing in hermetic mode", async () => {
      const start = Date.now();
      const report = await missionControl.generateReport({ probe: false });
      const durationMs = Date.now() - start;

      // Sanity ceiling: 2s tolerates parallel-CI file I/O scheduling.
      assert.ok(durationMs < 2000, `Hermetic report ceiling: took ${durationMs}ms`);
      assert.equal(report.totalProjects, 11);
      assert.equal(report.productionEndpointsCount, 11);
      assert.equal(report.healthyEndpointsCount, 11);
      assert.equal(report.fleetQuorumPercentage, 100);
      assert.ok(/^[0-9a-f]{64}$/.test(report.registrySha256));
    });
  });

  describe("BDD-371: Biblioteca Gnóstica & ATP Strength Level 3 Verification", () => {
    it("confirms biblioteca-gnostica-1 and atp-strength are elevated to LEVEL_3_PRODUCTION_AUTHORIZED", () => {
      const overview = missionControl.getFleetOverview();

      const bg = overview.find((p) => p.id === "biblioteca-gnostica-1");
      assert.ok(bg, "Must find biblioteca-gnostica-1");
      assert.equal(bg.authorization, "LEVEL_3_PRODUCTION_AUTHORIZED");
      assert.equal(bg.productionUrl, "https://biblioteca-gnostica.vercel.app");
      assert.equal(bg.status, "REGISTERED");

      const atp = overview.find((p) => p.id === "atp-strength");
      assert.ok(atp, "Must find atp-strength");
      assert.equal(atp.authorization, "LEVEL_3_PRODUCTION_AUTHORIZED");
      assert.equal(atp.productionUrl, "https://atp-strength.vercel.app");
      assert.equal(atp.status, "REGISTERED");
    });
  });

  describe("BDD-369: Synthetic Latency & Status Probe Functionality", () => {
    it("handles invalid or empty URLs gracefully without throwing", async () => {
      const probe1 = await EosFleetMissionControl.probeEndpoint("");
      assert.equal(probe1.reachable, false);
      assert.equal(probe1.error, "INVALID_URL");

      const probe2 = await EosFleetMissionControl.probeEndpoint("not-a-valid-url");
      assert.equal(probe2.reachable, false);
      assert.equal(probe2.error, "INVALID_URL");
    });
  });

  describe("BDD-372: MCP Tool Dispatch (eos_fleet_mission_control)", async () => {
    it("dispatches eos_fleet_mission_control tool via EosMcpServer in hermetic mode", async () => {
      const { EosMcpServer } = await import("../src/mcp/eosMcpServer.ts");
      const server = new EosMcpServer(projectRoot, "full");
      const response = server.handleRequest({
        jsonrpc: "2.0",
        id: 125,
        method: "tools/call",
        params: {
          name: "eos_fleet_mission_control",
          arguments: {
            probe: false,
          },
        },
      });

      assert.ok(response, "Must receive a JSON-RPC response");
      assert.equal(response.id, 125);
      assert.ok(response.result, "Must contain result");
      assert.ok(Array.isArray(response.result.content));
      const body = JSON.parse(response.result.content[0].text);
      assert.equal(body.totalProjects, 11);
      assert.equal(body.productionEndpointsCount, 11);
      assert.ok(/^[0-9a-f]{64}$/.test(body.registrySha256));
    });
  });

  describe("BDD-373: Full Branch Coverage & Probe Error Handling", () => {
    it("exercises generateReportSync and missing registry errors", async () => {
      // 1. generateReportSync
      const syncReport = missionControl.generateReportSync();
      assert.equal(syncReport.totalProjects, 11);
      assert.equal(syncReport.fleetQuorumPercentage, 100);
      assert.equal(syncReport.averageLatencyMs, 0);

      // 2. Missing registry error
      const badControl = new EosFleetMissionControl(path.join(projectRoot, "nonexistent_dir_xyz"));
      assert.throws(() => badControl.getRawRegistry(), /Fleet registry not found/);

      // 3. Null projects array handling
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "eos-bad-reg-"));
      try {
        fs.mkdirSync(path.join(tmpDir, "docs/projects"), { recursive: true });
        fs.writeFileSync(
          path.join(tmpDir, "docs/projects/registry.json"),
          JSON.stringify({ version: "1.0", registrySha256: "abc", projects: null }),
        );
        const emptyControl = new EosFleetMissionControl(tmpDir);
        assert.deepEqual(emptyControl.getFleetOverview(), []);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }

      // 4. Live probing variations with mocked fetch
      const originalFetch = globalThis.fetch;
      try {
        // Success probe
        globalThis.fetch = async () => ({ status: 200 });
        const liveReport = await missionControl.generateReport({ probe: true });
        assert.equal(liveReport.healthyEndpointsCount, 11);
        assert.equal(liveReport.fleetQuorumPercentage, 100);
        assert.ok(liveReport.averageLatencyMs >= 0);

        // AbortError
        globalThis.fetch = async () => {
          const err = new Error("timeout");
          err.name = "AbortError";
          throw err;
        };
        const abortProbe = await EosFleetMissionControl.probeEndpoint("https://example.com/abort", 100);
        assert.equal(abortProbe.reachable, false);
        assert.equal(abortProbe.error, "TIMEOUT");

        // Generic network error
        globalThis.fetch = async () => {
          throw new Error("ECONNREFUSED");
        };
        const netFailProbe = await EosFleetMissionControl.probeEndpoint("https://example.com/netfail", 100);
        assert.equal(netFailProbe.reachable, false);
        assert.equal(netFailProbe.error, "ECONNREFUSED");

        // HTTP 503 error
        globalThis.fetch = async () => ({ status: 503 });
        const s503Probe = await EosFleetMissionControl.probeEndpoint("https://example.com/503", 100);
        assert.equal(s503Probe.reachable, false);
        assert.equal(s503Probe.statusCode, 503);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });
});
