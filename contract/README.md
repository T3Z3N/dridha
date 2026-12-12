# Dridha Contract suite

Executable side of the Dridha Contract (RFC 0001). Not published.

| Folder | What |
|---|---|
| `behaviour/` | Contract tests, one file per behaviour spec in `spec/behaviour/` |
| `apps/` | Golden apps, frozen once added |
| `harness/` | Mode handling, `guarantee()`, and the compiler stand-in |
| `contract.lock.json` | Hashes of the golden apps and of every stable guarantee |

## Two contract modes

`pnpm --filter @dridha/contract test` runs every file twice, as two Vitest projects:

- `uncompiled`: plain TS, runtime packages only.
- `compiled`: the same files through the Dridha compiler. Until `@dridha/compiler` exists, `harness/compiler-stub.ts` stands in for it. It keeps behaviour unchanged and records which modules it transformed, so tests can prove the mode is real.

A test reads its mode with `contractMode()`. It throws outside the two projects, so contract tests can't run in an unknown mode by accident.

From Phase 1 a second dimension is added: the reference and optimised engines (E0.4).

## Checks

`pnpm contract:check` (`scripts/check-contract.mjs`) fails when:

- a behaviour spec is malformed (see `spec/behaviour/README.md`);
- a `guarantee()` call names a spec or guarantee that doesn't exist;
- a guarantee of a `stable` or `deprecated` spec has no test;
- a golden app or a stable guarantee differs from `contract.lock.json`, or is missing.

`pnpm contract:lock` adds new golden apps and newly stable guarantees to the lock. It refuses to change or remove an entry: that would be a breaking change, which the contract only allows as a documented security fix (RFC 0001), and then the lock is edited by hand so the change is visible in review.
