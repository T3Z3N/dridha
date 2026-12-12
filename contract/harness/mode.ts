/**
 * Contract modes (RFC 0001, "Enforcement"): every behaviour spec and golden app test runs twice.
 *
 * - `uncompiled`: plain TS/JS that uses only the runtime packages (Dridha Contract rule 5).
 * - `compiled`: the same files after the Dridha compiler has transformed them.
 */
export const CONTRACT_MODES = ['uncompiled', 'compiled'] as const;
export type ContractMode = (typeof CONTRACT_MODES)[number];

/** Environment variable the Vitest projects set to tell a test which mode it runs in. */
export const MODE_ENV = 'DRIDHA_CONTRACT_MODE';

/** Global key under which compiled modules record themselves (see `compiler-stub.ts`). */
export const COMPILED_KEY: unique symbol = Symbol.for('dridha.contract.compiled') as never;

/** Parse a mode value. Throws on anything else, so a contract test never runs in an unknown mode. */
export function parseMode(value: string | undefined): ContractMode {
  if (value === 'uncompiled' || value === 'compiled') return value;
  throw new Error(
    `${MODE_ENV} must be "uncompiled" or "compiled", got ${value === undefined ? 'nothing' : JSON.stringify(value)}. ` +
      'Run contract tests through the contract package: pnpm --filter @dridha/contract test',
  );
}

/** The mode the current test process runs in. */
export function contractMode(): ContractMode {
  return parseMode(process.env[MODE_ENV]);
}

/** Repo-relative paths of the modules the compiler transformed in this test file's process. */
export function compiledModules(): readonly string[] {
  const list = (globalThis as Record<symbol, unknown>)[COMPILED_KEY];
  return Array.isArray(list) ? [...(list as string[])] : [];
}
