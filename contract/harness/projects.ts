// No package imports here: vitest.config.ts loads this file before anything is built.
import { CONTRACT_MODES, type ContractMode } from './mode.ts';

/** Environment variable the Vitest projects set to tell a test which engine it runs on. */
export const ENGINE_ENV = 'DRIDHA_CONTRACT_ENGINE';

/** One contract project: a mode and an engine. */
export interface ContractProject {
  name: string;
  mode: ContractMode;
  engine: string;
}

/** Every mode × engine combination, in a fixed order (RFC 0001, "Enforcement"). */
export function contractProjects(engines: readonly string[]): ContractProject[] {
  if (engines.length === 0) throw new Error('no engines registered');
  return CONTRACT_MODES.flatMap((mode) => engines.map((engine) => ({ name: `${mode}-${engine}`, mode, engine })));
}
