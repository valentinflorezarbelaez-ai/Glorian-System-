# Delta note — ESLint 10 + `@types/node` 26 (closes #628)

## Intent

Lift `DEPENDABOT_MAJOR_POLICY` won’t-fix window for:

- `eslint` / `@eslint/js` 10
- `eslint-plugin-n` 18
- `@types/node` 26

## Lint semantics change

ESLint 10 `js.configs.recommended` enables `no-useless-assignment`. Call sites that initialized locals then always overwrote them before read were cleaned (no rule disable). Behavior of scripts/CLI is unchanged.

## Types change

`@types/node` 26:

- Removed `crypto.KeyPairSyncResult` — `eosTlsPeerTransport.ts` uses an explicit `{ publicKey: string; privateKey: string }` PEM pair type.
- `worker_threads` `error` event payload is `unknown` — `eosWorkerTribunal.ts` narrows via `instanceof Error`.

Engines stay `>=22.18.0 <25` (SPEC-269 / BDD serverless budget pin — do not widen to Node 26).
CI 7-stage matrix: Node **22/24** (not 23). ESLint 10 `@eslint/config-array` requires
`^20.19 || ^22.13 || >=24`; with `.npmrc` `engine-strict=true`, Node 23 `npm ci` fails EBADENGINE.
Types (`@types/node` 26) may lead the engine ceiling.

## Layer-0 invariant

`package.json` has no runtime `dependencies` (empty / absent). DevDependency majors only.
