import { describe, expect, it } from 'vitest';
import { describeEngine } from './conformance.js';
import { ENGINE_METHODS } from './engine.js';
import { NotImplementedError, REFERENCE_ENGINE_TODO, createReferenceEngine } from './reference.js';

describeEngine('reference', createReferenceEngine, { pending: Object.keys(REFERENCE_ENGINE_TODO) });

describe('reference engine stub', () => {
  it('is frozen', () => {
    expect(Object.isFrozen(createReferenceEngine({ dev: false }))).toBe(true);
  });

  it('lists every operation as pending, with the epic that implements it', () => {
    expect(Object.keys(REFERENCE_ENGINE_TODO).sort()).toEqual([...ENGINE_METHODS].sort());
    for (const epic of Object.values(REFERENCE_ENGINE_TODO)) expect(epic).toMatch(/^E1\.[1-3]$/);
  });

  it('says which operation is missing and when it lands', () => {
    const engine = createReferenceEngine({ dev: true });
    expect(() => engine.cell(0, Object.is)).toThrow('reference engine: cell() is not implemented yet (lands in E1.1)');
    expect(() => engine.effect({ trigger: () => 0, handler: () => {}, immediate: false })).toThrow(/effect\(\).*E1\.2/);
  });

  it('settled() rejects instead of throwing synchronously', async () => {
    const engine = createReferenceEngine({ dev: true });
    let promise: Promise<void> | undefined;
    expect(() => (promise = engine.settled())).not.toThrow();
    await expect(promise).rejects.toBeInstanceOf(NotImplementedError);
  });
});
