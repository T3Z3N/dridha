# Behaviour specs

A behaviour spec states what one public API does, as numbered guarantees. Under the Dridha Contract (RFC 0001), changing observable behaviour is a breaking change even if the types stay the same, so the guarantees here are the definition of "behaviour".

## Format

One Markdown file per public API, at `spec/behaviour/<package>/<api>.md`. Copy `_template.md`.

Front matter (all required):

| Key | Value |
|---|---|
| `id` | The path without `.md`, with `/` replaced by `.`: `ui/state.md` has id `ui.state` |
| `api` | The exported name, for example `state` |
| `package` | The package that exports it, for example `@dridha/ui` |
| `rfc` | The RFC that designed it, 4 digits |
| `status` | `draft`, `stable` or `deprecated` |
| `since` | The release that made it stable (`MAJOR.MINOR`), or `unreleased` while `draft` |

Body:

- A `# Behaviour: <api>` heading.
- A `## Guarantees` section with one bullet per guarantee: `- **B1**: text`. Number them from B1 with no gaps.
- Other sections are free (notes, examples, edge cases).

## Rules

- **Additive only.** Once a spec is `stable`, its guarantees are never removed, renumbered or reworded. New guarantees get the next number. `contract/contract.lock.json` enforces this.
- **Tested.** Every guarantee of a `stable` or `deprecated` spec has at least one `guarantee('<id>#B<n>', …)` test in `contract/behaviour/`. Draft specs may have untested guarantees.
- **Deprecated APIs keep their spec.** Status becomes `deprecated`; the guarantees and tests stay (RFC 0001, C4).

`pnpm contract:check` checks all of this.
