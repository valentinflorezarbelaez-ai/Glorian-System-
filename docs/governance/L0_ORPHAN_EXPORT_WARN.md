# L0 public export-surface orphan warn (PR-J / WS-5 phase-1)

**Status:** Phase-1 warn-only · weekly job + local npm script  
**SoT:** `SPEC-270` FR-270-006 (consumer governance) · remediation **P2-1 / PR-J**  
**NOT** wired into `npm run verify:strict` Stage 3.03 (that gate already fail-closes on `unconsumedModules === 0`).

## What this measures

| Signal | Meaning |
| --- | --- |
| **Export surface size** | Count of `package.json` `exports` subpaths excluding `"."` |
| **Orphan public export** | Subpath with **zero** in-repo code imports of `eos-system-landing/<subpath>` (static / dynamic / require) |
| **Module moratorium** | Separate: `npm run consumers:audit` / `MODULE_CONSUMER_GRAPH.json` (fail-closed) |

Public subpath exports that are only reached via relative `src/core/...` imports still count as **orphan public API surface** (vanity surface). That is intentional for the warn ratchet.

## Phase ladder

| Phase | Behavior | Wiring |
| --- | --- | --- |
| **1 (this ritual)** | Warn when orphans or surface **exceed** committed baselines in `docs/quality/l0-orphan-export-budget.json`; always exit **0** | Weekly workflow + `npm run exports:orphan-warn` |
| **2 (deferred)** | Fail-closed via `--fail-on-orphans`; optional vanity ceiling tighten | **Not** on PR / `verify:strict` yet |

Baselines **MAY ONLY stay or shrink** (same discipline as other quality budgets). Do not invent a lower vanity ceiling in phase-1 without HITL.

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
- Runs `npm run exports:orphan-warn`
- Uploads `L0_ORPHAN_EXPORT_WARN` artifact
- Job stays green on warn (phase-1); annotations appear in logs as `WARN`

## Explicit non-goals

- Fail-closed vanity ceilings on every PR (phase-2 needs HITL — do not enable `--fail-on-orphans` in workflows without asking)
- Changing Stage 3.03 module consumer moratorium
- BS-PR-5 / sibling remotes — **CANCELED** (control plane only; Law IV)
- Inventing a lower vanity ceiling while live orphan count equals the committed budget (shrink only when measured count drops via consumers or export deletion)
- Adding runtime npm dependencies (`dependencies: {}`)
