// Vitest setup file: installs the engine named by the project before any test module runs,
// so every reactive value a contract test creates uses that engine.
import { createEngine, installEngine } from '@dridha/core-internal';
import { contractEngine } from './engine.ts';

installEngine(createEngine(contractEngine(), { dev: true }));
