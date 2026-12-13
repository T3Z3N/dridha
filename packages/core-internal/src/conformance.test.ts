// Tests the conformance kit itself with a tiny, untracked toy engine that implements every
// operation just well enough for the smoke checks. It is not a real engine.
import { describeEngine } from './conformance.js';
import { ENGINE_INTERFACE_VERSION, type Cleanup, type Engine, type EngineFactory, type Owner } from './engine.js';

interface ToyOwner extends Owner {
  disposed: boolean;
  cleanups: Cleanup[];
}

const createToyEngine =
  (name: string): EngineFactory =>
  () => {
    let current: ToyOwner | null = null;
    const engine: Engine = {
      name,
      interfaceVersion: ENGINE_INTERFACE_VERSION,
      cell(initial) {
        let v = initial;
        return { read: () => v, write: (next) => void (v = next) };
      },
      computed(fn) {
        let has = false;
        let v: ReturnType<typeof fn>;
        return { read: () => (has ? v : ((has = true), (v = fn()))) };
      },
      effect(spec) {
        if (spec.immediate) spec.handler(spec.trigger(), undefined);
        return () => {};
      },
      batch: (fn) => fn(),
      untracked: (fn) => fn(),
      root(fn) {
        const owner: ToyOwner = { disposed: false, cleanups: [] };
        const dispose = () => {
          owner.disposed = true;
          for (const c of owner.cleanups.reverse()) c();
        };
        return engine.runWithOwner(owner, () => fn(dispose));
      },
      onCleanup(fn) {
        current?.cleanups.push(fn);
      },
      owner: () => current,
      runWithOwner(owner, fn) {
        const prev = current;
        current = owner as ToyOwner | null;
        try {
          return fn();
        } finally {
          current = prev;
        }
      },
      flush() {},
      settled: () => Promise.resolve(),
    };
    return engine;
  };

describeEngine('toy', createToyEngine('toy'));
