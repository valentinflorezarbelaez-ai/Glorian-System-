# Backstage portal host (`apps/backstage/`)

**Status:** thin scaffold (BS-PR-4 / P2-H) — **full portal runtime is optional / host TBD**.  
**Architecture:** integration plan §2 **option B** — sibling folder under `apps/`, never inside Layer-0.

## Isolation contract (Law V)

| Surface | Rule |
| --- | --- |
| Root `package.json` `dependencies` | Must stay `{}` — Stage 3 / `verify:strict` SoT |
| `src/core/` | Must **not** import this package or any `@backstage/*` |
| This package | The **only** allowed home for future `@backstage/*` runtime deps |
| npm workspaces | **Not** linked to the control-plane root — install here independently when runtime is provisioned |

This stub intentionally ships **`dependencies: {}`**. Do **not** run `yarn create-app` / install `@backstage/*` in this PR stream unless a follow-up issue authorizes the create-app megadiff after HITL.

## Catalog ingestion (already complete on control plane)

Paste / merge locations from:

- [`docs/backstage/app-config.snippet.yaml`](../../docs/backstage/app-config.snippet.yaml) — **single** root `catalog-info.yaml` URL
- Local mirror for operators: [`app-config.yaml`](./app-config.yaml)

Nested `Location` entities inside root `catalog-info.yaml` cascade fleet Components, Soundcheck Resources, L0 boundary scorecards, ownership Groups, and Software Templates. Do **not** double-register those YAML files as sibling `catalog.locations`.

## Operator checklist (when provisioning a live host)

1. Keep this directory a **separate** install root (`cd apps/backstage && yarn|npm install` after create-app).
2. Never add `@backstage/*` to the repo-root `package.json`.
3. Point Backstage `catalog.locations` at the snippet (or this `app-config.yaml`).
4. Scorecards: **read** EOS receipts (`SOUNDCHECK_SCORECARD_RECEIPT.json`, `MODULE_CONSUMER_GRAPH.json`) — do not rescore (SPEC-299).
5. Secrets: env / Backstage secrets only (Law VI) — public GitHub/Vercel URLs in catalog YAML.

## Verify

```bash
# From this package
npm run verify:isolation

# Control-plane gate (must stay green; root deps empty)
cd ../.. && npm run verify:strict
```

Contract tests: `test/backstagePortalHostContract.test.mjs` (run via root `npm test` / `verify:strict`).

## Explicit non-goals (this scaffold)

- Full Backstage create-app / yarn workspaces megadiff
- Deployed portal URL / Vercel/K8s host
- Soundcheck UI plugin runtime
- Nine sibling `catalog-info.yaml` PRs (Law IV)
