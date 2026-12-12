// Golden app "empty". Frozen: never edit this file. Add a new golden app instead.
import { describe, expect, it } from 'vitest';
import { compiledModules, contractMode } from '../../../harness/index.ts';
import { app, describeApp } from '../src/main.ts';

describe('golden app: empty', () => {
  it('loads and runs', () => {
    expect(app.name).toBe('empty');
    expect(describeApp()).toBe('golden app empty');
  });

  it('its source goes through the compiler only in compiled mode', () => {
    const compiled = compiledModules().includes('apps/empty/src/main.ts');
    expect(compiled).toBe(contractMode() === 'compiled');
  });
});
