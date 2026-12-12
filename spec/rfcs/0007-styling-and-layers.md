---
rfc: 0007
title: Styling and cascade layers
status: draft
created: 2026-12-12
packages: ["@dridha/ui", "@dridha/styles", "@dridha/compiler"]
---

# RFC 0007: Styling and cascade layers

## Summary

Component styles are scoped by default. All framework-managed CSS goes into named cascade layers in a fixed order, so third-party libraries never override component styles by accident and the app's own CSS always wins. Design tokens are CSS custom properties. Third-party CSS libraries plug in through `provideStyles()`.

## Motivation

Style conflicts between a component library, a CSS framework and app styles are usually fought with specificity and `!important`. Cascade layers order whole groups of styles, independent of specificity. Fixing the layer order in the framework gives every Dridha app the same predictable cascade, and lets consumers bring Tailwind, Bootstrap or their own design system without a fight.

## Design

### 1. Scoping

| `encapsulation` | Meaning |
|---|---|
| `'emulated'` (default) | The compiler adds a scope attribute (`data-dr-s="a1b2"`) to every element the component's template creates, and rewrites each selector to require it. Styles don't leak out, and outside styles still reach in through normal inheritance and the tag name. |
| `'shadow'` | The component renders into a shadow root and its styles are attached there. On the server, declarative shadow DOM (`<template shadowrootmode="open">`) is emitted. |
| `'global'` | Styles aren't rewritten. For app-wide stylesheets only. |

- The scope ID is a hash of the component's package name and source path relative to the package, so it's identical on server and client and stable across builds.
- `:host` targets the host element. `:host(.active)` and `:host-context(...)` are not supported in emulated mode in v1 (unresolved question 2).
- `:global(selector)` inside a scoped stylesheet opts one selector out of scoping.
- Slot content is styled by the parent (it carries the parent's scope attribute), consistent with RFC 0003.

### 2. Cascade layers

Dridha declares one layer order for every app:

```css
@layer dr.reset, dr.vendor, dr.tokens, dr.components;
```

| Layer | Contents |
|---|---|
| `dr.reset` | Optional reset or normalize stylesheet. |
| `dr.vendor` | Third-party CSS added with `provideStyles()`. |
| `dr.tokens` | Design-token custom properties and theme values. |
| `dr.components` | Every component's scoped styles. |

**The app's own CSS is not put in a layer.** Under CSS cascade rules, normal declarations outside any layer take precedence over layered ones regardless of specificity ([MDN: Cascade layers](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Styling_basics/Cascade_layers), [MDN: @layer](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@layer)). So app styles always beat components, components beat vendor CSS, and nobody needs `!important`. The plan's `app` layer is therefore the implicit unlayered layer.

- `!important` reverses layer order in CSS (also per MDN), so an `!important` in `dr.vendor` would beat one in `dr.components`. Dridha's own components never use `!important`, and the docs warn about vendor CSS that does.
- The layer declaration is emitted first in the document head (and first in SSR output) so the order is fixed before any stylesheet loads.

### 3. Design tokens

- Tokens are CSS custom properties with the `--dr-` prefix: `--dr-color-primary`, `--dr-space-md`, `--dr-radius-sm`, `--dr-font-body`.
- A typed `tokens.ts` describes them, so `cssVar('color.primary')` type-checks and returns `var(--dr-color-primary)`. (Named `cssVar`, not `token`, because `token()` is the DI function in [RFC 0008](0008-dependency-injection.md).)
- `provideTheme(theme)` writes a theme as custom properties in `dr.tokens`, scoped to the injector's subtree (`:root` at app level, the host element of a component that provides it).
- `theme` may be a plain `Theme` or a `Readable<Theme>`. Passing a `state` makes the theme switchable at runtime: setting it rewrites the custom properties, and components restyle through CSS without re-rendering.
- `Theme` is a partial, nested object of token values (`{ color: { primary: '#0a58ca' }, space: { md: '12px' } }`); unknown keys are a type error. `TokenName` is the union of dotted token paths (`'color.primary' | 'space.md' | …`).
- Dridha's reference components read only tokens for colours, spacing, radius and type, never hard-coded values, so a theme restyles them completely (the plan's level 1 customisation).

### 4. Third-party CSS: `provideStyles()`

```ts
provideStyles(tailwind({ config }), { layer: 'vendor', scope: 'app' });
provideStyles(bootstrap(), { layer: 'vendor', scope: ['dr-legacy-table', 'dr-legacy-form'] });
```

