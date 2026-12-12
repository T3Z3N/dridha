---
rfc: 0005
title: Compiler IR with DOM, SSR and interpreter backends
status: draft
created: 2026-12-12
packages: ["@dridha/compiler", "@dridha/ui", "@dridha/core-internal"]
---

# RFC 0005: Compiler IR with DOM, SSR and interpreter backends

## Summary

Templates compile to one intermediate representation (IR). Three backends consume it: DOM code generation for the client, HTML stream generation for SSR, and a small interpreter shipped in the runtime for templates that never pass through the compiler. A separate pass lowers public API calls to the current engine. The compiler doesn't depend on TypeScript.

## Motivation

- SSR is in v1, so server output can't be a later add-on that drifts from client output. One IR with two code generators keeps them in step by construction.
- The Dridha Contract requires that code works without the compiler (RFC 0001 section 3). Inline templates therefore need a runtime path, and an interpreter over the same IR gives one, and doubles as a reference to test compiled output against.
- TypeScript 7.0 ships without a programmatic API, so a compiler built on that API would break. Dridha's compiler uses its own template parser and Oxc for TS/JS, and needs no type information.

## Design

### 1. Pipeline

```
.html ──parse──▶ template AST ──analyse──▶ IR ──┬─▶ DOM backend      (client JS)
                                                ├─▶ SSR backend      (server JS, streams HTML)
                                                └─▶ serialised IR    (for the interpreter, dev/test only)
.ts ──Oxc parse──▶ JS AST ──find @dridha/* calls──▶ lowering + template/style inlining ──▶ JS
```

1. **Parse** the template ([RFC 0004](0004-template-syntax.md)) into an AST with source positions.
2. **Analyse:** resolve names against the template context. The context is read from `setup()`'s returned object literal, found syntactically with Oxc. When it isn't a literal, names are checked at runtime instead (dev mode throws `DR0501` on an unknown name). Apply the security rules for bindings, check `track` presence, self-closing rules and expression restrictions.
3. **Lower to IR.**
4. **Generate** with each backend.

### 2. The IR

The IR is a tree of **blocks**. A block is a static HTML skeleton plus a list of **dynamic slots** that refer to positions in the skeleton.

```ts
interface Block {
  id: number;
  html: string;                 // static skeleton, with no dynamic content
  nodes: NodePath[];            // paths to the nodes that dynamic slots touch
  slots: Dynamic[];
}

type Dynamic =
  | { kind: 'text'; node: number; expr: Expr }
  | { kind: 'prop' | 'attr' | 'class' | 'style'; node: number; name: string; expr: Expr; url?: true }
  | { kind: 'event'; node: number; name: string; handler: Expr }
  | { kind: 'model'; node: number; name: string; target: Expr; element: FormElementKind | 'component' }
  | { kind: 'ref'; node: number; name: string }
  | { kind: 'html'; node: number; expr: Expr }
  | { kind: 'component'; node: number; component: ComponentRef; inputs: Binding[]; outputs: Binding[]; slots: Record<string, Block> }
  | { kind: 'if'; anchor: number; branches: { test: Expr | null; alias?: string; block: Block }[] }
  | { kind: 'for'; anchor: number; item: string; list: Expr; track: Expr; block: Block; empty?: Block }
  | { kind: 'switch'; anchor: number; value: Expr; cases: { test: Expr | null; block: Block }[] }
  | { kind: 'slot'; anchor: number; name: string; fallback?: Block }
  | { kind: 'defer'; anchor: number; triggers: Trigger[]; hydrate?: Trigger[]; main: Block; placeholder?: Block; loading?: Block; error?: Block };
```

`Expr` is a restricted expression tree (no assignment, no globals), so backends can print it as JavaScript or evaluate it directly.

The IR is internal (`@dridha/core-internal`) and not part of the contract. It may change in any release.

### 3. DOM backend

- Each block's skeleton becomes one `<template>` element, parsed once and cloned per instance (`cloneNode(true)`). Cloning a parsed template is a common technique for creating static DOM quickly; Phase 2 benchmarks confirm it for Dridha.
- Dynamic slots become small functions bound to the reactive graph: one subscription per binding, updating exactly one node.
- Control-flow blocks become anchors (empty text or comment nodes) with block managers: `@if` swaps blocks, `@for` reconciles keyed lists by `track`, `@defer` loads code on its trigger.
- **Hydration mode:** the same generated code can *adopt* existing server-rendered DOM instead of cloning, walking the skeleton with the node paths and attaching bindings ([RFC 0006](0006-islands-and-serialisation.md)).

### 4. SSR backend

