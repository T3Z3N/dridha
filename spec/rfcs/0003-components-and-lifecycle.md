---
rfc: 0003
title: Component model and lifecycle
status: draft
created: 2026-12-12
packages: ["@dridha/ui"]
---

# RFC 0003: Component model and lifecycle

## Summary

A component is declared with `component({ selector, template, styles, setup })`. `setup()` is a plain function that runs once per instance and returns the values the template uses. Inputs, models, outputs and element refs are created in `setup()` and identified by the key they're returned under. Four lifecycle hooks cover server, mount, cleanup and destroy.

## Motivation

Class components with decorators tie a framework to TypeScript's decorator history and make tree-shaking and lowering harder. A single function that runs once has no `this`, no re-render loop and no hook-ordering rules, and its return value is an explicit list of what the template may use. That explicit list is also what the registry extracts for SDUI and the agent.

## Design

### 1. Declaring a component

```ts
export const UserCard = component({
  selector: 'dr-user-card',
  template: './user-card.component.html',
  styles: './user-card.component.scss',
  setup() {
    const user = input.required<User>();
    const expanded = state(false);
    const initials = derived(() => user().name.split(' ').map((p) => p[0]).join(''));
    const selected = output<User>();
    const nameEl = ref<HTMLElement>();
    return { user, expanded, initials, selected, nameEl, toggle: () => expanded.update((v) => !v) };
  },
});
```

Options:

| Option | Required | Meaning |
|---|---|---|
| `selector` | yes | Custom-element name: lower case, contains a hyphen, valid per the HTML custom element name rules. |
| `template` | yes | A path relative to the `.ts` file, or an inline `` html`…` `` template. |
| `styles` | no | A path, or an array of paths, relative to the `.ts` file. Or inline `` css`…` ``. |
| `setup` | no | Runs once per instance. Defaults to returning `{}`. |
| `encapsulation` | no | `'emulated'` (default), `'shadow'` or `'global'` ([RFC 0007](0007-styling-and-layers.md)). |
| `vendorStyles` | no | `false` opts this component out of vendor CSS scoped to the app ([RFC 0007](0007-styling-and-layers.md) section 4). Default `true`. |
| `hydrate` | no | `true` forces the component to be an island ([RFC 0006](0006-islands-and-serialisation.md)). |
| `providers` | no | DI providers for this component and its children ([RFC 0008](0008-dependency-injection.md)). |

### 2. Host element

Every component renders inside a **host element** named by its selector (`<dr-user-card>`). The host is a real element in the DOM and in SSR output. It carries scoping attributes, island markers and accessibility attributes, and it's what consumers target with CSS (`:host` inside the component, the tag name outside).

The host gets no default styles; it behaves like any unknown inline element. Components that need block layout set it with `:host { display: block }`.

### 3. `setup()` rules

- `setup()` runs **once per instance**, synchronously, and untracked. Reads inside it don't subscribe the component to anything.
- It must return a plain object (or nothing). The returned object is the **template context**: the template can use only these names, plus template locals.
- It must not be `async`. Asynchronous work goes into `resource()` or `onServer`.
- `input()`, `model()`, `output()`, `ref()`, `onServer()`, `onMount()` and `onDestroy()` may only be called **synchronously inside `setup()`**. Calling them anywhere else throws `DR0301` in dev mode.
- Other functions have their own, wider rules: `on()` needs an owner ([RFC 0002](0002-reactivity.md) section 6, `DR0203`), `inject()` needs an injection context ([RFC 0008](0008-dependency-injection.md) section 4, `DR0803`), and `onCleanup()` needs an owner (`setup()`, an `on()` handler, `onMount`, or a provider factory).

### 4. Inputs, models, outputs and refs are named by their return key

`input()`, `model()`, `output()` and `ref()` create markers. Their public name is **the key under which `setup()` returns them**.

