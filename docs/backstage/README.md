# Backstage integration (control plane)

**Status:** P0 catalog + TechDocs stub · P1 Soundcheck scorecard entities · P2 TechDocs curated nav + ownership Groups · P2 Layer-0 boundary/consumer scorecards · P2 Software Template golden path · **optional MCP/API scorecard bridge** · **P2-H portal host scaffold**.  
**Portal host:** [`apps/backstage/`](../../apps/backstage/) — thin stub package (`@glorian/backstage-portal-host`), option B. **Full portal runtime is optional / host TBD** (`OPTIONAL_HOST_TBD`). **Never** as a runtime dependency inside `src/core/` or root `package.json` (Law V / `dependencies: {}`).

## What lives here

| Artifact                                                             | Role                                                                                          |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Root [`catalog-info.yaml`](../../catalog-info.yaml)                  | Backstage `Component` `eos-system-control-plane` + `System` `eos-sovereign-mesh` + Locations  |
| Root [`mkdocs.yml`](../../mkdocs.yml)                                | TechDocs nav: Home / Verify / Fleet / Governance / Ownership / Backstage                      |
| [`app-config.snippet.yaml`](./app-config.snippet.yaml)               | Portal snippet: **only** root `catalog-info.yaml` (Locations cascade)                         |
| [`fleet-components.yaml`](./fleet-components.yaml)                   | Component stubs — `metadata.name` = `docs/projects/registry.json` id                          |
| [`soundcheck-scorecards.yaml`](./soundcheck-scorecards.yaml)         | Resource entities for fleet matrix + five Soundcheck pillars                                  |
| [`l0-boundary-scorecards.yaml`](./l0-boundary-scorecards.yaml)       | Resource entities for Layer-0 import boundary + consumer moratorium                           |
| [`ownership.yaml`](./ownership.yaml)                                 | User + squad/tribe Group entities (P2)                                                        |
| [`scorecard-pillar-map.json`](./scorecard-pillar-map.json)           | Soundcheck pillar → Backstage check ids; receipt shape; posture rules                         |
| [`l0-boundary-scorecard-map.json`](./l0-boundary-scorecard-map.json) | L0 boundary/consumer → check ids; fail-closed rules; receipt shape                            |
| [`mcp-api-bridge.md`](./mcp-api-bridge.md)                           | MCP Tier-0 + `/api/scorecard` consumption guide (Host/Origin fail-closed)                     |
| [`templates/backstage/`](../../templates/backstage/)                 | Software Template + skeleton (catalog-info, AGENTS, verify:strict, CI) — **outside Layer-0**  |
| [`apps/backstage/`](../../apps/backstage/)                           | Portal host stub + local `app-config.yaml` mirror — **outside Layer-0** (`OPTIONAL_HOST_TBD`) |
| This folder                                                          | Operator notes + catalog/scorecard SoT for the future portal                                  |

## Software Templates (golden path)

Registered via Location `glorian-sovereign-templates` → [`templates/backstage/sovereign-component-template.yaml`](../../templates/backstage/sovereign-component-template.yaml).

Scaffolds a satellite with:

| Artifact                                   | Purpose                                                   |
| ------------------------------------------ | --------------------------------------------------------- |
| `catalog-info.yaml`                        | Component under `eos-sovereign-mesh` (or selected system) |
| `AGENTS.md`                                | Agent stub (owner / system / gate)                        |
| `bin/verify.mjs` + `npm run verify:strict` | Fail-closed empty `dependencies` + `node --test`          |
| `.github/workflows/ci.yml`                 | Runs `verify:strict` on PR/push                           |
| TechDocs stubs                             | `mkdocs.yaml` + `docs/`                                   |

Portal host must load the Template entity; this control-plane repo only **publishes** the YAML/skeleton (no `@backstage/*` in root deps).

## Catalog ingestion (single path)

1. Portal `catalog.locations` registers **one** URL: root [`catalog-info.yaml`](../../catalog-info.yaml).
2. Nested `Location` entities inside that file use `spec.type: url` + absolute GitHub blob targets for fleet stubs, Soundcheck Resources, ownership Groups, and templates.
3. **Do not** also list `fleet-components.yaml` / `soundcheck-scorecards.yaml` / `ownership.yaml` as sibling `catalog.locations` — that double-registers entities.
4. Prefer **URL** Locations; no `file:` / relative `./` targets under a URL-ingested parent.

## Soundcheck presentation rules (P1)

1. **Single writer:** `src/core/eosBackstageSoundcheckScorecard.ts` (SPEC-299). Portal **reads** `docs/evidence/SOUNDCHECK_SCORECARD_RECEIPT.json` — does not rescore.
2. **Posture honesty:** default annotation `eos.glorian/fleet-posture: CONTROL_PLANE_ONLY`. Advertise `FLEET_VERIFIED` only when fleet paths are mounted and `npm run fleet:audit` exits 0.
3. **No LEVEL_3 inflation:** registry `LEVEL_3_PRODUCTION_AUTHORIZED` ≠ live fleet Soundcheck success.
4. **No secrets** in catalog YAML or this snippet (Law VI).

