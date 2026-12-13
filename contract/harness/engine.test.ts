import { ENGINES, currentEngine, engineNames } from '@dridha/core-internal';
import { describe, expect, it } from 'vitest';
import { ENGINE_ENV, contractEngine, parseEngineName } from './engine.ts';

describe('contract engine', () => {
  it('each Vitest project names a registered engine', () => {
    expect(engineNames()).toContain(contractEngine());
  });

  it('the setup file installed that engine before the tests ran', () => {
    expect(currentEngine().name).toBe(contractEngine());
  });

  it('every registered engine gets its own projects', () => {
    expect(Object.keys(ENGINES)).toEqual(engineNames());
  });

  it('accepts registered names', () => {
    for (const name of engineNames()) expect(parseEngineName(name)).toBe(name);
  });

  it.each([undefined, '', 'Reference', 'optimised', 'toString'])('rejects %j', (value) => {
    expect(() => parseEngineName(value)).toThrow(ENGINE_ENV);
  });
});
