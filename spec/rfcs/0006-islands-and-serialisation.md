---
rfc: 0006
title: Islands, hydration and state serialisation
status: draft
created: 2026-12-12
packages: ["@dridha/server", "@dridha/ui", "@dridha/compiler"]
---

# RFC 0006: Islands, hydration and state serialisation

## Summary

Server-rendered pages ship JavaScript only for **islands**: components that need to be interactive. Everything else stays static HTML. Islands hydrate by adopting the server's DOM, using state transferred in the page so loaders don't run twice. Streaming flushes HTML as data resolves. The transfer format is a structured-clone-like encoding, proposed to be built on `devalue`.

## Motivation

Server-driven UI arrives from the server anyway, so rendering it there gives a first paint without waiting for JavaScript. Most SDUI and content is static, and shipping JavaScript for it wastes bandwidth and battery. Getting islands, hydration and serialisation wrong is expensive to fix once frozen (Risk R9), so the rules are fixed here before Phase 2.

## Design

### 1. What makes an island

The compiler marks a component as an island if any of these is true:

- its template has an event binding, `[(model)]` or `#ref`;
- its `setup()` calls `on()`, `onMount` or `model()`;
- it is declared with `hydrate: true`.

Everything else renders as static HTML and ships no JavaScript. `dridha build --report islands` lists every island and why it is one.

**Nesting.**

- A static component inside an island is rendered by the island on the client, like any child.
- An island inside a static component is a separate island and hydrates on its own.
- Slot content passed into an island is part of the parent's template (RFC 0003). If the parent is static, that content is static HTML inside the island, and any islands within it hydrate independently.

### 2. Island inputs

An island's inputs are serialised into the page, because the static parent that bound them won't run on the client.

- Input values must be serialisable (section 4). A non-serialisable input (a function, a DOM node, an unregistered class instance) throws `DR0601` in dev mode during SSR, naming the component path and input. In production the input is left unset on the client and `DR0601` is logged once.
- Outputs bound by a static parent can't work on the client (there's no parent code to call). Binding an output on an island from a static parent is compile error `DR0602`.

### 3. Markers

SSR output marks islands and dynamic positions so the client can adopt the DOM without re-rendering:

- **Island host:** `<dr-user-card data-dr-island="7">`. The number is the island's ID within the page.
- **Block anchors:** `<!--dr:7.3-->` … `<!--/dr:7.3-->` around control-flow blocks, where `7.3` is island 7, block 3.
- **Text bindings** that sit next to other text are separated by `<!--dr:t-->` so the browser's parser doesn't merge them.

Marker format is internal (RFC 0001 section 1): it may change between Dridha versions, so server and client must run the same version. The page carries the version (`<meta name="dridha-version" content="…">`), and a mismatch logs `DR0603` and falls back to client rendering of each island.

### 4. State transfer

**What is transferred:**

- island inputs (section 2);
- every `state` created in an island's `setup()`, if its value at render time differs from its initial value;
- every `resource` created in an island's `setup()` that loaded on the server: its value, status and error;
- the `@dridha/http` transfer cache (responses fetched during SSR), so the same request isn't made again on the client.

**Identity.** Each transferred cell is identified by island ID plus its creation index in `setup()`. `setup()` runs again on the client during hydration and creates its cells in the same order, so the indexes match. If the order differs (for example a `state` created conditionally), dev mode throws `DR0604` with both sequences; production discards that island's transferred state and renders it fresh.

**Format.** One `<script type="application/json" id="dr-state">` per flushed chunk, holding a structured-clone-like encoding.