- A style provider is an adapter that returns CSS text or a URL, plus optional setup.
- `layer` is `'reset'` or `'vendor'`. Third-party CSS can't be placed above components.
- `scope: 'app'` applies it to the whole page. A component can opt out of app-scoped vendor CSS with the component option `vendorStyles: false` ([RFC 0003](0003-components-and-lifecycle.md)).
- `scope: [...]` lists **exact host selectors** (tag names or other valid selectors). CSS has no wildcard tag names, so patterns like `dr-legacy-*` are not supported; a typo or pattern fails the build (`DR0701`). Each vendor rule is rewritten so it only matches inside those hosts: `.btn` becomes `:where(dr-legacy-table, dr-legacy-form) .btn`, which adds no specificity.
- **Limits of scoped vendor CSS** (documented): rules on `html`, `body` and `:root` are dropped, because they can't be scoped to a host; and the rules also reach other components nested *inside* a scoped host. Use `encapsulation: 'shadow'` on a component when vendor CSS must not reach it at all.
- Adapters for Tailwind and Bootstrap ship in `@dridha/styles` in Phase 2. They're adapters, not dependencies: the consumer installs the library.

### 5. SSR

- Styles used by the components rendered in a response are collected during SSR.
- The layer declaration, tokens and styles for the first screen are inlined in the head. Styles for components in later streamed chunks are sent with those chunks, before their HTML.
- Inlined `<style>` elements carry the CSP nonce when one is provided ([RFC 0006](0006-islands-and-serialisation.md) section 6). With `inlineStyles: false`, styles are linked as external stylesheets instead.
- Each stylesheet is sent once per page; the client runtime registers what the server already sent so it doesn't add it again.

### 6. Preprocessors

`.scss` files are compiled by the consumer's installed `sass` (through Vite or `dridha build`); `.css` needs nothing. Dridha doesn't bundle a Sass compiler. Scoping runs on the output CSS.

## Candidate API

From `@dridha/ui`:

```ts
function provideTheme(theme: Theme | Readable<Theme>): Provider;
function cssVar(name: TokenName): string;                      // returns 'var(--dr-…)'
type Theme = DeepPartial<TokenValues>;                          // TokenValues: the nested token tree from tokens.ts
type TokenName = DottedPaths<TokenValues>;
// DeepPartial and DottedPaths are internal helper types; only Theme and TokenName are public names.
```

From `@dridha/styles`:

```ts
function provideStyles(adapter: StyleAdapter, options: { layer: 'reset' | 'vendor'; scope: 'app' | readonly string[] }): Provider;
interface StyleAdapter { name: string; css(): string | URL | Promise<string | URL> }   // @consumerImplements
function tailwind(options?: object): StyleAdapter;
function bootstrap(options?: object): StyleAdapter;
```

Component options `encapsulation`, `styles` and `vendorStyles` (RFC 0003). Layer names `dr.reset`, `dr.vendor`, `dr.tokens`, `dr.components`. Token prefix `--dr-`.

## Behaviour guarantees

1. Y1: An emulated component's styles don't apply to elements outside its template.
2. Y2: The scope ID is identical on server and client and across rebuilds of unchanged source.
3. Y3: Unlayered app CSS overrides component styles of higher specificity.
4. Y4: Component styles override `dr.vendor` styles of higher specificity.
5. Y5: A vendor stylesheet with `scope: ['x-legacy']` doesn't affect elements outside `x-legacy` hosts; a wildcard pattern fails the build with `DR0701`.
6. Y6: Setting the `state` passed to `provideTheme` updates the custom properties without re-rendering components.
7. Y7: SSR sends each stylesheet once per page, before the HTML that needs it.

## Alternatives considered

- **CSS Modules or class hashing only.** Works for scoping but doesn't solve ordering against third-party CSS.
- **Shadow DOM by default.** Strong isolation, but blocks global themes and many CSS frameworks; kept as an option.
- **CSS-in-JS at runtime.** Costs runtime work and complicates SSR; tokens as custom properties cover theming without it.
- **An explicit `dr.app` layer for app CSS.** Would make app CSS lose to any unlayered CSS (such as a CDN stylesheet), which is surprising; leaving app CSS unlayered matches how browsers already order things.

## Unresolved questions

1. Native `@scope` instead of attribute rewriting, and for limiting vendor CSS more tightly (`@scope (host) to ([data-dr-s])`). Its browser support isn't verified for this RFC (a reviewer reported it as Baseline; check before deciding). Recommendation: attribute rewriting in v1, revisit `@scope` for vendor CSS in Phase 2.
2. Support `:host(...)` and `:host-context(...)` in emulated mode? Recommendation: `:host(...)` yes, `:host-context` no.
3. Should `dr.reset` ship a default reset? Recommendation: no default; offer one opt-in.
