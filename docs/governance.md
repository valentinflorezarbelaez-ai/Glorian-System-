# Governance

Control-plane governance pointers for TechDocs (Backstage `techdocs-ref: dir:.`).

- **Spotify-only north star:** [governance/GLORIAN_SPOTIFY_ONLY_NORTH_STAR.md](governance/GLORIAN_SPOTIFY_ONLY_NORTH_STAR.md)
- **Layer-0 dependency policy:** [governance/DEPENDENCY_POLICY_L0.md](governance/DEPENDENCY_POLICY_L0.md) — `dependencies: {}`; keep `@backstage/*` and all portal runtime deps **outside** `src/core/` (formal SoT: `openspec/specs/SPEC-002-HEXAGONAL-L0.md`)
- **Nightly mutation / flaky ritual:** [governance/NIGHTLY_MUTATION_FLAKY.md](governance/NIGHTLY_MUTATION_FLAKY.md) — Stage 4.6/4.7 SKIP on PR/`verify:strict`; fail-closed nightly with `EOS_MUTATION` / `EOS_FLAKY` (+ `*_ENFORCE`)
- **CI gate epistemic honesty:** [governance/CI_GATE_EPISTEMIC_HONESTY.md](governance/CI_GATE_EPISTEMIC_HONESTY.md) — green CI ≤ `PRODUCTION_READY_WITHIN_TESTED_SCOPE`; TLC jar retry parity
- **Freeze Pin lag hygiene:** [governance/FREEZE_PIN_LAG.md](governance/FREEZE_PIN_LAG.md) — `tip-refresh:check-pin` (+ Actions on `main`); lag ≤2 → NO-OP (no empty tip-refresh PR)
- **L0 orphan export warn (PR-J phase-1):** [governance/L0_ORPHAN_EXPORT_WARN.md](governance/L0_ORPHAN_EXPORT_WARN.md) — weekly `exports:orphan-warn`; AT_FLOOR honesty; not fail-closed on `verify:strict`
- **Canonical merge gate:** `npm run verify:strict` → `node bin/eos.mjs verify`
- **MCP / cloud agent operability:** [governance/MCP_AGENT_OPERABILITY.md](governance/MCP_AGENT_OPERABILITY.md) — CLI gate is SoT; optional `eos-system` stdio MCP; Tier-0 profiles → [MCP_TIER0_TOKEN_ECONOMY.md](governance/MCP_TIER0_TOKEN_ECONOMY.md)
- **Fleet posture (cloud default):** [governance/CURSOR_ENVIRONMENT_FLEET_POSTURE.md](governance/CURSOR_ENVIRONMENT_FLEET_POSTURE.md) — sealed `CONTROL_PLANE_ONLY` when `EOS_FLEET_*_PATH` unset; operator page [fleet.md](fleet.md)
- **Backstage operator notes:** [backstage/README.md](backstage/README.md)
- **Ownership (squad / tribe):** [ownership.md](ownership.md)

This page is curated navigation — not a second constitution. Formal EARS/BDD specs live under `openspec/specs/`.
