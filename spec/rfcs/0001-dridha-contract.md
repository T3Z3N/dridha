---
rfc: 0001
title: The Dridha Contract
status: draft
created: 2026-12-12
packages: [all]
---

# RFC 0001: The Dridha Contract

## Summary

Dridha promises that upgrading is a version bump and nothing else. This RFC defines what that promise covers, how each kind of change is classified, how the runtime stays complete without the compiler, how editions work, and how CI enforces all of it.

## Motivation

Most frameworks break consumers on major releases, and teams pay for migrations that add nothing to their product. Dridha's main reason to exist is to stop that. A promise like this only holds if it's precise: "we won't break you" needs an exact definition of what "you" may depend on, and an automatic check on every change.

## Design

### 1. What the contract covers

The **public surface** is:

1. Every export of a public package's root entry point (`@dridha/ui`, `@dridha/router`, …) and any subpath that package's `exports` map lists as public (for example `@dridha/schema/server`). This includes its TypeScript types.
2. The documented **behaviour** of each of those exports, as written in its behaviour spec in `spec/behaviour/`.
3. **Template syntax** ([RFC 0004](0004-template-syntax.md)).
4. **Configuration keys** in `dridha.config.ts`, and **CLI commands and flags** of `@dridha/cli`.
5. **Generated A2UI catalogs** and the payloads that use them ([RFC 0009](0009-sdui-on-a2ui.md)).
6. **Error codes** (for example `DR0101`). Error *message text* is not covered.

Not covered:

- `@dridha/core-internal` and anything not exported from a public entry point.
- The shape of compiled output, generated code and SSR markup, as long as behaviour is unchanged.
- Dev-mode warnings and their text, performance characteristics (tracked by benchmarks, not the contract), and timing beyond what a behaviour spec states.
- Compatibility between *different* Dridha versions on server and client of the same deployment. Server and client must run the same Dridha version (see [RFC 0006](0006-islands-and-serialisation.md)).

### 2. Change classification

A change to the public surface is **allowed** only if every consumer that type-checked and passed its tests before still does after. In TypeScript terms:

| Change | Allowed? |
|---|---|
| New export, new optional option key | Yes |
| New optional parameter | Yes, with care (see below) |
| Widening a **parameter** type (accept more) | Yes |
| Narrowing a **return** type (promise more) | Yes |
| Removing or renaming an export, parameter or option | No |
| Making an optional parameter or option required | No |
| Narrowing a parameter type, or widening a return type | No |
| Adding a required member to an interface **consumers implement** | No |
| Adding a member to an interface **only Dridha implements** | Yes |

**Optional parameters.** Adding an optional parameter can still break a consumer who passes the function as a callback (for example `items.map(format)` passes an index as the second argument). So public functions that may need to grow take an options object as their last parameter, and new behaviour is added as a new option key, not a new positional parameter.

To make the interface rows checkable, every exported interface and type is tagged in its doc comment as either `@consumerImplements` or `@dridhaImplements`. Untagged public interfaces fail the API check.

**Open unions.** Union types that Dridha *returns* (statuses, kinds, event types) are documented as open from 1.0: consumers must handle an unknown value, and new members may be added. Their TypeScript form includes `(string & {})` where needed so exhaustive `switch` statements don't silently become wrong. Unions Dridha *accepts* may only grow.

### 3. Runtime completeness

Every public and deprecated symbol has a working runtime implementation in its package. Code that never passes through `@dridha/compiler` behaves exactly as specified. That includes pre-built third-party libraries, tests run without the Vite plugin, and code that wraps Dridha calls dynamically.

The compiler is an **optimisation**: it inlines templates, lowers calls to the current engine and removes unused code. It never adds behaviour the runtime lacks.

Template files (`.html`, `.scss`) are assets, not JavaScript, so loading them always needs a loader (the Vite plugin, `dridha build`, or the `@dridha/compiler/register` Node hook). Inline templates (`` html`…` ``) need nothing: the runtime includes a template interpreter ([RFC 0005](0005-compiler-ir.md)).

### 4. Deprecation

Deprecation never means removal. A deprecated API:

