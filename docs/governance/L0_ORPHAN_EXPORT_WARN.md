# L0 public export-surface orphan warn (PR-J / WS-5 phase-1)

**Status:** Phase-1 warn-only · weekly job + local npm script · **AT_FLOOR honesty sealed**  
**SoT:** `SPEC-270` FR-270-006 (consumer governance) · remediation **P2-1 / PR-J**  
**NOT** wired into `npm run verify:strict` Stage 3.03 (that gate already fail-closes on `unconsumedModules === 0`).

## What this measures

| Signal | Meaning |
| --- | --- |
| **Export surface size** | Count of `package.json` `exports` subpaths excluding `"."` |
| **Orphan public export** | Subpath with **zero** in-repo code imports of `eos-system-landing/<subpath>` (static / dynamic / require) |
| **Module moratorium** | Separate: `npm run consumers:audit` / `MODULE_CONSUMER_GRAPH.json` (fail-closed) |
| **Ratchet status** | Live `HEADROOM` \| `AT_FLOOR` \| `BREACHED` vs committed budget (receipt + CI annotations) |

Public subpath exports that are only reached via relative `src/core/...` imports still count as **orphan public API surface** (vanity surface). That is intentional for the warn ratchet.

## Phase ladder

| Phase | Behavior | Wiring |
| --- | --- | --- |
| **1 (this ritual)** | Warn when orphans or surface **exceed** committed baselines in `docs/quality/l0-orphan-export-budget.json`; always exit **0** | Weekly workflow + `npm run exports:orphan-warn` |
| **2 (deferred)** | Fail-closed via `--fail-on-orphans`; optional vanity ceiling tighten | **Not** on PR / `verify:strict` yet |

Baselines **MAY ONLY stay or shrink** (same discipline as other quality budgets). Do not invent a lower vanity ceiling in phase-1 without HITL.

## Warn-path honesty (AT_FLOOR)

Per-axis fields `orphanAxis` / `surfaceAxis` are sealed alongside composite `ratchetStatus`. Composite is the **most constrained** axis: `HEADROOM` only when **both** axes are below budget. Mixed (e.g. orphans drop via consumers while surface stays at budget) stays composite `AT_FLOOR` so CLI/receipts never claim surface growth room that does not exist.

| `ratchetStatus` | Meaning | Operator reading |
| --- | --- | --- |
| `HEADROOM` | **Both** axes below budget | Room on orphan **and** surface axes before warn |
| `AT_FLOOR` | At least one axis equals its budget (none breached) | That axis has **no shrink room**; do not infer both-axis headroom from a partial drop |
| `BREACHED` | At least one axis **above** budget | Phase-1 still exit 0; Actions `::warning::`; do not treat green as vanity-surface healthy |

Receipt `claimBoundary` is always `WARN_PATH_ONLY` — never `PRODUCTION_READY`, never `FLEET_VERIFIED`, never phase-2 authorization.

## Commands

```bash
# Phase-1 warn (writes docs/evidence/L0_ORPHAN_EXPORT_WARN.json locally; CI uploads artifact)
npm run exports:orphan-warn

# List orphan subpaths
node scripts/verify-orphan-exports.mjs --list

# Phase-2 flag (present, not scheduled): fail if above budget
node scripts/verify-orphan-exports.mjs --fail-on-orphans
```

## CI

Workflow: [`.github/workflows/eos-l0-orphan-export-warn.yml`](../../.github/workflows/eos-l0-orphan-export-warn.yml)

- Schedule: weekly + `workflow_dispatch`
- Runs `npm run exports:orphan-warn` (emits `::notice::` / `::warning::` under `GITHUB_ACTIONS`)
- Seals `ratchetStatus` + `claimBoundary` into the weekly receipt
- Prints a warn-path honesty summary step (green ≠ PRODUCTION_READY / ≠ phase-2)
- Uploads `L0_ORPHAN_EXPORT_WARN` artifact
- Job stays green on warn (phase-1); breach annotations appear as Actions warnings

## Explicit non-goals

- Fail-closed vanity ceilings on every PR (phase-2 needs HITL — do not enable `--fail-on-orphans` in workflows without asking)
- Changing Stage 3.03 module consumer moratorium
- BS-PR-5 / sibling remotes — **CANCELED** (control plane only; Law IV)
- Inventing a lower vanity ceiling while live orphan count equals the committed budget (shrink only when measured count drops via consumers or export deletion)
- Adding runtime npm dependencies (`dependencies: {}`)
