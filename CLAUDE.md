# CLAUDE.md — Local Project Notes
<!-- Generated from local metadata; no vendor, CI, or production integration was queried. -->

## Locally available command examples (not executed by this generator)
- Full Strict SecDevOps Gate (canonical 7-stage): `npm run verify:strict` → `node bin/eos.mjs verify`
- Unit & Chaos Tests: `node --test test/*.test.mjs`
- Go Canonical Format: `gofmt -s -w .`
- Go Unit Tests: `go test -v ./...`
- Go Race Condition Detector: `go test -race ./...`
- Go Memory Allocation Benchmark: `go test -bench=. -benchmem ./...`
- Go Titan Native Benchmark: `node bin/eos.mjs go benchmark`
- Honk Local Draft: `node bin/eos.mjs honk "<directive>"` (plan only; no files changed)
- Xirp Context Sync: `node bin/eos.mjs xirp sync`

## MCP / agent operability
- Gate SoT: `npm run verify:strict` / `node bin/eos.mjs verify` — do not invent MCP for gate truth. Playbook: `docs/governance/MCP_AGENT_OPERABILITY.md`.
- Tier-0 (token economy): default `EOS_MCP_PROFILE=core` (~46 tools). Full catalog: `EOS_MCP_PROFILE=full`.
- Prefer `gh` for GitHub reads. Details: `docs/governance/MCP_TIER0_TOKEN_ECONOMY.md`.

## Layer-0 dependency policy
- Policy: `docs/governance/DEPENDENCY_POLICY_L0.md`
- Formal SoT: `openspec/specs/SPEC-002-HEXAGONAL-L0.md` (SPEC-001 Law V).
- Keep `package.json` `dependencies: {}`; `src/core/` may import only `node:` builtins and other `src/core/` modules (`npm run boundary:check`).

## Fleet posture (cloud default)
- Unset `EOS_FLEET_*_PATH` ⇒ sealed default `CONTROL_PLANE_ONLY` (`fleetLiveAudit: false`). No fleet-wide `PRODUCTION_READY` / LEVEL_3 inflation.
- Contract: `docs/governance/CURSOR_ENVIRONMENT_FLEET_POSTURE.md` · `docs/fleet.md`.

## Code & Architecture Standards
These are repository notes, not verified vendor standards. Review requirements and run matching checks before applying them.
