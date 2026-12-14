import { describe, expect, it } from 'vitest';
import { contractProjects } from './projects.ts';

describe('contractProjects', () => {
  it('crosses every mode with every engine', () => {
    expect(contractProjects(['reference', 'optimised']).map((p) => p.name)).toEqual([
      'uncompiled-reference',
      'uncompiled-optimised',
      'compiled-reference',
      'compiled-optimised',
    ]);
  });

  it('keeps mode and engine on each project', () => {
    expect(contractProjects(['reference'])).toEqual([
      { name: 'uncompiled-reference', mode: 'uncompiled', engine: 'reference' },
      { name: 'compiled-reference', mode: 'compiled', engine: 'reference' },
    ]);
  });

  it('refuses an empty engine list', () => {
    expect(() => contractProjects([])).toThrow('no engines registered');
  });
});
