import { fileURLToPath } from 'node:url';
// Imported from source: the config loads before any build, and outside Vite's alias handling.
import { engineNames } from '../packages/core-internal/src/registry.ts';
import { defineConfig } from 'vitest/config';
import { dridhaCompilerStub } from './harness/compiler-stub.ts';
import { MODE_ENV } from './harness/mode.ts';
import { ENGINE_ENV, contractProjects } from './harness/projects.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const source = (path: string) => fileURLToPath(new URL(`../packages/${path}`, import.meta.url));

// The same files run in every project. Only the mode, the compiler plugin and the engine differ.
const include = ['behaviour/**/*.spec.ts', 'apps/*/test/**/*.test.ts', 'harness/**/*.test.ts'];

export default defineConfig({
  // Test against the engine sources, so the suite needs no build step first.
  resolve: {
    alias: [
      { find: /^@dridha\/core-internal$/, replacement: source('core-internal/src/index.ts') },
      { find: /^@dridha\/core-internal\/conformance$/, replacement: source('core-internal/src/conformance.ts') },
    ],
  },
  test: {
    projects: contractProjects(engineNames()).map(({ name, mode, engine }) => ({
      extends: true,
      plugins: mode === 'compiled' ? [dridhaCompilerStub(root)] : [],
      test: {
        name,
        include,
        setupFiles: ['./harness/setup.ts'],
        env: { [MODE_ENV]: mode, [ENGINE_ENV]: engine },
      },
    })),
  },
});
