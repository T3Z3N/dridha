import { ENGINE_INTERFACE_VERSION, EngineError, type Engine, type EngineFactory } from './engine.js';

/** Thrown by a stub engine operation that isn't implemented yet. */
export class NotImplementedError extends EngineError {
  constructor(engine: string, operation: string, lands: string) {
    super(`${engine} engine: ${operation}() is not implemented yet (lands in ${lands})`);
  }
}

/** Phase 1 epic that implements each operation in the reference engine. */
const LANDS_IN = {
  cell: 'E1.1',
  computed: 'E1.1',
  batch: 'E1.1',
  untracked: 'E1.1',
  effect: 'E1.2',
  root: 'E1.2',
  onCleanup: 'E1.2',
  owner: 'E1.2',
  runWithOwner: 'E1.2',
  flush: 'E1.2',
  settled: 'E1.2',
} as const satisfies Record<Exclude<keyof Engine, 'name' | 'interfaceVersion'>, string>;

/**
 * The reference engine: the simple, obviously-correct engine that the optimised one is compared
 * with (RFC 0001, C3; plan E1.5).
 *
 * **Stub.** It has the full interface so the engine plumbing and the two-engine contract suite run
 * from Phase 0, but every operation throws `NotImplementedError` until Phase 1 implements it.
 */
export const createReferenceEngine: EngineFactory = () => {
  const stub = (op: keyof typeof LANDS_IN) => (): never => {
    throw new NotImplementedError('reference', op, LANDS_IN[op]);
  };
  const engine: Engine = {
    name: 'reference',
    interfaceVersion: ENGINE_INTERFACE_VERSION,
    cell: stub('cell'),
    computed: stub('computed'),
    effect: stub('effect'),
    batch: stub('batch'),
    untracked: stub('untracked'),
    root: stub('root'),
    onCleanup: stub('onCleanup'),
    owner: stub('owner'),
    runWithOwner: stub('runWithOwner'),
    flush: stub('flush'),
    settled: () => Promise.reject(new NotImplementedError('reference', 'settled', LANDS_IN.settled)),
  };
  return Object.freeze(engine);
};

/** Operations the stub reference engine doesn't implement yet, mapped to the epic that adds each. */
export const REFERENCE_ENGINE_TODO: Readonly<Record<string, string>> = Object.freeze({ ...LANDS_IN });
