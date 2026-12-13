import { describe, expect, it } from 'vitest';
import { EngineError, type Engine } from './engine.js';
import { createReferenceEngine } from './reference.js';
import { DEFAULT_ENGINE, ENGINES, createEngine, createEngineSlot, currentEngine, engineNames } from './registry.js';

const ref = () => createReferenceEngine({ dev: true });

describe('registry', () => {
  it('registers the reference engine and uses it by default', () => {
    expect(engineNames()).toEqual(['reference']);
    expect(DEFAULT_ENGINE).toBe('reference');
    expect(Object.isFrozen(ENGINES)).toBe(true);
  });

  it('creates an engine by name', () => {
    expect(createEngine('reference', { dev: true }).name).toBe('reference');
  });

  it.each(['optimised', 'constructor', 'toString', '__proto__', ''])('rejects unknown engine %j', (name) => {
    expect(() => createEngine(name, { dev: true })).toThrow(/unknown engine/);
  });
});

describe('engine slot', () => {
  it('falls back to the default engine on first use and locks', () => {
    const slot = createEngineSlot();
    expect(slot.locked).toBe(false);
    expect(slot.current().name).toBe('reference');
    expect(slot.locked).toBe(true);
  });

  it('returns the same engine every time', () => {
    const slot = createEngineSlot();
    expect(slot.current()).toBe(slot.current());
  });

  it('uses an engine installed before first use', () => {
    const slot = createEngineSlot();
    const engine = ref();
    slot.install(engine);
    slot.install(engine);
    expect(slot.current()).toBe(engine);
  });

  it('allows replacing the engine before first use', () => {
    const slot = createEngineSlot();
    const second = ref();
    slot.install(ref());
    slot.install(second);
    expect(slot.current()).toBe(second);
  });

  it('refuses a different engine once one is in use, and keeps the old one', () => {
    const slot = createEngineSlot();
    const first = slot.current();
    expect(() => slot.install(ref())).toThrow(/already in use/);
    expect(slot.current()).toBe(first);
  });

  it('re-installing the engine in use is allowed', () => {
    const slot = createEngineSlot();
    const engine = slot.current();
    expect(() => slot.install(engine)).not.toThrow();
  });

  it('rejects an invalid engine without changing anything', () => {
    const slot = createEngineSlot();
    expect(() => slot.install({ name: 'broken' } as unknown as Engine)).toThrow(EngineError);
    expect(slot.locked).toBe(false);
    expect(slot.current().name).toBe('reference');
  });

  it('only calls the fallback once, lazily', () => {
    let calls = 0;
    const slot = createEngineSlot(() => (calls++, ref()));
    expect(calls).toBe(0);
    slot.current();
    slot.current();
    expect(calls).toBe(1);
  });

  it('the process-wide currentEngine() works', () => {
    expect(currentEngine().name).toBe('reference');
  });
});
