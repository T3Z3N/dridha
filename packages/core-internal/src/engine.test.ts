import { describe, expect, it } from 'vitest';
import { ENGINE_INTERFACE_VERSION, ENGINE_METHODS, EngineError, assertEngine } from './engine.js';
import { createReferenceEngine } from './reference.js';

const valid = () => ({ ...createReferenceEngine({ dev: true }) });

describe('assertEngine', () => {
  it('accepts a complete engine', () => {
    expect(() => assertEngine(valid())).not.toThrow();
  });

  it.each([null, undefined, 1, 'engine'])('rejects %j', (value) => {
    expect(() => assertEngine(value)).toThrow(EngineError);
  });

  it('lists every problem at once', () => {
    const { cell: _c, flush: _f, ...rest } = valid();
    const error = (() => {
      try {
        assertEngine({ ...rest, name: '', interfaceVersion: 0 });
      } catch (e) {
        return e as Error;
      }
      return undefined;
    })();
    expect(error).toBeInstanceOf(EngineError);
    expect(error?.name).toBe('EngineError');
    expect(error?.message).toContain('name must be a non-empty string');
    expect(error?.message).toContain(`interfaceVersion must be ${ENGINE_INTERFACE_VERSION}, got 0`);
    expect(error?.message).toContain('missing method cell()');
    expect(error?.message).toContain('missing method flush()');
  });

  it('rejects a method that is not a function', () => {
    expect(() => assertEngine({ ...valid(), effect: 'nope' })).toThrow('missing method effect()');
  });

  it('ENGINE_METHODS has no duplicates', () => {
    expect(new Set(ENGINE_METHODS).size).toBe(ENGINE_METHODS.length);
  });
});
