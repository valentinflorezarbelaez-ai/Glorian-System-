# CI gate epistemic honesty

**Status:** Track-A ritual · Law III (Evidence Over Claims)  
**SoT workflows:** `.github/workflows/eos-sovereign-cicd.yml` · `.github/workflows/eos-nightly-deep-gates.yml`  
**Related:** [`CURSOR_ENVIRONMENT_FLEET_POSTURE.md`](./CURSOR_ENVIRONMENT_FLEET_POSTURE.md) · [`NIGHTLY_MUTATION_FLAKY.md`](./NIGHTLY_MUTATION_FLAKY.md)

## Rule

A green control-plane CI matrix is **`PRODUCTION_READY_WITHIN_TESTED_SCOPE`** for the control plane alone.

| Claim | Allowed when |
| --- | --- |
| `PRODUCTION_READY_WITHIN_TESTED_SCOPE` | Local/`verify:strict` / sovereign matrix exit 0 on tested scope |
| Fleet-wide `PRODUCTION_READY` | **Never** from CI summary prose alone |
| `FLEET_VERIFIED` | Mounted `EOS_FLEET_*_PATH` + `npm run fleet:audit` exit 0 |

## Workflow contracts

1. **Sovereign integration summary** must print `PRODUCTION_READY_WITHIN_TESTED_SCOPE` and an explicit control-plane scope line — not bare `is PRODUCTION_READY`.
2. **Nightly TLC jar download** must share sovereign’s retry/backoff (transient CDN / non-2xx), fail-closed after attempts.
3. Nightly mutation/flaky receipts stay `NIGHTLY_FAIL_CLOSED` artifacts — not tip-sealed `PRODUCTION_READY`.

## Related warn-path honesty

Weekly L0 orphan export warn (`exports:orphan-warn`) seals `ratchetStatus` (`HEADROOM` \| `AT_FLOOR` \| `BREACHED`) with `claimBoundary: WARN_PATH_ONLY`. Job green ≠ vanity-surface healthy and ≠ phase-2 fail-closed — see [`L0_ORPHAN_EXPORT_WARN.md`](./L0_ORPHAN_EXPORT_WARN.md).

## Freeze Pin lag honesty

`npm run tip-refresh:check-pin` emits `decision` (`NO_OP` \| `RESEAL_REQUIRED` \| `ORPHANED_PIN` \| `SHALLOW_HISTORY` \| `UNRESOLVED_PIN`) with `claimBoundary: PIN_HYGIENE_ONLY`. Ancestor + lag ≤2 → **NO-OP** (stand down; no empty tip-refresh PR). Actions job [`.github/workflows/eos-freeze-pin-lag-check.yml`](../../.github/workflows/eos-freeze-pin-lag-check.yml) runs that CLI on **`main` pushes** (full history) — not on pull requests. See [`FREEZE_PIN_LAG.md`](./FREEZE_PIN_LAG.md).

## OpenSpec catalog freshness honesty

`npm run catalog:freshness` emits a JSON receipt with `claimBoundary: CATALOG_FRESHNESS_ONLY`. Tip-sealed requires UNKNOWN=0 + SHA parity + `freezePinBoundSha` bind. Actions job [`.github/workflows/eos-openspec-catalog-freshness.yml`](../../.github/workflows/eos-openspec-catalog-freshness.yml) runs that CLI on **`main` pushes** — not on pull requests. See [`OPENSPEC_CATALOG_FRESHNESS.md`](./OPENSPEC_CATALOG_FRESHNESS.md).

## Explicit non-goals

- Inflating registry `LEVEL_3_PRODUCTION_AUTHORIZED` into live Soundcheck success
- Wiring WS-5 `--fail-on-orphans` into Stage 3 without HITL
- Sibling remotes / Backstage create-app
- Empty tip-refresh PRs when Freeze Pin lag ≤2
