import { describe, expect, it } from 'vitest';
import { ENGINE_METHODS, assertEngine, type Engine, type EngineFactory } from './engine.js';
import { NotImplementedError } from './reference.js';

export interface DescribeEngineOptions {
  /** Operations the engine doesn't implement yet. They must throw `NotImplementedError`. */
  pending?: readonly string[];
}

type Op = (typeof ENGINE_METHODS)[number];

/** Smoke checks per operation. Full behaviour is checked by the contract suite (`contract/behaviour`). */
const SMOKE: Record<Op, (make: () => Engine) => void | Promise<void>> = {
  cell(make) {
    const c = make().cell<number>(1, Object.is);
    expect(c.read()).toBe(1);
    c.write(2);
    expect(c.read()).toBe(2);
  },
  computed(make) {
    const e = make();
    let runs = 0;
    const d = e.computed(() => ++runs * 10, Object.is);
    expect(runs).toBe(0);
    expect(d.read()).toBe(10);
    expect(d.read()).toBe(10);
    expect(runs).toBe(1);
  },
  effect(make) {
    const e = make();
    const seen: unknown[] = [];
    e.root((dispose) => {
      e.effect({ trigger: () => 'x', handler: (v) => void seen.push(v), immediate: true });
      dispose();
    });
    expect(seen).toEqual(['x']);
  },
  batch(make) {
    expect(make().batch(() => 42)).toBe(42);
  },
  untracked(make) {
    expect(make().untracked(() => 'v')).toBe('v');
  },
  root(make) {
    let disposer: unknown;
    expect(make().root((dispose) => ((disposer = dispose), 7))).toBe(7);
    expect(typeof disposer).toBe('function');
  },
  onCleanup(make) {
    const e = make();
    const order: string[] = [];
    e.root((dispose) => {
      e.onCleanup(() => order.push('a'));
      e.onCleanup(() => order.push('b'));
      dispose();
    });
    expect(order).toEqual(['b', 'a']);
  },
  owner(make) {
    const e = make();
    expect(e.owner()).toBeNull();
    e.root((dispose) => {
      expect(e.owner()).not.toBeNull();
      dispose();
    });
  },
  runWithOwner(make) {
    expect(make().runWithOwner(null, () => 3)).toBe(3);
  },
  flush(make) {
    expect(() => make().flush()).not.toThrow();
  },
  async settled(make) {
    await expect(make().settled()).resolves.toBeUndefined();
  },
};

/**
 * Vitest suite every engine must pass: the shape of the interface, plus a smoke check per
 * operation. Pending operations must fail loudly with `NotImplementedError`, never silently.
 */
export function describeEngine(name: string, factory: EngineFactory, options: DescribeEngineOptions = {}): void {
  const pending = new Set(options.pending ?? []);
  const make = (): Engine => factory({ dev: true });

  describe(`engine conformance: ${name}`, () => {
    it('has the full engine interface and reports its name', () => {
      const engine = make();
      expect(() => assertEngine(engine)).not.toThrow();
      expect(engine.name).toBe(name);
    });

    it('creates independent instances', () => {
      expect(make()).not.toBe(make());
    });

    it('lists only real operations as pending', () => {
      for (const op of pending) expect(ENGINE_METHODS as readonly string[]).toContain(op);
    });

    for (const op of ENGINE_METHODS) {
      if (pending.has(op)) {
        it(`${op}() is pending and throws NotImplementedError`, async () => {
          const engine = make() as unknown as Record<string, (...args: unknown[]) => unknown>;
          const call = async () => engine[op]!();
          await expect(call()).rejects.toBeInstanceOf(NotImplementedError);
        });
      } else {
        it(`${op}() smoke check`, () => SMOKE[op](make));
      }
    }
  });
}
