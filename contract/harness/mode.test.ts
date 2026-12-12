import { describe, expect, it } from 'vitest';
import { CONTRACT_MODES, MODE_ENV, compiledModules, contractMode, parseMode } from './mode.ts';

describe('contract mode', () => {
  it('each Vitest project sets a valid mode', () => {
    expect(CONTRACT_MODES).toContain(contractMode());
  });

  it('parses both modes', () => {
    expect(parseMode('uncompiled')).toBe('uncompiled');
    expect(parseMode('compiled')).toBe('compiled');
  });

  it.each([undefined, '', 'Compiled', 'aot', ' compiled'])('rejects %j', (value) => {
    expect(() => parseMode(value)).toThrow(MODE_ENV);
  });

  it('harness files are never compiled, in either mode', () => {
    expect(compiledModules().some((m) => m.startsWith('harness/'))).toBe(false);
  });

  it('compiledModules() returns a copy', () => {
    const list = compiledModules() as string[];
    list.push('x');
    expect(compiledModules()).not.toContain('x');
  });
});
