---
rfc: 0009
title: Server-driven UI on A2UI v1.0
status: draft
created: 2026-12-12
packages: ["@dridha/schema", "@dridha/a2ui", "@dridha/registry"]
---

# RFC 0009: Server-driven UI on A2UI v1.0

## Summary

Dridha has no wire format of its own. Server-driven UI is **A2UI v1.0**, rendered by `@dridha/a2ui` (an adapter over the A2UI Core SDK, `@a2ui/web_core`). `@dridha/schema` generates A2UI catalogs from Dridha component manifests and provides typed builders. Dridha-only features (conditional visibility and comparisons, SSR hints) are expressed with standard A2UI mechanisms: catalog properties, catalog functions and `dridha_*` extension keys. Every Dridha payload is valid A2UI for any other renderer.

## Motivation

A separate "Dridha Schema" would mean a second expression language, a second validator and a permanent translation layer, and A2UI conformance tests would only test the translation. A2UI v1.0 already specifies a flat component list, data binding, actions, functions, validation and catalogs, and its spec says it is stable. Using it directly makes Dridha a renderer for an open standard rather than a competing format.

## Design

All facts about A2UI in this RFC were checked against the local checkout of the A2UI repository (commit `fa2714706`, 2026-12-12): `specification/v1_0/docs/a2ui_protocol.md`, `specification/v1_0/json/common_types.json` and `catalogs/basic/v1/catalog.json`.

### 1. Protocol baseline

- **A2UI v1.0** payloads are the contract. v0.9 and v0.9.1 payloads are accepted for as long as `@a2ui/web_core` accepts them (0.18.0 lists `v0.8`, `v0.9`, `v0.9.1` and `1.0` in `src/spec_versions.ts`). v0.8 is outside the contract even though `@a2ui/web_core` still parses it, because A2UI marks it deprecated.
- A future A2UI major version is added alongside v1.0, never in place of it (RFC 0001).
- `@dridha/ui` (the core) has no dependency on A2UI. Only `@dridha/schema` and `@dridha/a2ui` do.

### 2. Catalog generation from manifests

Each Dridha component that should be available to servers and agents has a manifest (`*.manifest.ts`, the registry format, Phase 4). `dridha registry build` turns the app's manifests into one A2UI v1.0 catalog.

