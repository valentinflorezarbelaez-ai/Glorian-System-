# Fleet

Fleet identity source of truth: [projects/registry.json](projects/registry.json).

## Cloud default (WS-3 sealed)

**Stable default for Cursor Cloud / CI checkouts:** `CONTROL_PLANE_ONLY`.

When any registered `EOS_FLEET_*_PATH` is unset (typical cloud agent / control-plane-only CI):

- Advertise posture **`CONTROL_PLANE_ONLY`** with `fleetLiveAudit: false`.
- Do **not** claim `FLEET_VERIFIED`, live Soundcheck success, or fleet-wide `PRODUCTION_READY`.
- Registry `LEVEL_3_PRODUCTION_AUTHORIZED` is documentary Law IV authorization — **not** live dogfood hygiene.

Normative contract: [governance/CURSOR_ENVIRONMENT_FLEET_POSTURE.md](governance/CURSOR_ENVIRONMENT_FLEET_POSTURE.md).  
Committed receipt: [evidence/FLEET_POSTURE_RECEIPT.json](evidence/FLEET_POSTURE_RECEIPT.json).

Useful local commands (control plane):

```bash
npm run fleet:audit
npm run fleet:scorecards
```

## Posture modes (P1-2 / PR-G → WS-3 seal)

| Mode                 | Meaning                                                                                                                 |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `CONTROL_PLANE_ONLY` | **Sealed cloud default** when any `EOS_FLEET_*_PATH` is unset. Receipts set `fleetLiveAudit: false`. Registry LEVEL_3 ≠ live Soundcheck. |
| `FLEET_VERIFIED`     | All fleet path envs set, siblings mounted, and `fleet:audit` green. Only then advertise live dogfood success.           |

The System entity for the mesh is `eos-sovereign-mesh`. Fleet Component stubs in [backstage/fleet-components.yaml](backstage/fleet-components.yaml) are the **control-plane discovery SoT**. Sibling `catalog-info.yaml` writes (**BS-PR-5**) are **CANCELED** — do not open Aberamentho / ATP-STRENGTH / Biblioteca-gnostica (or other fleet) remotes without owner re-authorization (Law IV). Default Soundcheck posture remains `CONTROL_PLANE_ONLY`. Ownership: [ownership.md](ownership.md).
