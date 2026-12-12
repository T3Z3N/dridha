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
2. **Effects.** `on()` handlers whose triggers changed run in **creation order** (the order the `on()` calls were made).

Writes made by handlers start another pass of the same flush (render, then effects) until nothing is dirty. A handler triggered again by a later pass runs again, unless that is a cycle (section 7).

Dridha doesn't promise any other ordering between handlers: handlers don't declare what they write, so a "topological" order between them can't be computed.

**Edge cases:**

- A handler disposed by an earlier handler in the same flush doesn't run.
- If a handler throws, the error goes to the owner's error handler ([RFC 0003](0003-components-and-lifecycle.md) section 7), the rest of the flush continues, and the scheduler is always left in a clean state for the next flush.
- A flush stops after 100 passes; reaching the limit throws `DR0205` in dev mode and logs it in production. A correct app never gets near it, because cycles are caught first.

Server rendering has no flush: SSR renders once from the current values and never runs `on()` handlers.

### 6. `on(trigger, handler)`

```ts
on(trigger, handler, options?) → Disposer
```

- `trigger` is a reactive value, a tuple of them, or a `Subscribable` (any object with `subscribe(listener) → unsubscribe`, such as a component `Output`). Only the trigger is tracked.
- `handler(value, previous)` receives the trigger's current and previous value; for a tuple trigger, tuples of the current and previous values, each element keeping its own type. It **always runs untracked**: reads inside it never subscribe. `untracked()` inside a handler is allowed and has no extra effect.
- The handler must be synchronous. An `async` handler is a type error (its return type is checked against `void | (() => void)`), and a returned promise throws `DR0206` in dev mode. Asynchronous work belongs in `resource()`.
- The handler runs after the trigger changes, once per flush. It doesn't run on creation unless `options.immediate` is `true`.
- The handler may return a cleanup function. It runs before the next run of the handler and when the owner is destroyed. `onCleanup(fn)` inside the handler does the same.
- `on()` returns a disposer. Calling it stops the handler and runs its pending cleanup.
- `on()` must be called with an **owner** (inside a component's `setup()`, another handler, or `root()`). Called without one, it throws `DR0203` in dev mode, so effects can't leak.

### 7. Cycle detection

A handler may write state. Dridha records, for every pending handler run, the **chain of writes that caused it**: which handler wrote which value, which made which trigger change. A run is a **cycle** when its causing chain already contains the same handler. That covers direct loops (a handler writes its own trigger) and indirect ones (A writes what triggers B, and B writes what triggers A).

A handler that simply runs twice in one flush for *independent* reasons is not a cycle. Example: `on#2` listens to `[a, b]` and `on#1` writes `b` when `a` changes. When `a` changes, `on#2` runs (cause: `a`), then `on#1` writes `b`, and `on#2` runs again (cause: `on#1`). Neither chain contains `on#2`, so both runs are allowed.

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
- `r.value()` returns the last successful value (or `initial`, or `undefined`). It keeps the old value while a new key loads, and also after a failed load.
- `r.status()` is one of `idle`, `loading`, `ready`, `error`. It's an open union (RFC 0001): code that switches on it must handle unknown values.
- `r.error()` returns the error of the last load if it failed, and `undefined` otherwise. It's cleared when the next load starts.
- `r.reload()` loads again with the current key.
- During SSR, `resource` loads are awaited before the enclosing `@defer` boundary or component flushes, and their values are transferred to the client ([RFC 0006](0006-islands-and-serialisation.md)).

### 11. Optional RxJS-style facade

`@dridha/rx-compat` provides `BehaviorSubject`, `Subject` and `Observable`-shaped objects backed by `state`. Subscribers are notified **synchronously**, as in RxJS. Templates and `derived` track them like any state. `fromStream()` and `toStream()` bridge real RxJS or any `Symbol.observable` source. This package gets its own RFC in Phase 1.

## Candidate API

From `@dridha/ui`:

```ts
function state<T>(initial: T, options?: { equal?: (a: T, b: T) => boolean }): State<T>;
function derived<T>(fn: () => T, options?: { equal?: (a: T, b: T) => boolean }): Readable<T>;
function on<T>(trigger: Readable<T> | Subscribable<T>, handler: (value: T, previous: T | undefined) => void | (() => void), options?: { immediate?: boolean }): Disposer;
function on<const Ts extends readonly Readable<unknown>[]>(trigger: Ts, handler: (values: ValuesOf<Ts>, previous: ValuesOf<Ts> | undefined) => void | (() => void), options?: { immediate?: boolean }): Disposer;
function batch<T>(fn: () => T): T;
function untracked<T>(fn: () => T): T;
function root<T>(fn: (dispose: Disposer) => T): T;
function onCleanup(fn: () => void): void;
function resource<T, K>(options: { key: () => K | undefined; load: (ctx: { key: K; signal: AbortSignal }) => Promise<T>; initial?: T }): Resource<T>;

interface Readable<T> { (): T }                                  // @dridhaImplements
interface State<T> extends Readable<T> { set(v: T): void; update(fn: (v: T) => T): void }   // @dridhaImplements
interface Resource<T> { value: Readable<T | undefined>; status: Readable<ResourceStatus>; error: Readable<unknown>; reload(): void }  // @dridhaImplements
type ResourceStatus = 'idle' | 'loading' | 'ready' | 'error' | (string & {});   // open union (RFC 0001)
interface Subscribable<T> { subscribe(listener: (value: T) => void): () => void }   // @consumerImplements
type ValuesOf<Ts extends readonly Readable<unknown>[]> = { [K in keyof Ts]: Ts[K] extends Readable<infer V> ? V : never };
type Disposer = () => void;
```

## Behaviour guarantees

1. R1: Reading a `state` returns the last value set, inside and outside a batch.
2. R2: A `derived` doesn't run until read, and doesn't run again when read with no changed dependency.
3. R3: A `derived` never observes a partly-updated set of inputs (diamond test: `a → b, a → c, (b, c) → d` runs `d` once per change of `a`, with consistent `b` and `c`).
4. R4: `set()` with an equal value triggers nothing.
5. R5: Writing state inside `derived` throws `DR0201`.
6. R6: `on()` handlers don't subscribe to anything they read.
7. R7: `on()` handlers run after the render phase, in creation order.
8. R8: A handler run whose causing write chain contains that same handler throws `DR0204` in dev mode with the chain, and is dropped in production.
9. R9: `untracked()` inside a handler doesn't stop a cycle from being detected.
10. R10: Cleanups run before the next handler run and on owner disposal, in reverse registration order.
11. R11: Changing a `resource` key aborts the previous load and ignores its result.
12. R12: `resource.value()` keeps the previous value while a new key loads.
13. R13: `on()` without an owner throws `DR0203` in dev mode.
14. R14: A handler re-triggered by an independent cause in the same flush runs again without a cycle error (the `[a, b]` example in section 7).
15. R15: A handler disposed earlier in the same flush doesn't run; a handler that throws doesn't stop the rest of the flush.
16. R16: Tuple triggers pass each value with its own type (checked by a type test).

## Alternatives considered

- **Auto-tracking effects (`effect(() => …)`).** Simpler to write, but any read inside becomes a trigger, which is how cascades start. Rejected in favour of explicit triggers.
- **`.value` or `.get()` accessors.** Two read styles are worse than one; calling the value works the same in templates and code.
- **Running effects synchronously on write.** Easier to reason about for a single write, but makes order depend on write order and breaks glitch-freedom across multiple writes.
- **Push-based eager `derived`.** Wastes work for values nobody reads, and makes laziness impossible to add later.

## Unresolved questions

1. Type names: `Readable<T>` and `State<T>` are permanent once released. Alternatives: `Read<T>` / `Write<T>`, `Reactive<T>` / `Writable<T>`. Recommendation: `Readable` / `State`.
2. Dev-mode freezing of objects stored in `state`, to catch mutation. Recommendation: yes, dev mode only, with an opt-out per state.
3. Should `on()` accept a `derived` expression inline (`on(() => a() + b(), …)`)? Recommendation: no; it reintroduces auto-tracking in disguise. Use a named `derived`.
4. Microtask flush vs `requestAnimationFrame` for the render phase. Recommendation: microtask (deterministic and testable). This must be settled in Phase 1: changing it after 1.0 would be an observable behaviour change.
