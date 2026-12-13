/**
 * The engine interface: the low-level operations behind Dridha's reactive API (RFC 0002).
 *
 * Internal and not part of the Dridha Contract. The public functions in `@dridha/ui` are thin
 * wrappers over these operations, and the compiler lowers public calls straight to them
 * (RFC 0005, "API lowering"). Every engine must give the same observable behaviour; the
 * contract suite runs on each registered engine to prove it (RFC 0001, C3).
 *
 * The public layer does the argument handling (default `equal`, tuple triggers, `Subscribable`
 * adapters, `.update()`), so engines receive one normalised form of each call.
 */

/** Bumped whenever the interface changes shape, so a mismatched engine is caught at install time. */
export const ENGINE_INTERFACE_VERSION = 1;

/** Equality used to decide whether a write is a change (RFC 0002, sections 2 and 3). */
export type Equal<T> = (a: T, b: T) => boolean;

/** A function that undoes something: disposes an owner, stops an effect, runs a cleanup. */
export type Cleanup = () => void;

/** Writable reactive value, behind `state()`. Reading tracks; `write` with an equal value does nothing. */
export interface Cell<T> {
  read(): T;
  write(value: T): void;
}

/** Lazy, memoised computed value, behind `derived()`. */
export interface Computed<T> {
  read(): T;
}

/** What an effect runs: the handler and its trigger, behind `on()` (RFC 0002, section 6). */
export interface EffectSpec<T> {
  /** Reads the trigger. Only reads made here are tracked. */
  trigger: () => T;
  /** Runs untracked after the trigger changes; may return a cleanup. */
  handler: (value: T, previous: T | undefined) => void | Cleanup;
  /** Run once on creation too. */
  immediate: boolean;
  /** Where the `on()` call was made, for dev-mode cycle traces (RFC 0002, section 7). */
  label?: string;
}

/** A node that owns effects and cleanups: a component instance, a handler run, or a `root()`. */
export interface Owner {
  readonly disposed: boolean;
}

/** Options every engine factory accepts. */
export interface EngineOptions {
  /** Dev mode: throw on cycles and misuse instead of logging (RFC 0002). */
  dev: boolean;
  /** Receives errors thrown by handlers and cleanups, so the flush can continue (RFC 0002, section 5). */
  onError?: (error: unknown) => void;
}

/** One engine instance. A process uses exactly one at a time (see `installEngine`). */
export interface Engine {
  /** Registered name, for example `reference`. */
  readonly name: string;
  /** The `ENGINE_INTERFACE_VERSION` this engine implements. */
  readonly interfaceVersion: number;

  cell<T>(initial: T, equal: Equal<T>): Cell<T>;
  computed<T>(fn: () => T, equal: Equal<T>): Computed<T>;
  /** Create an effect under the current owner. Returns its disposer. */
  effect<T>(spec: EffectSpec<T>): Cleanup;

  batch<T>(fn: () => T): T;
  untracked<T>(fn: () => T): T;

  /** Run `fn` under a new detached owner; `fn` receives that owner's disposer. */
  root<T>(fn: (dispose: Cleanup) => T): T;
  /** Register a cleanup on the current owner. */
  onCleanup(fn: Cleanup): void;
  /** The current owner, or null outside any. */
  owner(): Owner | null;
  /** Run `fn` with `owner` as the current owner. */
  runWithOwner<T>(owner: Owner | null, fn: () => T): T;

  /** Run any pending flush now, synchronously (tests and SSR). */
  flush(): void;
  /** Resolves once no flush is pending. */
  settled(): Promise<void>;
}

/** Creates an engine instance. */
export type EngineFactory = (options: EngineOptions) => Engine;

/** The methods every engine must have; used to check an engine before it is installed. */
export const ENGINE_METHODS = [
  'cell',
  'computed',
  'effect',
  'batch',
  'untracked',
  'root',
  'onCleanup',
  'owner',
  'runWithOwner',
  'flush',
  'settled',
] as const satisfies readonly (keyof Engine)[];

/** Error raised by the engine layer itself (misuse of the internal API, not app errors). */
export class EngineError extends Error {
  override readonly name = 'EngineError';
}

/** Check that `value` is a usable engine. Throws `EngineError` listing every problem. */
export function assertEngine(value: unknown): asserts value is Engine {
  const problems: string[] = [];
  if (typeof value !== 'object' || value === null) throw new EngineError('engine must be an object');
  const e = value as Partial<Record<string, unknown>>;
  if (typeof e['name'] !== 'string' || e['name'] === '') problems.push('name must be a non-empty string');
  if (e['interfaceVersion'] !== ENGINE_INTERFACE_VERSION) {
    problems.push(`interfaceVersion must be ${ENGINE_INTERFACE_VERSION}, got ${String(e['interfaceVersion'])}`);
  }
  for (const m of ENGINE_METHODS) if (typeof e[m] !== 'function') problems.push(`missing method ${m}()`);
  if (problems.length) throw new EngineError(`invalid engine: ${problems.join('; ')}`);
}
