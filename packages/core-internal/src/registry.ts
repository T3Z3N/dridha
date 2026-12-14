import { assertEngine, EngineError, type Engine, type EngineFactory, type EngineOptions } from './engine.js';
import { createReferenceEngine } from './reference.js';

/**
 * Registered engines. Phase 1 adds `optimised` (E1.5); the contract suite then runs on both
 * without any change to the harness, because it reads this list.
 */
export const ENGINES: Readonly<Record<string, EngineFactory>> = Object.freeze({
  reference: createReferenceEngine,
});

/** Engine used when nothing was installed. Phase 1 switches it to `optimised`. */
export const DEFAULT_ENGINE = 'reference';

/** Names of the registered engines, in registration order. */
export function engineNames(): string[] {
  return Object.keys(ENGINES);
}

/** Create a registered engine by name. Throws `EngineError` for an unknown name. */
export function createEngine(name: string, options: EngineOptions): Engine {
  const factory = Object.hasOwn(ENGINES, name) ? ENGINES[name] : undefined;
  if (!factory) throw new EngineError(`unknown engine "${name}"; registered: ${engineNames().join(', ')}`);
  const engine = factory(options);
  assertEngine(engine);
  if (engine.name !== name) throw new EngineError(`engine registered as "${name}" reports its name as "${engine.name}"`);
  return engine;
}

/** Dev mode unless the environment says production. Build tooling may decide this later. */
function defaultDev(): boolean {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  return env?.['NODE_ENV'] !== 'production';
}

/** Holds the process's engine. Exported as a factory so tests can use a fresh slot. */
export interface EngineSlot {
  /** Install `engine`. Throws once the current engine has been handed out to create nodes. */
  install(engine: Engine): void;
  /** The engine in use. The first call fixes it: installing another engine afterwards throws. */
  current(): Engine;
  /** Whether `current()` has been called. */
  readonly locked: boolean;
}

export function createEngineSlot(fallback: () => Engine = () => createEngine(DEFAULT_ENGINE, { dev: defaultDev() })): EngineSlot {
  let engine: Engine | undefined;
  let locked = false;
  return {
    install(next) {
      assertEngine(next);
      if (locked && next !== engine) {
        throw new EngineError(
          `can't install engine "${next.name}": engine "${engine?.name}" is already in use. Install the engine before creating any reactive value.`,
        );
      }
      engine = next;
    },
    current() {
      engine ??= fallback();
      locked = true;
      return engine;
    },
    get locked() {
      return locked;
    },
  };
}

const slot = createEngineSlot();

/** Install the engine this process uses. Call it before any reactive value is created. */
export function installEngine(engine: Engine): void {
  slot.install(engine);
}

/** The engine this process uses (the default engine if none was installed). */
export function currentEngine(): Engine {
  return slot.current();
}
