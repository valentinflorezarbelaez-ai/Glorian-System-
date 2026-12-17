# Gentleman Programming stack — pin matrix (site vs GitHub)

**Status:** normative honesty for Glorian/EOS co-governance  
**Related:** `src/core/eosGentlemanStackBridge.ts` (`EXTERNAL_CANON.pinMatrix`), SPEC-044 / SPEC-045  
**Layer-0:** keep root `package.json` `dependencies: {}` — host binaries are **not** npm deps

## Source of truth

| Signal                                          | Trust                                                    |
| ----------------------------------------------- | -------------------------------------------------------- |
| **GitHub releases** (`Gentleman-Programming/*`) | **SoT for install pins / auto-updater**                  |
| **gentlemanprogramming.com marketing**          | May lag majors; do not override GitHub when they diverge |
| **Local `.agents/skills/`**                     | **Live skills SoT** for SDD / judgment-day / eos-*       |

## Observed pins (2026-12-16, America/Bogota)

| Component          | GitHub SoT                          | Site marketing (observed)        | Install / notes                                                                 |
| ------------------ | ----------------------------------- | -------------------------------- | ------------------------------------------------------------------------------- |
| `gentle-ai`        | **v5.3.1** (`/v5` module)           | v4.1.1                           | `go install github.com/gentleman-programming/gentle-ai/v5/cmd/gentle-ai@v5.3.1` |
| `engram`           | **v3.8.0**                          | v1.20.0                          | brew / Go release assets via evergreen updater                                  |
| `gga`              | **v2.10.1**                         | v2.10.1                          | aligned                                                                         |
| `agent-teams-lite` | **archived** (last push 2026-03-26) | still listed in stack narratives | Do **not** treat archived ATL HEAD as evergreen skills SoT                      |

## Host ops (Valentin machine — not CI)

```bash
brew upgrade gentle-ai engram gga
# or:
go install github.com/gentleman-programming/gentle-ai/v5/cmd/gentle-ai@v5.3.1
gentle-ai sync
npm run gentleman:doctor
npm run sync:stack
```

Cloud/CI must **not** install host binaries as a substitute for Layer-0 code honesty.

## Doctor / sync

- `npm run gentleman:doctor` — install hint must reference `/v5`, never `/v4`
- `npm run sync:stack` — refreshes `docs/evidence/EVD-GENTLE-STACK-SYNC.json` (host Engram may still be `NOT_FOUND` → DEGRADED is honest)
