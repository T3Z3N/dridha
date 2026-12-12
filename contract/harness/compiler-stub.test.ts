import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dridhaCompilerStub } from './compiler-stub.ts';

const root = join('/repo', 'contract');
const transform = (code: string, id: string) => {
  const hook = dridhaCompilerStub(root).transform as (code: string, id: string) => { code: string; map: null } | null;
  return hook(code, id);
};

describe('compiler stub', () => {
  it('records consumer modules and keeps their code unchanged', () => {
    const out = transform('export const a = 1;', join(root, 'apps/x/src/main.ts'));
    expect(out?.code.startsWith('export const a = 1;\n')).toBe(true);
    expect(out?.code).toContain('Symbol.for("dridha.contract.compiled")');
    expect(out?.code).toContain('"apps/x/src/main.ts"');
  });

  it('covers behaviour specs too', () => {
    expect(transform('', join(root, 'behaviour/ui/state.spec.ts'))).not.toBeNull();
  });

  it('strips Vite query strings from the id', () => {
    expect(transform('', `${join(root, 'apps/x/src/main.ts')}?v=123`)?.code).toContain('"apps/x/src/main.ts"');
  });

  it.each([
    ['the harness', join(root, 'harness/mode.ts')],
    ['files outside contract/', join('/repo', 'packages/ui/src/index.ts')],
    ['node_modules', join(root, 'apps/x/node_modules/dep/index.js')],
    ['non-source files', join(root, 'apps/x/src/data.json')],
    ['the config', join(root, 'vitest.config.ts')],
  ])('leaves %s alone', (_label, id) => {
    expect(transform('x', id)).toBeNull();
  });

  it('keeps every original line in place', () => {
    const code = 'a\nb\nc';
    expect(transform(code, join(root, 'apps/x/src/m.ts'))?.code.split('\n').slice(0, 3)).toEqual(['a', 'b', 'c']);
  });
});
