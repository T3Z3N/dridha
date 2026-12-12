# Contributing to Dridha

Thanks for your interest. Dridha is at an early stage, so please **open an issue to discuss a change before sending a pull request**.

## Developer Certificate of Origin (DCO)

All contributions must be signed off under the [Developer Certificate of Origin 1.1](https://developercertificate.org/). It certifies that you wrote the change, or otherwise have the right to submit it under the project's license.

Sign off each commit by adding `-s`:

```bash
git commit -s -m "your message"
```

This adds a `Signed-off-by: Your Name <you@example.com>` line, which must match the commit author.

## License of contributions

Dridha is licensed under the [Apache License 2.0](LICENSE). By contributing, you agree that your contributions are licensed under the same license (Apache-2.0, section 5).

## Development

Requirements: Node.js 22.12 or newer, and pnpm (the version is pinned in `package.json` under `packageManager`). On Node 24 you can run `corepack enable pnpm`. Corepack isn't bundled with Node 25 and later, so install pnpm another way there (for example `npm install -g pnpm`).

```bash
pnpm install          # install all workspace packages
pnpm typecheck        # strict type check
pnpm test             # unit tests
pnpm build            # build every package
pnpm api:check        # fails if a package's public API changed without an updated report
pnpm e2e              # browser tests (Chromium, Firefox, WebKit); run `pnpm exec playwright install` once first
```

- Every change needs unit tests covering the main path, edge cases and error cases. Changes visible in a browser also need Playwright tests in `e2e/`.
- If you change a package's public API on purpose, run `pnpm api:update` and commit the updated `etc/*.api.md` report so reviewers can see the API change.
- Design changes start as an RFC in `spec/rfcs/` (see its README). `pnpm rfcs:check` validates RFC files.
- Public behaviour is written as a behaviour spec in `spec/behaviour/` and tested in `contract/` in both compiled and uncompiled mode (see `contract/README.md`). `pnpm contract:check` checks specs, test coverage and the golden-app lock.
- If you change a published package, add a changeset with `pnpm changeset` (see `.changeset/README.md`).