## Ownership (P2)

| Role                 | Entity                              | Notes                                           |
| -------------------- | ----------------------------------- | ----------------------------------------------- |
| Squad (`spec.owner`) | `group:glorian-control-plane-squad` | Primary owner on Component / System / Resources |
| Tribe                | `group:glorian-platform-tribe`      | Declared (replaces AGENTS `NOT_DECLARED`)       |
| Member               | `user:valentin-florez-arbelaez`     | Architect; `memberOf` the squad                 |

TechDocs page: [`docs/ownership.md`](../ownership.md). Catalog SoT: [`ownership.yaml`](./ownership.yaml).

## Layer-0 boundary + consumer scorecards (P2 / PR-I)

1. **Gates (SoT):** `npm run boundary:check` and `npm run consumers:audit` (`--check-only --fail-on-unconsumed`) — wired into `verify:strict` as Stage 3.02 / 3.03. Check-only does **not** rewrite the committed receipt.
2. **Receipt:** [`docs/evidence/MODULE_CONSUMER_GRAPH.json`](../evidence/MODULE_CONSUMER_GRAPH.json). Portal **reads** it — does not rescore. Regenerate intentionally with `node scripts/verify-module-consumers.mjs` (omit `--check-only`).
3. **Catalog:** [`l0-boundary-scorecards.yaml`](./l0-boundary-scorecards.yaml) via Location `glorian-l0-boundary-scorecards` (URL target only; not duplicated in app-config).
4. **Ownership blast radius:** Core maintainers / control-plane squad own L0 boundary failures (see remediation plan P2-1).

## MCP / API scorecard bridge (optional)

Portal plugins should **read** EOS receipts — not rescore. Prefer:

1. Catalog annotations + raw GitHub receipt URLs
2. Tier-0 MCP tools `eos_fleet_soundcheck` / `eos_audit_fleet` (stdio; do not expand public HTTP MCP solely for this)
3. Fail-closed `GET /api/scorecard?kind=soundcheck|fleet-products|l0-consumer` (Host/Origin allowlists; never `Access-Control-Allow-Origin: *`)

Operator guide: [`mcp-api-bridge.md`](./mcp-api-bridge.md). Production: `https://glorian-system.vercel.app/api/scorecard`.

## Portal host scaffold (P2-H / BS-PR-4)

| Item                    | Location                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Stub package            | [`apps/backstage/package.json`](../../apps/backstage/package.json) (`dependencies: {}` until create-app)            |
| Operator README         | [`apps/backstage/README.md`](../../apps/backstage/README.md)                                                        |
| Local app-config mirror | [`apps/backstage/app-config.yaml`](../../apps/backstage/app-config.yaml) (same single-location rule as the snippet) |
| Isolation script        | `npm run verify:isolation` inside `apps/backstage/`                                                                 |
| Contract tests          | `test/backstagePortalHostContract.test.mjs`                                                                         |

When a live host is provisioned: install `@backstage/*` **only** under `apps/backstage/` (separate install root — do **not** add npm `workspaces` to the control-plane root).

## L0 orphan export warn (PR-J / WS-5 phase-1)

1. **Warn job (SoT):** `npm run exports:orphan-warn` → `scripts/verify-orphan-exports.mjs` (weekly workflow `.github/workflows/eos-l0-orphan-export-warn.yml`).
2. **Baseline budget:** [`docs/quality/l0-orphan-export-budget.json`](../quality/l0-orphan-export-budget.json) — warn when public `package.json` export orphans / surface **grow** above tip baselines (thresholds may only shrink).
3. **Receipt kind:** `L0_ORPHAN_EXPORT_WARN` (CI artifact; not a Stage 3.03 fail-closed gate).
4. **Ritual doc:** [`docs/governance/L0_ORPHAN_EXPORT_WARN.md`](../governance/L0_ORPHAN_EXPORT_WARN.md).
5. **Still deferred (phase-2):** `--fail-on-orphans` vanity ceilings on PR / `verify:strict` (module moratorium remains Stage 3.03).

## Explicit non-goals (still deferred / canceled)

- Full Backstage create-app / yarn workspaces / `@backstage/*` in root `package.json` (Track B / Level 2+)
- **BS-PR-5** sibling `catalog-info.yaml` batch — **CANCELED** (owner: control plane only; fleet stubs remain discovery SoT)
- Soundcheck UI plugin runtime (portal runtime still `OPTIONAL_HOST_TBD`)
- Export-surface vanity ceilings fail-closed on every PR (PR-J phase 2 — HITL)
- TLC evidence or unrelated OpenSpec / GDD / MCP Tier-0 remediations

## Plan pointer

Project integration plan (HITL planning artifact): store path `docs/backstage-integration-plan.md` in the Glorian Project agent store. In-repo north star: [GLORIAN_SPOTIFY_ONLY_NORTH_STAR.md](../governance/GLORIAN_SPOTIFY_ONLY_NORTH_STAR.md).
