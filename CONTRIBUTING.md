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

Each package lives in `packages/`. For a package:

```bash
cd packages/ui
npm install
npm test
```

Every change needs unit tests covering the main path, edge cases and error cases.
