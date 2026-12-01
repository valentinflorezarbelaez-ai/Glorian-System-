# Freeze Pin lag hygiene

**Status:** Track-A ritual · Law III (Evidence Over Claims)  
**SoT CLI:** `npm run tip-refresh:check-pin` → `node scripts/tip-refresh.mjs --check-pin`  
**Related:** [`CI_GATE_EPISTEMIC_HONESTY.md`](./CI_GATE_EPISTEMIC_HONESTY.md) · [`OPENSPEC_CATALOG_FRESHNESS.md`](./OPENSPEC_CATALOG_FRESHNESS.md) · `docs/releases/EOS_FREEZE_GATE_STATUS.md`

## Rule

After a merge to `main`, agents must **measure** Freeze Pin vs HEAD before opening a tip-refresh PR.

| Measurement | Decision |
| --- | --- |
| Pin is ancestor of HEAD **and** `lag ≤ 2` | **`NO_OP`** — stand down; **do not** open an empty tip-refresh PR |
| Pin is ancestor **and** `lag > 2` | **`RESEAL_REQUIRED`** — run `tip-refresh` + `tip-refresh:seal` |
| Pin is **not** an ancestor (squash orphan) | **`ORPHANED_PIN`** — reseal ritual required |

`lag` = `git rev-list --count <pin>..HEAD`.

## CLI contract

```bash
npm run tip-refresh:check-pin
# → JSON on stdout; exit 0 iff decision=NO_OP
```

Receipt fields (stdout JSON):

| Field | Meaning |
| --- | --- |
| `decision` | `NO_OP` \| `RESEAL_REQUIRED` \| `ORPHANED_PIN` |
| `lag` / `maxLag` | measured lag and budget (`2`) |
| `claimBoundary` | always `PIN_HYGIENE_ONLY` |
| `epistemicState` | `PIN_CLEAN_WITHIN_BUDGET` or `PIN_HYGIENE_ACTION_REQUIRED` |
| `claimsDenied` | includes bare `PRODUCTION_READY`, `FLEET_VERIFIED`, empty tip-refresh when `NO_OP` |

Green `--check-pin` ≠ tip-sealed `PRODUCTION_READY` ≠ `FLEET_VERIFIED`.

## Explicit non-goals

- Auto-committing tip-refresh / `--seal-pin` from this check
- Opening empty hygiene PRs when `decision=NO_OP`
- Sibling remotes / Backstage create-app / WS-5 phase-2 fail-closed
