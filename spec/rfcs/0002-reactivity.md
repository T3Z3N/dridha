---
rfc: 0002
title: Reactivity
status: draft
created: 2026-12-12
packages: ["@dridha/ui", "@dridha/core-internal"]
---

# RFC 0002: Reactivity

## Summary

Dridha's reactive core is a small set of primitives named for what they mean: `state`, `derived`, `on`, `batch`, `untracked` and `resource` (component inputs and models are in [RFC 0003](0003-components-and-lifecycle.md)). Every reactive value is read by calling it. Updates are glitch-free and run in a fixed order, derived state is never synchronised by hand, and cycles are caught.

## Motivation

Effect cascades (an effect writes state that triggers another effect, and so on) are the most common source of hard-to-follow bugs in signal-based frameworks. They happen because effects are the easiest way to keep two pieces of state in sync. Dridha removes the reason to do that (`derived` is the only way to derive state), makes side effects say exactly what triggers them (`on`), and detects the cascades that remain.

The names describe meaning, not mechanism, so the engine can change (for example to native TC39 Signals) without renaming anything.

## Design

### 1. Read convention

Every reactive value is a function: `count()` reads it, in TypeScript and in templates alike. Writable values also have `.set(value)` and `.update(fn)`. There is no `.get()` and no `.value`.

### 2. `state`

`state<T>(initial: T, options?: { equal?: (a: T, b: T) => boolean })` creates a writable value.

- `.set(v)` stores `v`. If `equal(old, v)` is true, nothing happens: no dependent recomputes and no `on()` runs. The default `equal` is `Object.is`.
- `.update(fn)` is `.set(fn(current))`, reading `current` untracked.
- Mutating an object held in a `state` doesn't notify anyone. Write a new value instead. (A dev-mode check that freezes values is an unresolved question.)

### 3. `derived`

`derived<T>(fn: () => T, options?: { equal })` creates a read-only computed value.

- **Lazy:** `fn` runs only when the value is read and something it read has changed.
- **Memoised:** reading it again with no change returns the cached value without running `fn`.
- **Pure:** writing any `state` inside `fn` throws `DR0201`. Creating an `on()` inside `fn` throws `DR0202`.
- **Dynamic dependencies:** dependencies are whatever `fn` read on its last run, so branches that weren't taken aren't tracked.
- If `fn` throws, the error is cached and rethrown on every read until a dependency changes.

`derived` is the only way to derive state. The docs and a lint rule flag `on()` handlers that only copy one state into another.

### 4. `batch` and write timing

- Outside a batch, each write is its own update.
- `batch(fn)` runs `fn` and holds back all reactions until it returns. Batches nest; only the outermost one flushes.
- **Reads always see the latest writes**, even inside a batch: `count.set(1); total()` inside a batch returns a value computed from `1`.
- Glitch-free: a `derived` never runs with some of its inputs updated and others not.

### 5. Flush order

When an update finishes (the outermost batch returns, or a single write outside any batch), Dridha schedules a **flush** on a microtask. A flush has two phases:

1. **Render.** DOM bindings whose inputs changed are updated, parents before children (document order).
2. **Effects.** `on()` handlers whose triggers changed run in **topological order**: a handler whose trigger depends on another handler's trigger output runs after it. Handlers at the same depth run in creation order.

Writes made by handlers start another pass of the same flush (render, then effects) until nothing is dirty.

Server rendering has no flush: SSR renders once from the current values and never runs `on()` handlers.

### 6. `on(trigger, handler)`

```ts
on(trigger, handler, options?) → Disposer
```

