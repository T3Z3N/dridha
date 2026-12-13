import { engineNames } from '@dridha/core-internal';
import { ENGINE_ENV } from './projects.ts';

export { ENGINE_ENV };

/** Parse an engine name. Throws unless it names a registered engine. */
export function parseEngineName(value: string | undefined): string {
  const names = engineNames();
  if (value !== undefined && names.includes(value)) return value;
  throw new Error(
    `${ENGINE_ENV} must name a registered engine (${names.join(', ')}), got ${value === undefined ? 'nothing' : JSON.stringify(value)}. ` +
      'Run contract tests through the contract package: pnpm --filter @dridha/contract test',
  );
}

/** The engine the current test process runs on (RFC 0001, C3). */
export function contractEngine(): string {
  return parseEngineName(process.env[ENGINE_ENV]);
}
