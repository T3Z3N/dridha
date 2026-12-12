import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { dridhaCompilerStub } from './harness/compiler-stub.ts';
import { MODE_ENV } from './harness/mode.ts';

const root = fileURLToPath(new URL('.', import.meta.url));

// The same files run in both projects. Only the mode and the compiler plugin differ.
const include = ['behaviour/**/*.spec.ts', 'apps/*/test/**/*.test.ts', 'harness/**/*.test.ts'];

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'uncompiled', include, env: { [MODE_ENV]: 'uncompiled' } },
      },
      {
        extends: true,
        plugins: [dridhaCompilerStub(root)],
        test: { name: 'compiled', include, env: { [MODE_ENV]: 'compiled' } },
      },
    ],
  },
});