- `trigger` is a reactive value, an array of them, or an event source. Only the trigger is tracked.
- `handler(value, previous)` receives the trigger's current and previous value, and **always runs untracked**: reads inside it never subscribe. `untracked()` inside a handler is allowed and has no extra effect.
- The handler runs after the trigger changes, once per flush. It doesn't run on creation unless `options.immediate` is `true`.
- The handler may return a cleanup function. It runs before the next run of the handler and when the owner is destroyed. `onCleanup(fn)` inside the handler does the same.
- `on()` returns a disposer. Calling it stops the handler and runs its pending cleanup.
- `on()` must be called with an **owner** (inside a component's `setup()`, another handler, or `root()`). Called without one, it throws `DR0203` in dev mode, so effects can't leak.

### 7. Cycle detection

A handler may write state. Within one flush, **each handler runs at most once**. If a handler would be triggered a second time in the same flush, that is a **cycle**, whether the loop is direct (it writes its own trigger) or indirect (A writes what triggers B, and B writes what triggers A).

- **Dev mode:** throws `DR0204` with the chain of writes, for example `on#3 (cart.ts:12) wrote items → total → on#7 (summary.ts:8) wrote discount → total → on#3`.
- **Production:** the write is kept, the repeat run is dropped, and the cycle is logged once per handler.

The check follows *writes*, not reads, so `untracked()` can never hide a cycle.

### 8. `untracked`

`untracked(fn)` runs `fn` and returns its result without subscribing to anything read inside it. It works in `derived`, in templates (through a setup helper) and in `setup()`.

### 9. Ownership and disposal

Every reactive node is created under an owner: a component instance, a handler run, or a `root()`. Destroying an owner disposes everything it owns, children before parents, cleanups in reverse order of registration.

`root(fn)` creates a detached owner and passes `fn` a `dispose` function. It's for code outside components, such as stores created at app start or tests.

`state` and `derived` don't need an owner; they're garbage-collected like normal objects once nothing references them.

### 10. `resource`

```ts
resource({ key, load, initial? }) → Resource<T>
```

- `key: () => K | undefined` is tracked. When it returns `undefined`, the resource is `idle` and doesn't load.
- `load({ key, signal }) → Promise<T>` runs untracked. When the key changes, the previous load's `AbortSignal` is aborted and its result ignored.
- `r.value()` returns the last successful value (or `initial`, or `undefined`). It keeps the old value while a new key loads.
- `r.status()` is one of `idle`, `loading`, `ready`, `error`. It's an open union (RFC 0001).
- `r.error()` returns the last error, cleared on the next successful load.
- `r.reload()` loads again with the current key.
- During SSR, `resource` loads are awaited before the enclosing `@defer` boundary or component flushes, and their values are transferred to the client ([RFC 0006](0006-islands-and-serialisation.md)).

### 11. Optional RxJS-style facade

`@dridha/rx-compat` provides `BehaviorSubject`, `Subject` and `Observable`-shaped objects backed by `state`. Subscribers are notified **synchronously**, as in RxJS. Templates and `derived` track them like any state. `fromStream()` and `toStream()` bridge real RxJS or any `Symbol.observable` source. This package gets its own RFC in Phase 1.

## Candidate API

From `@dridha/ui`:

```ts
function state<T>(initial: T, options?: { equal?: (a: T, b: T) => boolean }): State<T>;
function derived<T>(fn: () => T, options?: { equal?: (a: T, b: T) => boolean }): Readable<T>;
function on<T>(trigger: Trigger<T>, handler: (value: T, previous: T | undefined) => void | (() => void), options?: { immediate?: boolean }): Disposer;
function batch<T>(fn: () => T): T;
function untracked<T>(fn: () => T): T;
function root<T>(fn: (dispose: Disposer) => T): T;
function onCleanup(fn: () => void): void;
function resource<T, K>(options: { key: () => K | undefined; load: (ctx: { key: K; signal: AbortSignal }) => Promise<T>; initial?: T }): Resource<T>;

interface Readable<T> { (): T }                                  // @dridhaImplements
interface State<T> extends Readable<T> { set(v: T): void; update(fn: (v: T) => T): void }   // @dridhaImplements
interface Resource<T> { value: Readable<T | undefined>; status: Readable<ResourceStatus>; error: Readable<unknown>; reload(): void }  // @dridhaImplements
type ResourceStatus = 'idle' | 'loading' | 'ready' | 'error';
type Trigger<T> = Readable<T> | readonly Readable<unknown>[] | EventSource<T>;
type Disposer = () => void;
```

## Behaviour guarantees

1. R1: Reading a `state` returns the last value set, inside and outside a batch.
2. R2: A `derived` doesn't run until read, and doesn't run again when read with no changed dependency.
3. R3: A `derived` never observes a partly-updated set of inputs (diamond test: `a → b, a → c, (b, c) → d` runs `d` once per change of `a`, with consistent `b` and `c`).
4. R4: `set()` with an equal value triggers nothing.
5. R5: Writing state inside `derived` throws `DR0201`.
6. R6: `on()` handlers don't subscribe to anything they read.
7. R7: `on()` handlers run after the render phase, in topological then creation order, once per flush.
8. R8: A handler re-triggered in the same flush throws `DR0204` in dev mode with the write chain, and runs only once in production.
9. R9: `untracked()` inside a handler doesn't stop a cycle from being detected.
10. R10: Cleanups run before the next handler run and on owner disposal, in reverse registration order.
11. R11: Changing a `resource` key aborts the previous load and ignores its result.
12. R12: `resource.value()` keeps the previous value while a new key loads.
13. R13: `on()` without an owner throws `DR0203` in dev mode.

## Alternatives considered

- **Auto-tracking effects (`effect(() => …)`).** Simpler to write, but any read inside becomes a trigger, which is how cascades start. Rejected in favour of explicit triggers.
- **`.value` or `.get()` accessors.** Two read styles are worse than one; calling the value works the same in templates and code.
- **Running effects synchronously on write.** Easier to reason about for a single write, but makes order depend on write order and breaks glitch-freedom across multiple writes.
- **Push-based eager `derived`.** Wastes work for values nobody reads, and makes laziness impossible to add later.

## Unresolved questions

1. Type names: `Readable<T>` and `State<T>` are permanent once released. Alternatives: `Read<T>` / `Write<T>`, `Reactive<T>` / `Writable<T>`. Recommendation: `Readable` / `State`.
2. Dev-mode freezing of objects stored in `state`, to catch mutation. Recommendation: yes, dev mode only, with an opt-out per state.
3. Should `on()` accept a `derived` expression inline (`on(() => a() + b(), …)`)? Recommendation: no; it reintroduces auto-tracking in disguise. Use a named `derived`.
4. Microtask flush vs `requestAnimationFrame` for the render phase. Recommendation: microtask (deterministic and testable); revisit with benchmarks in Phase 1.