- Each block becomes a function that writes string chunks to a `WritableStream`-compatible writer.
- Static skeletons are written as-is (they're escaped at compile time). Dynamic text and attribute values go through one escaping function. `[html]` writes the sanitized, serialised trusted value.
- Island boundaries, hydration markers and the state payload are written as defined in RFC 0006. Inside RCDATA and RAWTEXT elements (`<textarea>`, `<title>`), where comments would show as text, no markers are written: the element's whole content is one binding, set as `value` or `textContent` on hydration.
- `onServer` hooks and `resource` loads are awaited at component and `@defer` boundaries; everything before a pending boundary is flushed first.
- The SSR backend uses only Web Streams, so it runs on Node and Web-standard edge runtimes.

### 5. Interpreter backend

- `@dridha/ui` contains a small interpreter that renders an IR tree directly, with the same DOM operations the DOM backend generates. The runtime template parser that produces the IR is part of it.
- It's used for inline `` html`…` `` templates in uncompiled code and in tests without the Vite plugin.
- It's tree-shaken out of compiled apps: compiled code never imports it.
- **Differential testing:** the contract suite renders every template fixture through the compiled DOM backend, the interpreter, and the SSR backend, and requires identical DOM. The interpreter is the simpler implementation, so it acts as the reference.

### 6. API lowering

- Dridha calls are found by their import: `import { state } from '@dridha/ui'`, including renamed imports and re-exports the compiler can follow statically.
- Each public function has a lowering rule that may replace the call with a direct call into the current engine (for example `state(0)` → `__dr_engine.cell(0)`). The rule must produce exactly the behaviour of the runtime export; the two-mode contract suite checks this.
- Calls the compiler can't resolve statically (dynamic access, `import * as` used dynamically, values passed through other functions) are left alone and run through the runtime export.
- Deprecated APIs lower to their replacement where possible, so their cost disappears from compiled apps.

### 7. File resolution and loaders

- `template` and `styles` paths are resolved relative to the component's `.ts` file and inlined at build time by the Vite plugin, `dridha build` and the Node API.
- For Node SSR and tests outside Vite, the `@dridha/compiler/register` loader hook compiles `.ts` component files on import.
- A missing template file is build error `DR0502`, with the component and path.

### 8. Determinism and source maps

- Same input and same compiler version give byte-identical output, so builds are reproducible and cacheable.
- Every backend emits source maps that point generated code back to the `.html` and `.ts` source.

### 9. Parser interface

Oxc is used behind an internal `JsParser` interface (parse, walk, transform, print with source maps). Replacing Oxc (for example with SWC) is an internal change with no public effect. The E0.5 spike checks Oxc's Node bindings, which are still marked experimental.

## Candidate API

From `@dridha/compiler`:

```ts
function dridha(options?: DridhaVitePluginOptions): VitePlugin;          // Vite plugin
function compile(source: string, options: { filename: string; target: 'dom' | 'ssr'; dev?: boolean; edition?: number }): { code: string; map: SourceMap; diagnostics: Diagnostic[] };
```

`@dridha/compiler/register`: a Node module loader hook, enabled with `node --import @dridha/compiler/register`.

The IR, the backends' generated code and the interpreter's internals are not public.

## Behaviour guarantees

1. X1: For every template fixture, the DOM backend, the interpreter and the SSR backend (after parsing its HTML and removing Dridha's hydration markers) produce the same DOM.
2. X2: Compiling the same input twice gives byte-identical output.
3. X3: Lowered calls behave exactly like the runtime exports (the two-mode contract suite).
4. X4: An unresolvable Dridha call is left unchanged and still works.
5. X5: The compiler has no dependency on the `typescript` package.
6. X6: Compiled apps don't include the interpreter.

## Alternatives considered

- **Virtual DOM.** Simpler code generation, but per-update diffing; fine-grained bindings make it unnecessary.
- **Separate SSR renderer (string templates written by hand).** Two implementations of every template feature, guaranteed to drift.
- **No interpreter; templates always need the compiler.** Breaks the runtime-completeness rule for inline templates and leaves no simple reference implementation to test against.
- **Building on the TypeScript compiler API.** Not available in TS 7.0 and changes between versions; the compiler doesn't need types.

## Unresolved questions

1. Should the template parser itself be shared with `@dridha/sanitize`'s server HTML parser? Recommendation: decide in the sanitizer RFC (E0.6); they have different goals (templates vs untrusted input).
2. Comment or text-node anchors for control-flow blocks? Recommendation: empty text nodes on the client, comments in SSR output (text nodes don't survive HTML parsing), and no anchors inside RCDATA/RAWTEXT elements (section 4). Confirm in Phase 2.
3. Interpreter size budget. Recommendation: under 6 kB min+gzip, checked by the bundle budget.