- Supported: everything JSON supports, plus `undefined`, `NaN`, `Infinity`, `-0`, `Date`, `RegExp`, `Map`, `Set`, `BigInt`, `URL`, typed arrays, and repeated and cyclic references.
- **Proposed implementation: `devalue`** (MIT, 6.0.4 at the time of writing), using `stringify`/`parse`, not `uneval`, so no `eval` is needed and strict CSP works. Its readme lists all of the types above, and XSS mitigation as a goal.
- devalue's readme says its format isn't stable between devalue versions. That's acceptable because server and client already must run the same Dridha version (section 3); Dridha pins one devalue version and bundles it on both sides.
- Custom types use `provideSerializer(Type, { encode, decode })`, mapped onto devalue's reducers and revivers.
- Typed arrays are serialised with their whole backing buffer (devalue's documented behaviour); Dridha's docs warn about this.

### 5. Hydration

- An island hydrates when its code has loaded and its trigger fires: immediately by default, or as set by `@defer (hydrate on visible | idle | interaction)` around it.
- Hydration runs `setup()` with transferred state, then walks the existing DOM with the DOM backend in adopt mode (RFC 0005 section 3), attaching bindings and listeners. No DOM is re-created.
- After hydration, `onMount` hooks run (RFC 0003).
- **Mismatch** (the DOM doesn't match what the island would render): dev mode throws `DR0605` with a diff; production logs it once and re-renders that island on the client.
- **Events before hydration.** Clicks and inputs on an island before it hydrates are recorded by a small inline-free listener in the island loader and replayed after hydration, in order. Replayed events don't count as user activation, so gesture-gated actions ask the user to repeat the action (documented limitation).

### 6. Streaming

- The server writes HTML as soon as each part is ready. Boundaries that wait (`onServer`, `resource`, `@defer`) render their `@placeholder` (or nothing) in place, and the rest of the page keeps streaming.
- When a boundary resolves, its HTML is sent later in the stream inside `<template data-dr-chunk="id">` together with its state script, and the client runtime moves it into place.
- **CSP.** Moving chunks needs script. Dridha's runtime is an external script, so it works under strict CSP. If the app provides a nonce (`provideCspNonce()`), the server also writes a tiny inline script per chunk, which lets chunks appear before the main runtime has loaded.
- Without JavaScript, chunks stay in their `<template>` elements; pages that must work without JavaScript use in-order streaming (`streaming: 'in-order'`), which waits at each boundary instead.

### 7. Runtimes

`@dridha/server` uses only `Request`, `Response`, `fetch` and Web Streams, so the same build runs on Node and Web-standard edge runtimes. Bun and Deno are covered by CI smoke tests.

## Candidate API

From `@dridha/server`:

```ts
function renderToStream(app: AppRoot, request: Request, options?: { streaming?: 'out-of-order' | 'in-order'; nonce?: string }): Promise<Response>;
```

From `@dridha/ui`:

```ts
function provideSerializer<T>(type: abstract new (...args: never[]) => T, codec: { encode(value: T): unknown; decode(data: unknown): T }): Provider;
function provideCspNonce(nonce: string): Provider;
```

Component option `hydrate: true` (RFC 0003), template triggers `@defer (hydrate on …)` (RFC 0004), and the CLI flag `dridha build --report islands`.

## Behaviour guarantees

1. I1: A component with no events, model bindings, refs, `on()`, `onMount` or `model()` ships no JavaScript.
2. I2: Hydration adopts existing DOM nodes; node identity before and after hydration is the same.
3. I3: A `resource` that loaded on the server doesn't load again during hydration.
4. I4: Every supported type round-trips through the transfer format unchanged, including cyclic references.
5. I5: A non-serialisable island input throws `DR0601` in dev mode with the component path.
6. I6: Out-of-order streaming flushes content before a slow boundary resolves.
7. I7: Events recorded before hydration are replayed in order after it.
8. I8: A hydration mismatch re-renders only the affected island in production.
9. I9: The same server build runs on Node and on a Web-standard edge runtime.

## Alternatives considered

- **Full-page hydration.** Simpler, but ships and runs JavaScript for every static component.
- **Resumability without re-running `setup()`** (serialising closures). Avoids re-running setup, but requires serialising functions and a very different compiler; too risky to freeze in v1.
- **JSON only.** Loses `Date`, `Map`, `Set`, `BigInt` and shared references, which would push every app to write converters.
- **Writing our own serialiser.** Possible, but devalue already covers the type list and XSS-safe output; revisit only if its format or maintenance becomes a problem.
- **Inline scripts for every chunk, always.** Breaks under strict CSP without a nonce.

## Unresolved questions

1. Confirm devalue, or write a Dridha-owned format. Recommendation: devalue, pinned, behind an internal interface so it can be replaced.
2. Should island detection also include components that call `inject()` for browser-only services? Recommendation: no; that's what `hydrate: true` is for, and the rule should stay syntactic.
3. Event replay scope: all events, or only `click`, `input`, `change`, `submit`, `keydown`? Recommendation: that list, to keep the loader small.
4. Island ID stability across streamed chunks when `@for` lists change between server and client data. Prototype in spike E4.0 together with A2UI SSR (Risk R12).
