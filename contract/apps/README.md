# Golden apps

Each folder here is a small consumer app written against a released Dridha version (RFC 0001, "Enforcement").

- **Frozen.** Once an app is added, its files never change. Every later release must pass its tests without source changes.
- **Locked.** `contract/contract.lock.json` records a hash of each app. `pnpm contract:check` fails if an app changes or disappears.
- **Both modes.** Every app's tests run in `uncompiled` and `compiled` mode (see `contract/README.md`).
- **Adding an app.** Create `apps/<name>/` with `package.json`, `src/` and `test/`, then run `pnpm contract:lock` and commit the updated lock.
