---
rfc: 0004
title: Template syntax
status: draft
created: 2026-12-12
packages: ["@dridha/ui", "@dridha/compiler", "@dridha/language-tools"]
---

# RFC 0004: Template syntax

## Summary

Templates are HTML plus a small syntax that can only grow: interpolation, property, event and two-way bindings, element refs, and `@`-blocks for control flow, slots and deferred content. Expressions can't assign, can't reach globals and are always escaped. Raw HTML needs a `TrustedHtml` value. A template means exactly what the HTML it emits means.

## Motivation

Template syntax is part of the contract (RFC 0001), so every rule here is permanent. Three goals drive it: the same template must render identically on server and client; it must be type-checkable by the consumer's own TypeScript; and it must be safe by default when content comes from servers and AI agents.

## Design

### 1. Parsing

- Templates are parsed by Dridha's own parser, following the WHATWG HTML tokenizer rules for elements, attributes, character references and void elements.
- Attribute names keep their case (`[ariaLabel]`, `(valueChange)`), unlike plain HTML.
- **Self-closing tags** are allowed only on Dridha components and `<dr-slot>` elements: `<dr-icon name="x" />` is expanded to `<dr-icon name="x"></dr-icon>`. A self-closing native non-void element (`<div />`, `<span />`) is compile error `DR0401`. Emitted DOM and SSR HTML always use end tags.
- **Foreign content:** inside `<svg>` and `<math>`, self-closing tags are allowed (`<path d="…" />`), because HTML gives the trailing slash its XML meaning there.
- `<script>` and `<style>` elements are not allowed in templates (`DR0408`). Scripts belong in `setup()`, styles in the component's `styles`.
- `{{ }}` is only allowed in text content. Inside an attribute value (`title="{{ x }}"`) it is compile error `DR0409`; use `[title]="x"` or `[attr.title]`.
- **Whitespace:** text nodes containing only whitespace between two tags are removed; other runs of whitespace collapse to one space. Inside `<pre>` and `<textarea>`, and in elements marked `dr-preserve-whitespace`, whitespace is kept exactly.
- **Literal `{{` and `@`:** write `&#123;&#123;` and `&#64;`.
- HTML comments are removed from output.

### 2. Expressions

Template expressions are a subset of JavaScript:

- **Allowed:** literals (string, number, boolean, `null`, `undefined`, template literals), names from the template context and template locals, property access (`.`, `?.`, `[ ]`), calls, unary and binary operators, `? :`, `??`, `&&`, `||`, array and object literals, and arrow functions **only as event-handler bodies** (section 3).
- **Not allowed (compile errors):** assignment of any kind (`=`, `+=`, `++`, …), `new`, `delete`, `typeof` checks against undeclared names, `this`, `await`, `yield`, regular-expression literals, comma sequences, and any name not in the context.
- **No globals.** `window`, `document`, `Math`, `JSON` and `console` are not reachable. Anything a template needs comes from `setup()`. This keeps templates deterministic and server-safe.
- Expressions run untracked except where a binding subscribes to what they read.

### 3. Bindings

| Syntax | Target | Meaning |
|---|---|---|
| `{{ expr }}` | text | Sets the text content of a text node. Always escaped. `null` and `undefined` render as empty. |
| `name="literal"` | attribute | A static attribute. |
| `[prop]="expr"` | native element | Sets the DOM **property** `prop`. |
| `[prop]="expr"` | component | Sets the component **input** `prop`. Unknown input is compile error `DR0402`. |
| `[attr.name]="expr"` | any element | Sets the attribute `name`. `null`, `undefined` and `false` remove it. |
| `[class.name]="expr"` | any element | Adds or removes class `name`. |
| `[style.prop]="expr"` | any element | Sets one style property, for example `[style.width.px]="w()"`. |
| `(event)="statement"` | native element | Listens to DOM event `event`. `$event` is the `Event`. |
| `(output)="statement"` | component | Listens to output `output`. `$event` is the emitted value. |
| `[(name)]="target"` | element or component | Two-way binding (section 4). |
| `#name` | element or component | Assigns the element or component to the `ref` returned as `name`. |

**Event statements** are one expression, usually a call: `(click)="toggle()"`, `(input)="query.set($event.target.value)"`. An arrow function is allowed for passing a callback. Event handlers run **synchronously inside the native event**, never deferred, so user-activation-gated APIs (opening windows, clipboard, A2UI `openUrl`) work.

