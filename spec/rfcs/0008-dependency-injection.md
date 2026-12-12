---
rfc: 0008
title: Dependency injection
status: draft
created: 2026-12-12
packages: ["@dridha/ui"]
---

# RFC 0008: Dependency injection

## Summary

Dependency injection uses typed tokens, `provide()` and `inject()`, with a hierarchy of injectors: app, request (server), route, component and surface. There are no decorators and no reflection metadata. Each server request gets its own injector so requests never share state.

## Motivation

Apps need to swap implementations (an HTTP client in tests, a design-system mapping per tenant, a sanitizer) without passing objects through every component. Module-level singletons make that hard and are dangerous on a server, where one process serves many users. A typed, hierarchical injector solves both, and the same hierarchy carries themes, component mappings and error handlers in the other RFCs.

## Design

### 1. Tokens

```ts
const API_URL = token<string>('API_URL');
const Logger = token<Logger>('Logger', { factory: () => consoleLogger() });
```

- `token<T>(description, options?)` creates a unique typed key. Two tokens with the same description are different tokens.
- `options.factory` gives a **default provider**: if nothing provides the token, the factory runs once per **app** injector the first time it's injected. Unused default factories are tree-shaken.

### 2. Providers

```ts
provide(API_URL, { value: 'https://api.example.com' })
provide(Logger, { factory: () => remoteLogger(inject(API_URL)) })
provide(Logger, { existing: OtherLoggerToken })
```

- `{ value }` provides a fixed value. `{ factory }` runs once per injector that provides it, on first use, inside an injection context (so it may call `inject()`). `{ existing }` aliases another token.
- A factory may register cleanup with `onCleanup()`; it runs when its injector is destroyed.
- Providers are given to `createApp(root, { providers })`, to route definitions, to `component({ providers })`, to `<dr-surface [providers]>`, and to `renderToStream(app, request, { providers })` for per-request values.

### 2a. Creating, mounting and hydrating an app

`createApp(root, { providers })` creates the app injector and returns an `App`:

- `app.mount(target)` renders the root component into `target` (an element) on the client.
- `app.hydrate(target?)` adopts server-rendered HTML instead, hydrating its islands ([RFC 0006](0006-islands-and-serialisation.md)). `target` defaults to `document.body`.
- `app.destroy()` destroys the whole tree and the app injector.
- On the server, the same `App` is passed to `renderToStream()`, which creates a request injector under the app injector for each call.

### 3. Hierarchy and lookup

```
platform  (process; server only, for truly global services)
 └─ app
     └─ request   (server only, one per renderToStream call)
         └─ route
             └─ component  (only if the component declares providers)
                 └─ surface (a <dr-surface>, for SDUI catalogs and mappings)
```

- `inject(token)` looks in the current injector, then each parent, up to the root. The first provider found wins.
- Not found and no default factory: throws `DR0801` with the token description and the injector path.
- `inject(token, { optional: true })` returns `undefined` instead of throwing.
- `inject(token, { self: true })` looks only in the current injector; `{ skipSelf: true }` starts at the parent.
- A factory that injects its own token, directly or indirectly, throws `DR0802` with the cycle.

### 4. Injection context

`inject()` works only synchronously in:

- a component's `setup()`;
- a provider factory;
- an `onServer` hook, including after an `await` inside it (its context is captured when it starts, [RFC 0006](0006-islands-and-serialisation.md) section 7);
- `runInInjectionContext(injector, fn)`.

Anywhere else, it throws `DR0803`. This keeps dependencies visible at creation time and makes injection work the same in compiled and uncompiled code.

### 5. Lifetime

- A value from a factory lives as long as the injector that provided it.
- Destroying a component destroys its injector (if it has one) and runs its factories' cleanups.
- A request injector is destroyed when its response stream ends.

### 6. Server isolation

- Each `renderToStream()` call creates a request injector. Anything that holds per-user data (session, HTTP transfer cache, `resource` cache) is provided there.
- Values provided at app level on the server are shared by all requests. The docs say so plainly, and dev mode warns (`DR0804`) when a provider at app or platform level holds a `state` that a component writes during SSR.
- Module-level variables are outside DI and can't be policed; the docs recommend tokens instead.

### 7. Editions

There is one DI container per app, shared by all editions (RFC 0001 section 5). A library compiled with an older edition injects the same tokens from the same injectors.

### 8. Testing

`@dridha/testing` creates an app injector for each test and accepts provider overrides: `render(UserCard, { providers: [provide(Api, { value: fakeApi })] })`.

## Candidate API

From `@dridha/ui`:

```ts
function token<T>(description: string, options?: { factory?: () => T }): Token<T>;
function provide<T>(token: Token<T>, provider: { value: T } | { factory: () => T } | { existing: Token<T> }): Provider;
function inject<T>(token: Token<T>): T;
function inject<T>(token: Token<T>, options: { optional: true; self?: boolean; skipSelf?: boolean }): T | undefined;
function runInInjectionContext<R>(injector: Injector, fn: () => R): R;
function createApp(root: Component<object>, options?: { providers?: readonly Provider[] }): App;

interface Token<T> { readonly description: string }            // @dridhaImplements
interface Provider {}                                            // @dridhaImplements (opaque)
interface Injector { get<T>(token: Token<T>): T }                // @dridhaImplements
interface App {                                                 // @dridhaImplements
  mount(target: Element): void;
  hydrate(target?: Element): void;
  destroy(): void;
  readonly injector: Injector;
}
```

## Behaviour guarantees

1. D1: `inject()` returns the nearest provider's value.
2. D2: A factory runs at most once per providing injector.
3. D3: A missing provider throws `DR0801` naming the token and injector path; `optional` returns `undefined`.
4. D4: A provider cycle throws `DR0802`.
5. D5: `inject()` outside an injection context throws `DR0803`.
6. D6: Two concurrent `renderToStream()` calls never see each other's request-level values.
7. D7: Destroying an injector runs its factories' cleanups.
8. D8: An unused token default factory doesn't run.

## Alternatives considered

- **Decorators and reflection metadata.** Ties DI to TypeScript decorator emit; rejected with class components.
- **React-style context only.** Covers component trees but not services, factories, lifetimes or server request scope.
- **Module singletons.** Simple, but unsafe on the server and hard to swap in tests.

## Unresolved questions

1. Should the platform injector exist in v1? Recommendation: yes, but undocumented for apps until a real need appears.
2. Multi-providers (several values for one token, such as plugins). Recommendation: add `provide(token, { multi: … })` later as an additive option if needed; not in v1.
3. Name of `createApp`: it also appears in other frameworks. Recommendation: keep; it describes what it does, and section 2a now defines its `App` result.
