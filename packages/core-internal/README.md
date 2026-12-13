# @dridha/core-internal

The engine behind Dridha's reactive API. **Internal:** nothing here is part of the Dridha Contract (RFC 0001). It may change in any release. Apps use `@dridha/ui`, never this package.

- `Engine`: the interface every engine implements. The public functions in `@dridha/ui` (`state`, `derived`, `on`, `batch`, `untracked`, `root`, `onCleanup`) are thin wrappers over it, and the compiler lowers calls straight to it (RFC 0005, "API lowering").
- `ENGINES`: the registered engines. Today only `reference`, a stub. Phase 1 makes it real (E1.1–E1.3) and adds `optimised` (E1.5).
- `installEngine()` / `currentEngine()`: which engine the process uses. It can't change once reactive nodes exist.
- `@dridha/core-internal/conformance`: `describeEngine()`, a Vitest suite every engine must pass.

The contract suite (`contract/`) runs every test once per engine and mode.

## License

[Apache License 2.0](./LICENSE). See also [NOTICE](./NOTICE).
