# Dridha RFCs

Design decisions for Dridha are made in RFCs (requests for comments) before code is written. Anything that becomes part of the [Dridha Contract](0001-dridha-contract.md) needs an accepted RFC, because once it ships it can't be removed.

## Process

1. Copy [`0000-template.md`](0000-template.md) to `NNNN-short-name.md`, using the next free number.
2. Open a pull request with `status: draft`. Discussion happens on the pull request.
3. The maintainers accept or reject it. An accepted RFC gets `status: accepted` and its date.
4. When the design ships, the RFC moves to `status: implemented`.
5. An RFC is never deleted. A replaced one gets `status: superseded` and `superseded-by:`.

Statuses: `draft`, `accepted`, `implemented`, `rejected`, `superseded`.

Every RFC has the same front matter and sections; `pnpm test` checks them (`scripts/check-rfcs.mjs`).

Before an RFC is accepted, every type named in its Candidate API must be defined (in that RFC or one it links to) and tagged `@consumerImplements` or `@dridhaImplements` ([RFC 0001](0001-dridha-contract.md) section 2). Open unions Dridha returns include `(string & {})`.

**Candidate API.** Each RFC lists the public API it proposes under "Candidate API". Phase 0 ends when those lists are collected, reviewed and frozen as the v1 *candidate* API. Until 1.0 the candidate can still change; from 1.0 the Dridha Contract applies.

## Index

<!-- The list below is checked against the files in this folder. -->

| RFC | Title | Status |
|---|---|---|
| [0001](0001-dridha-contract.md) | The Dridha Contract | draft |
| [0002](0002-reactivity.md) | Reactivity | draft |
| [0003](0003-components-and-lifecycle.md) | Component model and lifecycle | draft |
| [0004](0004-template-syntax.md) | Template syntax | draft |
| [0005](0005-compiler-ir.md) | Compiler IR with DOM, SSR and interpreter backends | draft |
| [0006](0006-islands-and-serialisation.md) | Islands, hydration and state serialisation | draft |
| [0007](0007-styling-and-layers.md) | Styling and cascade layers | draft |
| [0008](0008-dependency-injection.md) | Dependency injection | draft |
| [0009](0009-sdui-on-a2ui.md) | Server-driven UI on A2UI v1.0 | draft |

Planned RFCs, not written yet: toolchain and `TsBridge` (E0.5), sanitizer and Python SDK (E0.6), `@dridha/testing` (Phase 2), the `@dridha/a2ui` adapter and the AG-UI 1.0 client `@dridha/ag-ui` (Phase 4).
