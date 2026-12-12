# Changesets

Every pull request that changes a published package adds a changeset:

```bash
pnpm changeset
```

Pick the packages, the bump type (patch, minor or major) and write a short summary. The file is committed with the pull request.

Releases: `pnpm version-packages` applies the changesets (versions and changelogs), then `pnpm release` builds and publishes.

Remember the Dridha Contract: the public API is additive-only, so a **major** bump of a framework package needs an RFC.
