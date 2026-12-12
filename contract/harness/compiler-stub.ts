import { relative, sep } from 'node:path';
import type { Plugin } from 'vite';
import { COMPILED_KEY } from './mode.ts';

/** Folders (relative to `contract/`) whose files play the role of consumer source code. */
const CONSUMER_DIRS = ['apps', 'behaviour'];
const SOURCE_RE = /\.(?:[cm]?[jt]s|[jt]sx)$/;

/**
 * Stand-in for `@dridha/compiler` until it exists (Phase 2).
 *
 * It leaves the code's behaviour unchanged and only appends one statement that records the
 * module in a global list, so the `compiled` project can prove the transform really ran.
 * When the real compiler lands, the `compiled` project swaps this plugin for it.
 */
export function dridhaCompilerStub(root: string): Plugin {
  return {
    name: 'dridha:compiler-stub',
    enforce: 'pre',
    transform(code, id) {
      const file = id.split('?', 1)[0] ?? id;
      if (!SOURCE_RE.test(file) || file.includes(`${sep}node_modules${sep}`)) return null;
      const rel = relative(root, file);
      const top = rel.split(sep, 1)[0] ?? '';
      if (rel.startsWith('..') || !CONSUMER_DIRS.includes(top)) return null;
      const key = `Symbol.for(${JSON.stringify(COMPILED_KEY.description)})`;
      const record = `\n;(globalThis[${key}] ??= []).push(${JSON.stringify(rel.split(sep).join('/'))});\n`;
      // Appending keeps every original line where it was, so no source map is needed.
      return { code: code + record, map: null };
    },
  };
}