- `return { user }` makes an input named `user`, bound in a parent template as `[user]="…"`.
- An input, model, output or ref that isn't returned throws `DR0302` in dev mode, because nobody could bind it.
- `input('label', …)`-style string names are not used. One name, in one place.
- `input<T>()` with no default reads as `T | undefined`; `input<T>(defaultValue)` reads as `T`. `input.required<T>()` must be bound and reads as `T`; a missing required input throws `DR0303` when the parent renders. An optional `transform` converts the bound value.
- `model<T>()` / `model<T>(defaultValue)` / `model.required<T>()` follow the same typing rules. A model is a writable input for two-way binding. Writing it with `.set()` updates the local value and emits `<name>Change` to the parent ([RFC 0004](0004-template-syntax.md) section 4).
- `output<T>()` returns an emitter. `selected.emit(user)` calls the parent's `(selected)` handler synchronously, with `$event` set to `user`.
- `ref<T>()` is a `Readable<T | undefined>`. The template binds an element to it with `#nameEl`. It's `undefined` during SSR and is set before `onMount` runs. For an element, `T` is the element type. For a component, use `ref<typeof UserCard>()`: the ref then holds a `ComponentRef<C>`, which gives the component's host element and its returned context `C`.

The compiler reads the return statement syntactically to extract inputs and outputs for the manifest. When the return isn't an object literal, extraction falls back to runtime introspection of the returned object.

### 5. Lifecycle

| Hook | Runs | Notes |
|---|---|---|
| `onServer(fn)` | Server only, after `setup()`, before this component's HTML is flushed | May be `async`; SSR awaits it. Never runs on the client. |
| `onMount(fn)` | Client only, once the component is live in the DOM | For a hydrated island it runs after hydration. Static SSR output never runs it. May return a cleanup. |
| `onCleanup(fn)` | Registers a teardown on the current owner | Same as returning a cleanup. Usable in `setup()`, `on()` handlers and `onMount`. |
| `onDestroy(fn)` | Client, when the component is removed | Runs after every cleanup registered by `on()`, `onMount` and `onCleanup`. |

**Order on the client (new instance):**

1. Parent creates the child's injector and resolves its inputs.
2. `setup()` runs.
3. The template renders and children are created (each child does steps 1–4 before the parent continues).
4. Refs are assigned.
5. After the whole tree is inserted into the document, `onMount` hooks run, **children before parents**.

**Order on destroy:** cleanups of `on()` handlers, `onMount` and `onCleanup`, in reverse registration order, then `onDestroy`, **children before parents**. The host element is then removed.

**On the server:** `setup()`, then `onServer` (awaited), then the template renders to the stream. `onMount`, `onDestroy` and `on()` handlers never run on the server.

### 6. Children and slots

A component receives children through slots ([RFC 0004](0004-template-syntax.md) section 6). Slot content belongs to the **parent**: it's compiled in the parent's template context, and its bindings and handlers use the parent's values.

### 7. Errors

- An error thrown by `setup()`, by rendering, or by a lifecycle hook goes to the nearest **error handler** in the DI tree (`provideErrorHandler`), with the component path. The default handler logs it and, in dev mode, shows an overlay.
- The failed component renders nothing; its siblings and parents keep working.
- A template-level error boundary (`@try` / `@catch`) is proposed as an unresolved question.

## Candidate API

From `@dridha/ui`:

```ts
function component<C extends object>(options: ComponentOptions<C>): Component<C>;
const input: InputFn;
const model: ModelFn;
function output<T = void>(): Output<T>;
function ref<T extends Element>(): Readable<T | undefined>;
function ref<T extends Component<object>>(): Readable<ComponentRef<ContextOf<T>> | undefined>;
function onServer(fn: () => void | Promise<void>): void;
function onMount(fn: () => void | (() => void)): void;
function onDestroy(fn: () => void): void;
function onCleanup(fn: () => void): void;          // also listed in RFC 0002
function html(strings: TemplateStringsArray, ...values: never[]): InlineTemplate;
function css(strings: TemplateStringsArray, ...values: never[]): InlineStyles;
function provideErrorHandler(handler: (error: unknown, context: { componentPath: string[] }) => void): Provider;

interface InputFn {                                             // @dridhaImplements
  <T>(): Input<T | undefined>;
  <T>(defaultValue: T, options?: { transform?: (v: unknown) => T }): Input<T>;
  required<T>(options?: { transform?: (v: unknown) => T }): Input<T>;
}
interface ModelFn {                                             // @dridhaImplements
  <T>(): Model<T | undefined>;
  <T>(defaultValue: T): Model<T>;
  required<T>(): Model<T>;
}
interface ComponentOptions<C extends object> {                  // @consumerImplements (passed in by consumers; Dridha only adds optional keys)
  selector: string;
  template: string | InlineTemplate;
  styles?: string | readonly string[] | InlineStyles;
  setup?: () => C | void;
  encapsulation?: 'emulated' | 'shadow' | 'global';
  vendorStyles?: boolean;
  hydrate?: boolean;
  providers?: readonly Provider[];
}
interface Component<C extends object> { readonly selector: string }   // @dridhaImplements (opaque)
interface ComponentRef<C extends object> { readonly host: HTMLElement; readonly context: C }   // @dridhaImplements
type ContextOf<T> = T extends Component<infer C> ? C : never;
interface InlineTemplate { readonly source: string }            // @dridhaImplements (created only by html``)
interface InlineStyles { readonly source: string }              // @dridhaImplements (created only by css``)
interface Input<T> extends Readable<T> {}                       // @dridhaImplements
interface Model<T> extends State<T> {}                          // @dridhaImplements
interface Output<T> extends Subscribable<T> { emit(value: T): void }   // @dridhaImplements
```

`html` and `css` take no interpolations; templates and styles are static text. `input` and `model` are callable objects rather than function-plus-namespace merges, so they compile to plain JavaScript and tree-shake cleanly.

## Behaviour guarantees

1. P1: `setup()` runs exactly once per instance and never re-runs on state changes.
2. P2: Reads inside `setup()` create no subscriptions.
3. P3: An input is bindable by the key it's returned under; an unreturned input throws `DR0302` in dev mode.
4. P4: A missing required input throws `DR0303` when the parent renders.
5. P5: `output.emit()` calls the parent handler synchronously with `$event`.
6. P6: Refs are `undefined` during `setup()` and on the server, and set before `onMount`.
7. P7: `onMount` runs children-first, after insertion into the document; for islands, after hydration.
8. P8: On destroy, cleanups run in reverse registration order, then `onDestroy`, children before parents.
9. P9: `onServer` runs only on the server and is awaited before the component's HTML is flushed.
10. P10: `input`, `model`, `output`, `ref`, `onServer`, `onMount` and `onDestroy` called outside synchronous `setup()` throw `DR0301` in dev mode.
11. P11: An error in one component's `setup()` doesn't stop its siblings from rendering.

## Alternatives considered

- **Class components with decorators.** Rejected in the plan: harder to tree-shake and lower, tied to decorator semantics.
- **String names on `input('user')`.** Two names to keep in sync (the variable and the string). The return key is already unique and visible to the template.
- **No host element (fragments).** Saves one element, but complicates scoping, islands, hydration markers and the design-system mapping, all of which need a stable anchor.
- **Re-running a render function (React model).** Needs hook-ordering rules and memoisation; fine-grained reactivity makes it unnecessary.

## Unresolved questions

1. Template error boundaries: add `@try { } @catch (e) { }` to the template syntax for v1? Recommendation: yes, as part of RFC 0004, since adding it later is allowed but apps need it early.
2. Should a host element get `display: contents` by default? Recommendation: no; it hides the host from some accessibility trees in older browsers and surprises layout. Leave it to the component.
3. `selector` prefix rules: require a prefix per package (like `dr-` for Dridha's own)? Recommendation: recommend in docs, don't enforce.