- keeps its runtime implementation and behaviour spec, and stays in the contract suite;
- carries a `@deprecated` doc tag naming its replacement;
- may print a dev-mode hint once per process (off in production, and switchable off in dev);
- is usually reimplemented on top of its replacement, so it costs little to keep (Risk R3).

### 5. Editions

An edition is an opt-in set of *compile-time* defaults: `dridha.config.ts: { edition: 2026 }`.

- An edition may change template syntax defaults, compiler defaults and lint rules.
- An edition must not change runtime behaviour. All editions share one runtime: one reactive graph, one scheduler, one DI container, one schema runtime.
- Editions are **per package**. A library compiled with edition 2026 works inside an app on a later edition with no bridge.
- Every edition is supported forever. A project without an `edition` key uses the first edition, `2026`.
- A new edition needs its own RFC listing every default it changes, plus a `dridha migrate --edition` codemod. Moving to a new edition is always optional.

### 6. Platform support

The contract can't keep a platform alive after its own maintainers drop it. The rules:

- **Node.js:** every release line in active or maintenance LTS is supported. A line is dropped only after its own end of life, in a minor release, announced at least 6 months ahead.
- **TypeScript:** TypeScript minors have no end-of-life dates, so a time window is used instead. Each TypeScript minor is supported for at least 12 months after the next minor is released, and dropping one is announced at least 6 months ahead.
- **Browsers:** a browser baseline is fixed per edition and documented; it only moves forward with an announcement at least 6 months ahead.
- Dropping a platform must never require a code change from consumers on a supported platform.

### 7. Security exception

A security fix may change behaviour. It ships with:

- a GitHub security advisory;
- a documented flag that restores the old behaviour, unless the old behaviour itself is the vulnerability;
- release notes stating exactly what changed.

This is the only exception to the contract.

### 8. Enforcement

| Check | Runs | Fails when |
|---|---|---|
| API report (`etc/*.api.md`) | every PR | the public `.d.ts` changes and the report isn't updated; a non-additive change is reviewed against section 2 |
| Behaviour contract suite (`contract/behaviour/`) | every PR | any spec fails, in **compiled and uncompiled** mode, on the **reference and optimised** engines |
| Golden apps (`contract/apps/`) | every release | an app written against an earlier version fails to build or pass its tests without source changes |
| Schema contract | every release | a golden A2UI payload stops rendering as recorded |
| Protocol conformance | every release | A2UI adapter conformance or AG-UI fixtures fail |
| Bundle budget | every PR | a package grows past its budget |

An automatic additive-only check on the API report (rather than human review of the diff) is decided in the E0.5 spike.

## Candidate API

This RFC adds no runtime API. It adds:

- `dridha.config.ts` key `edition: number` (default `2026`).
- The doc tags `@consumerImplements` and `@dridhaImplements` on public types.
- The error-code format `DR` + 4 digits. The first two digits name the **RFC area** that defines the error (`01` this RFC, `02` reactivity, `03` components, and so on); the last two number errors within it. Codes are never reused.

## Behaviour guarantees

1. C1: Every contract spec passes against code compiled by `@dridha/compiler`.
2. C2: Every contract spec passes against the same code run without the compiler.
3. C3: Every contract spec passes on the reference engine and on the optimised engine.
4. C4: A deprecated API passes the same behaviour spec it passed before deprecation.
5. C5: Two packages compiled with different editions share one reactive graph: a `state` from one is tracked by a `derived` in the other.

## Alternatives considered

- **Semantic versioning with majors.** Normal practice, but every major is a migration for every consumer. Dridha stays on 1.x; editions replace the need for breaking majors.
- **Long-term-support branches.** Shifts the cost to maintaining several versions, and consumers still migrate eventually.
- **Contract by documentation only.** Without the API report and the two-mode, two-engine suite, the promise would erode silently.

## Unresolved questions

1. Should the API report check be api-extractor or Dridha's own Oxc-based diff? Decided in the E0.5 spike.
2. Exact platform windows (section 6): are 12 months per TypeScript minor and 6 months' notice right? Recommendation: yes, revisit before 1.0.
3. Error codes are grouped by RFC area. Areas for future RFCs (sanitizer, Python, AG-UI) are assigned when those RFCs are written.
