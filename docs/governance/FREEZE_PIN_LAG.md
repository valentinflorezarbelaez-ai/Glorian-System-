# Freeze Pin lag hygiene

**Status:** Track-A ritual · Law III (Evidence Over Claims)  
**SoT CLI:** `npm run tip-refresh:check-pin` → `node scripts/tip-refresh.mjs --check-pin`  
**SoT workflow (main only):** [`.github/workflows/eos-freeze-pin-lag-check.yml`](../../.github/workflows/eos-freeze-pin-lag-check.yml)  
**Related:** [`CI_GATE_EPISTEMIC_HONESTY.md`](./CI_GATE_EPISTEMIC_HONESTY.md) · [`OPENSPEC_CATALOG_FRESHNESS.md`](./OPENSPEC_CATALOG_FRESHNESS.md) · `docs/releases/EOS_FREEZE_GATE_STATUS.md`

## Rule

After a merge to `main`, agents must **measure** Freeze Pin vs HEAD before opening a tip-refresh PR.

| Measurement | Decision |
| --- | --- |
| Pin is ancestor of HEAD **and** `lag ≤ 2` | **`NO_OP`** — stand down; **do not** open an empty tip-refresh PR |
| Pin is ancestor **and** `lag > 2` | **`RESEAL_REQUIRED`** — run `tip-refresh` + `tip-refresh:seal` |
| Pin **resolves** but is **not** an ancestor (squash orphan) | **`ORPHANED_PIN`** — reseal ritual required |
| Pin object missing / ancestry inconclusive on **shallow** clone (`fetch-depth: 1`) | **`SHALLOW_HISTORY`** — deepen fetch; **not** an orphan |
| Pin object missing on a **non-shallow** clone | **`UNRESOLVED_PIN`** — investigate; **not** an orphan |

`lag` = `git rev-list --count <pin>..HEAD`.

Shallow Actions checkouts must never be labeled `ORPHANED_PIN` merely because the pin commit is absent from the truncated graph.

## CLI contract

```bash
npm run tip-refresh:check-pin
# → JSON receipt on stdout; exit 0 iff decision=NO_OP
# → Actions ::notice:: / ::warning:: on stderr only (never mixed into stdout)
# → Remediation is decision-specific: deepen fetch for SHALLOW_HISTORY;
#   investigate for UNRESOLVED_PIN; tip-refresh+seal only for RESEAL_REQUIRED / ORPHANED_PIN
```

Receipt fields (stdout JSON — must remain `JSON.parse`-clean):

| Field | Meaning |
| --- | --- |
| `decision` | `NO_OP` \| `RESEAL_REQUIRED` \| `ORPHANED_PIN` \| `SHALLOW_HISTORY` \| `UNRESOLVED_PIN` |
| `lag` / `maxLag` | measured lag and budget (`2`) |
| `shallow` | `git rev-parse --is-shallow-repository` |
| `claimBoundary` | always `PIN_HYGIENE_ONLY` |
| `epistemicState` | `PIN_CLEAN_WITHIN_BUDGET` or `PIN_HYGIENE_ACTION_REQUIRED` |
| `claimsDenied` | includes bare `PRODUCTION_READY`, `FLEET_VERIFIED`, empty tip-refresh when `NO_OP`, and false-orphan from shallow |

Green `--check-pin` ≠ tip-sealed `PRODUCTION_READY` ≠ `FLEET_VERIFIED`.

## Actions contract (GS-51)

Workflow [`.github/workflows/eos-freeze-pin-lag-check.yml`](../../.github/workflows/eos-freeze-pin-lag-check.yml):

| Trigger | Why |
| --- | --- |
| `push` to `main` | Catch squash orphans / lag>2 immediately after merge |
| `workflow_dispatch` | Manual re-measure without waiting for a push |
| **Not** `pull_request` | Feature-branch commit count would inflate `lag` vs pin and false-fail `RESEAL_REQUIRED` while `origin/main` is clean |

Checkout uses `fetch-depth: 0`. Default shallow (`fetch-depth: 1`) would emit `SHALLOW_HISTORY` — never `ORPHANED_PIN`.

Job exit follows the CLI: **0 only on `NO_OP`**. Honesty summary + `FREEZE_PIN_LAG_CHECK` artifact always upload. Green job ≠ authorization to open an empty tip-refresh PR.

## Explicit non-goals

- Auto-committing tip-refresh / `--seal-pin` from this check
- Opening empty hygiene PRs when `decision=NO_OP`
- Treating shallow/unresolved pins as squash orphans
- Wiring `--check-pin` into the PR matrix / `verify:strict` Stage path (wrong lag surface)
- Sibling remotes / Backstage create-app / WS-5 phase-2 fail-closed