**Security rules for bindings** (compile errors where static, runtime errors where dynamic):

- `[innerHTML]`, `[outerHTML]`, `[srcdoc]` and any `on*` property or attribute can't be bound (`DR0403`). Use `[html]` (section 7).
- A URL that fails the check below renders as `about:blank#blocked` and logs `DR0404`.
- `[style.*]` bindings set one property through the CSSOM, never a style string. `[attr.style]` and `[style]` (whole style strings) are compile error `DR0403`.
- URL checking parses the value with the WHATWG URL parser (relative values against the document base), then **allows only** `https:`, `http:`, `mailto:` and `tel:`, plus relative URLs. Everything else is rejected, including `javascript:`, `data:` and `blob:`, whatever whitespace, control characters or case is used to disguise them. Exception: `data:image/png`, `data:image/jpeg`, `data:image/gif` and `data:image/webp` on `<img src>` (not `data:image/svg+xml`, which can contain script).
- The URL rule covers every URL-valued target: `href`, `src`, `srcset` (each candidate checked), `action`, `formaction`, `data` (on `<object>`), `poster`, `cite`, `background`, `xlink:href` and `ping`.
- `bypassUrlCheck(url)` returns a `TrustedUrl` that skips the scheme check. The name says what it does: it's for URLs the app itself constructed, never for user or agent input.

### 4. Two-way binding

`[(value)]="query"` is shorthand for `[value]="query()" (valueChange)="query.set($event)"`.

- The target must be a writable `state` or `model`, otherwise compile error `DR0405`.
- On a component, `value` must be a `model()` input; its change event is `valueChange`.
- On native form elements, Dridha maps the pair to the right property and event:

| Element | Binding | Property | Event |
|---|---|---|---|
| `<input>` (text-like), `<textarea>` | `[(value)]` | `value` | `input` |
| `<input type="checkbox">` | `[(checked)]` | `checked` | `change` |
| `<input type="radio">` | `[(group)]` | checked when `value` equals the target | `change` |
| `<select>` | `[(value)]` | `value` | `change` |
| `<input type="number">`, `type="range"` | `[(valueAsNumber)]` | `valueAsNumber` | `input` |

### 5. Control flow

```html
@if (user(); as u) {
  <p>{{ u.name }}</p>
} @else if (loading()) {
  <dr-spinner />
} @else {
  <p>Signed out</p>
}

@for (item of items(); track item.id) {
  <li>{{ $index + 1 }}. {{ item.label }}</li>
} @empty {
  <li>No items</li>
}

@switch (status()) {
  @case ('ready') { <p>Ready</p> }
  @case ('error') { <p>Failed</p> }
  @default { <p>Working…</p> }
}
```

- `@if (expr; as name)` binds the condition's value to `name` inside the block, and type-checking narrows it to truthy.
- `@for` **requires** `track`. The track expression must be unique per item; duplicates throw `DR0406` in dev mode. Moving, inserting or removing items never re-creates the DOM of other items. Locals: `$index`, `$count`, `$first`, `$last`, `$even`, `$odd`.
- `@switch` compares with `===`. Case expressions are evaluated once per change of the switch value.

### 6. Slots

- In a component's template, `@slot` marks where the parent's default content goes, and `@slot (name)` a named slot. A block after it is the fallback: `@slot (header) { <h2>Default</h2> }`.
- In the parent, content goes into a named slot with the `slot` attribute on an element, or a `<dr-slot name="header">` wrapper that renders no element of its own.
- Slot content is compiled in the parent's context (RFC 0003 section 6).

### 7. Raw HTML

- `[html]="content"` replaces an element's children with `content`. `content` must be a `TrustedHtml`; a `string` is a type error and a runtime error (`DR0407`).
- `[html]` is only allowed on ordinary HTML elements. On `<script>`, `<style>`, `<textarea>`, `<title>`, `<template>`, `<iframe>`, `<noscript>` and any element inside `<svg>` or `<math>` it is compile error `DR0403`, because sanitized nodes could change meaning in those parsing contexts.
- `TrustedHtml` can't be forged: it's branded with a module-private symbol, and the runtime checks every value against an internal registry of values it created. A plain object shaped like `TrustedHtml` fails the check (`DR0407`).
- `TrustedHtml` values come only from `trustHtml(raw, policy?)`, which sanitizes with `@dridha/sanitize` by default (RFC for the sanitizer is part of E0.6), or from `renderMarkdown()`.
- Sanitized content is inserted as nodes, never assigned through `innerHTML`.

