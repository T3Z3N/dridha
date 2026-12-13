# Dridha Contract suite

Executable side of the Dridha Contract (RFC 0001). Not published.

| Folder | What |
|---|---|
| `behaviour/` | Contract tests, one file per behaviour spec in `spec/behaviour/` |
| `apps/` | Golden apps, frozen once added |
| `harness/` | Mode and engine handling, `guarantee()`, and the compiler stand-in |
| `contract.lock.json` | Hashes of the golden apps and of every stable guarantee |

## Modes × engines

`pnpm --filter @dridha/contract test` runs every file once per **mode** and **engine**, as Vitest projects named `<mode>-<engine>` (today `uncompiled-reference` and `compiled-reference`).

Modes:

- `uncompiled`: plain TS, runtime packages only.
- `compiled`: the same files through the Dridha compiler. Until `@dridha/compiler` exists, `harness/compiler-stub.ts` stands in for it. It keeps behaviour unchanged and records which modules it transformed, so tests can prove the mode is real.

Engines: one project per engine registered in `ENGINES` (`@dridha/core-internal`). `harness/setup.ts` installs the project's engine before any test module runs. Today only the `reference` engine exists, and it is a stub whose operations throw until Phase 1. When E1.5 registers `optimised`, its projects appear with no harness change (RFC 0001, C3).

A test reads its mode with `contractMode()` and its engine with `contractEngine()`. Both throw outside the contract projects, so contract tests can't run in an unknown mode or engine by accident.

## Checks

`pnpm contract:check` (`scripts/check-contract.mjs`) fails when:

- a behaviour spec is malformed (see `spec/behaviour/README.md`);
- a `guarantee()` call names a spec or guarantee that doesn't exist;
- a guarantee of a `stable` or `deprecated` spec has no test;
- a golden app or a stable guarantee differs from `contract.lock.json`, or is missing.

`pnpm contract:lock` adds new golden apps and newly stable guarantees to the lock. It refuses to change or remove an entry: that would be a breaking change, which the contract only allows as a documented security fix (RFC 0001), and then the lock is edited by hand so the change is visible in review.