- **Catalog file:** uses only the root keys A2UI v1.0 allows: `$schema`, `$id`, `protocolVersion` (`"1.0"`), `title`, `description`, `catalogId`, `instructions`, `metadata`, `components`, `functions`, `$defs`. Any other root key is invalid per the spec.
- **`catalogId`** is an identifier string, not a URL that must resolve (the spec says so explicitly). Dridha requires it to be set in `dridha.config.ts`; there is no default, so two apps never collide by accident.
- **Component schemas** come from the manifest's inputs (types, defaults, required), models (two-way properties), outputs (actions) and slots (children).
- **`instructions`** come from the manifest's description and usage notes, for LLM prompts.
- **One catalog per app, including the basics.** A2UI resolves each component and function against one catalog (the surface's `catalogId`, or a per-component `@catalogId`), with no automatic fallback between catalogs (`a2ui_protocol.md`, "Mixable catalogs and component resolution logic"). A2UI also requires catalogs to be freestanding apart from `common_types` (`tools/build_catalog/README.md`). So the generated app catalog **includes** the Basic Catalog's component and function definitions it uses, copied unchanged under their own names, next to the app's components and Dridha's functions. This is the same approach as A2UI's own `tools/build_catalog/assemble_catalog.py`, which inlines Basic Catalog components into a merged catalog. A surface built for the app then needs only the app's `catalogId`. Payloads that use the Basic Catalog's own `catalogId` still render, because `@dridha/a2ui` registers the Basic Catalog too.

### 3. `catalogName` rules

A2UI requires component names, function names and property names to be Unicode identifiers (UAX #31; the schema pattern is `^[\p{XID_Start}_][\p{XID_Continue}]*$`). Template selectors like `dr-user-card` are therefore invalid as catalog names.

- Every manifest declares a permanent `catalogName`, in PascalCase (`UserCard`), separate from its selector.
- `catalogName` must match the UAX #31 pattern and must be unique in the catalog. Both are checked at build time (`DR0901`, `DR0902`).
- `Surface` is reserved by A2UI for the surface container (`a2ui_protocol.md` section "Reserved Component Names"), so it can't be a `catalogName` (`DR0903`).
- Property names are the input names, checked against the same pattern. Most JavaScript identifiers pass, but `$` isn't allowed by UAX #31, so an input named like `$value` can't be in a catalog (`DR0901`).
- A `catalogName` is part of the contract for that catalog: it can't be renamed or removed, only deprecated (section 7).

### 4. Conditional visibility and comparison functions

A2UI v1.0 has no conditional visibility and its Basic Catalog has no comparison functions. The Basic Catalog's 14 functions are `required`, `regex`, `length`, `numeric`, `email`, `formatString`, `formatNumber`, `formatCurrency`, `formatDate`, `pluralize`, `openUrl`, `and`, `or` and `not`.

Dridha adds, as standard catalog features:

- **Properties:** every Dridha catalog component gets optional `visible` and `disabled` properties of type `DynamicBoolean`. `visible: false` renders nothing and takes no layout space.
- **Functions:** `eq`, `ne`, `lt`, `lte`, `gt`, `gte` (arguments `a` and `b`) and `exists` (argument `value`), all `returnType: "boolean"` and `allowedCallers: "rendererOnly"`. They combine with the Basic Catalog's `and`, `or` and `not`.
- Comparison semantics: `eq`/`ne` use JSON value equality (deep for arrays and objects); `lt`…`gte` compare numbers numerically and strings by code point, and return `false` for mixed or other types; `exists` is `false` for `null` and missing values.

Everything is an A2UI `FunctionCall` object. There is no expression string parser and no `eval`.

### 5. Extensions: `dridha_*`

A2UI v1.0 has an `extensions` map for non-visual metadata in five places: surface metadata (`createSurface.metadata.extensions`), component instances (`@metadata.extensions`), the catalog (`metadata.extensions`), component definitions inside the catalog, and actions sent from the renderer. Keys must be UAX #31 identifiers, keys starting with `a2ui_` are reserved, and conformant renderers must ignore extension keys they don't recognise.

Dridha uses keys prefixed `dridha_`:

| Key | Level | Meaning |
|---|---|---|
| `dridha_hydrate` | component | `"immediate"`, `"visible"`, `"idle"` or `"interaction"`: when this node's island hydrates after SSR, using the same names as `@defer (hydrate on …)` ([RFC 0006](0006-islands-and-serialisation.md)). Default `"immediate"`. |
| `dridha_static` | component | `true`: render on the server only, even if the component is interactive. For previews and screenshots of server-driven UI; there's deliberately no equivalent component option, because a hand-written interactive component that never hydrates would be a bug. |

Extension keys are additive like the rest of the contract. Other renderers ignore them, so payloads stay portable.

### 6. Typed builders

`@dridha/schema/server` lets authors write nested trees; the builders flatten them to A2UI's flat component list.

```ts
import { surface, path, call } from '@dridha/schema/server';
import { Column, UserCard, Button, Text } from './generated/catalog';

return surface('home', appCatalog)
  .root(Column({}, [
    // UserCard is a Dridha catalog component, so it has `visible`.
    UserCard({ user: path('/session/user'), visible: call('gt', { a: path('/item/stock'), b: 0 }) }),
    // Button and Text are Basic Catalog components; Button takes a single `child`.
    Button({ child: Text({ text: 'Add' }), action: { functionCall: call('cart_add', { itemId: path('/item/id'), qty: 1 }) } }),
  ]))
  .withData({ session: { user: { name: 'Ada' } }, item: { id: 'sku_1', stock: 3 } })
  .build();          // → the createSurface message as a plain JSON object
```

- Output is a single `createSurface` message carrying `components` and `dataModel` (A2UI v1.0 allows both in one message).
- IDs: the root gets `"root"`; other nodes get deterministic IDs from their tree position, or an explicit `id`. `flatten({ prefix })` namespaces a fragment's IDs so fragments can be combined.
- A2UI requires component IDs to be UAX #31 identifiers too (`user_card` is valid, `user-card` and `1st_item` aren't). Generated IDs use the form `n_0_2` (tree path), and explicit IDs and `prefix` values are checked against the pattern (`DR0904`).
- Builders validate props against the catalog types at compile time (TypeScript) and at runtime (dev mode).
- `call(name, args, { catalogId })` sets a function call's own `catalogId` when it must resolve against a different catalog than the surface's.
- Validation uses `@a2ui/web_core`; Dridha doesn't fork it. Errors use A2UI's standard codes so LLM generate-validate-retry loops work unchanged.

### 7. Catalog contract

- Dridha catalogs are additive-only: components, functions and properties may be added, never removed or renamed.
- Retired items use A2UI's own annotations: `deprecated: true` with an optional `x-deprecated-reason`. Deprecated items keep rendering.
- **Known upstream gap:** the A2UI v1.0 spec text allows these annotations on components, functions and properties, but `catalog_definition.json` doesn't: its `FunctionDefinition` sets `unevaluatedProperties: false` and declares neither key, so a deprecated *function* fails schema validation. Until A2UI fixes the schema, Dridha deprecates components and properties only, and reports the gap upstream.
- Golden payloads for each published catalog version are kept in `contract/` and must render identically in every later release.

### 8. Text areas

The Basic Catalog's `TextField` has a `variant` property with values `shortText` (default), `longText`, `number` and `obscured`. A multi-line text area is `TextField` with `variant: "longText"`. Dridha therefore adds no separate `TextArea` catalog component; consumer design-system mappings can map `longText` to their own text-area component. This answers plan question 8 (second part).

### 9. Rendering

`<dr-surface>` renders A2UI surfaces using `@a2ui/web_core` for message processing, data model, functions and validation, and Dridha components for the 18 Basic Catalog components and the app's catalog. The adapter design (signal bridge, user activation, accessibility, SSR, design-system mapping) is specified in the Phase 4 RFC for `@dridha/a2ui`; this RFC fixes only the wire format and catalog rules.

## Candidate API

From `@dridha/schema` and `@dridha/schema/server`:

```ts
function surface(surfaceId: string, catalog: Catalog): SurfaceBuilder;
function path(pointer: string): DynamicPath;
function call(name: string, args?: Record<string, unknown>, options?: { catalogId?: string }): FunctionCallValue;
function flatten(node: NodeBuilder, options?: { prefix?: string }): A2uiComponent[];
function validate(message: unknown, catalogs: readonly Catalog[]): SchemaValidationResult;

interface SurfaceBuilder {                                       // @dridhaImplements
  root(node: NodeBuilder): SurfaceBuilder;
  withData(data: unknown): SurfaceBuilder;
  build(): A2uiMessage;
}
interface Catalog { readonly catalogId: string }                 // @dridhaImplements (opaque)
interface SchemaValidationResult {                               // @dridhaImplements
  readonly valid: boolean;
  readonly errors: readonly { code: string; surfaceId?: string; path?: string; message: string }[];
}
```

`SchemaValidationResult` is named so it doesn't clash with A2UI's own `ValidationResult` (the result of `@checks`).

Registry and config:

- manifest field `catalogName` (required for catalog components);
- `dridha.config.ts` key `schema.catalogId`;
- CLI `dridha registry build`.

Catalog additions: properties `visible`, `disabled`; functions `eq`, `ne`, `lt`, `lte`, `gt`, `gte`, `exists`; extension keys `dridha_hydrate`, `dridha_static`.

## Behaviour guarantees

1. S1: A generated catalog validates against A2UI v1.0's `catalog_definition.json` and uses only allowed root keys.
2. S2: A `catalogName` that isn't a UAX #31 identifier fails the build with `DR0901`; `Surface` fails with `DR0903`.
3. S3: `visible: false` renders nothing and takes no layout space.
4. S4: Comparison functions follow section 4 exactly, including `false` for mixed types.
5. S5: A payload with unknown extension keys renders without error.
6. S6: Builder output for the same input is byte-identical across runs, and every generated component ID matches the UAX #31 pattern.
7. S7: Golden payloads for a published catalog keep rendering identically in later releases.
8. S8: A deprecated catalog item keeps rendering.
9. S9: A surface built for the app catalog renders Basic Catalog components without a separate `@catalogId`.

## Alternatives considered

- **A Dridha-specific schema with a translation layer to A2UI.** Two formats, two expression semantics, and conformance only for the translation. Rejected.
- **String expressions for conditions (`"visibleIf": "stock > 0"`).** Needs a parser and an evaluator, which is exactly what A2UI's function calls avoid.
- **Using `@accessibility.hidden` for visibility.** It hides from assistive technology only; it isn't conditional rendering.

## Unresolved questions

1. Confirm A2UI v1.0 as the wire format (plan question 4). Recommendation: confirm.
2. Extension prefix: keep `dridha_`, or reserve a domain and use reverse-domain names (plan question 6)? Recommendation: keep `dridha_` (valid, short) and reserve a domain for real `catalogId` values before 1.0.
3. Should `visible`/`disabled` be added to Basic Catalog components rendered by Dridha too? That would make those payloads Dridha-specific. Recommendation: no; they're only on Dridha catalog components.
4. Deterministic ID scheme for builders (tree position vs content hash). Recommendation: tree position, so a changed prop doesn't change IDs.