### 8. `@defer`

```html
@defer (on visible) {
  <dr-chart [data]="data()" />
} @placeholder {
  <div class="chart-skeleton"></div>
} @loading (minimum 300ms) {
  <dr-spinner />
} @error {
  <p>Chart failed to load</p>
}
```

- **Triggers:** `on idle`, `on visible`, `on interaction`, `on hover`, `on timer(500ms)`, `on immediate`, and `when expr` (a reactive condition). Several triggers combine with `;` and fire on the first.
- On the client, the block's components and their code load lazily when the trigger fires.
- **During SSR**, `@defer` content is rendered on the server by default and streamed when its resources resolve ([RFC 0006](0006-islands-and-serialisation.md)). `@defer (hydrate on visible)` delays only the hydration of server-rendered content.
- `@placeholder`, `@loading` and `@error` are optional.

### 9. Type-checking

`@dridha/language-tools` generates a TypeScript file per template that is checked by the consumer's own TypeScript. Every binding gets a type: inputs against the component's input types, events against the DOM event map or the output type, `[(x)]` against `State`/`Model`, and `@if (…; as name)` narrowing. Errors map back to the `.html` line and column.

## Candidate API

Template syntax: everything in sections 1–8.

From `@dridha/ui`:

```ts
function trustHtml(raw: string, policy?: SanitizePolicy): TrustedHtml;
function bypassUrlCheck(url: string): TrustedUrl;
declare const trustedHtml: unique symbol;
declare const trustedUrl: unique symbol;
interface TrustedHtml { readonly [trustedHtml]: true }   // @dridhaImplements (only Dridha can create one)
interface TrustedUrl { readonly [trustedUrl]: true }     // @dridhaImplements
```

`SanitizePolicy` and `renderMarkdown()` are defined by the sanitizer RFC (E0.6).

## Behaviour guarantees

1. T1: `{{ }}` and attribute bindings never create elements from their values.
2. T2: A self-closing native non-void element is a compile error; emitted HTML always has end tags.
3. T3: Assignments, globals and `new` in expressions are compile errors.
4. T4: `[prop]` sets a property on native elements and an input on components.
5. T5: Event handlers run synchronously inside the native event.
6. T6: `[(x)]` on a non-writable target is a compile error.
7. T7: `@for` with a duplicate track key throws `DR0406` in dev mode; reordering preserves item DOM nodes.
8. T8: Only allowed URL schemes reach the DOM, including disguised forms (`java\tscript:`, ` JAVASCRIPT:`, entity-encoded) and every `srcset` candidate.
9. T9: `[html]` with a plain string, or with a forged object, fails to type-check and throws at runtime.
10. T10: The DOM and SSR backends produce the same document for every template feature, after removing Dridha's hydration markers (checked with a golden suite).
11. T11: Whitespace handling is identical on server and client.
12. T12: Self-closing tags inside `<svg>` and `<math>` compile; `<script>`, `<style>` and `{{ }}` in attributes don't.

## Alternatives considered

- **JSX.** A non-goal for v1; also mixes markup into code and hides the HTML being emitted.
- **Directive attributes (`v-if`, `*ngIf`).** Blocks read more clearly and type-check more simply.
- **Allowing globals like `Math`.** Small convenience, but it widens what templates can do on the server and makes the "no globals" rule full of exceptions.
- **Self-closing tags everywhere.** Templates would then mean something different from the HTML they emit.

## Unresolved questions

1. Template error boundaries `@try { } @catch (e) { }` (from RFC 0003). Recommendation: include in v1.
2. Event modifiers (`(keydown.enter)`, `(click.prevent)`). Recommendation: leave out of v1; add later as an additive syntax if demand is clear.
3. `@let name = expr;` local variables. Recommendation: include; it removes repeated calls and is easy to type-check.
4. Should whitespace collapsing be configurable per component? Recommendation: only through `dr-preserve-whitespace`; a different default would be an edition.
