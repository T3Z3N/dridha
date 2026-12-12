import { describe, expect, it } from 'vitest';
import pkg from '../package.json' with { type: 'json' };
import * as api from './index.js';
import { PLACEHOLDER, VERSION, info } from './index.js';

describe('@dridha/ui placeholder', () => {
  it('reports the same version as package.json', () => {
    expect(VERSION).toBe(pkg.version);
  });

  it('marks itself as a placeholder', () => {
    expect(PLACEHOLDER).toBe(true);
  });

  it('info() describes the release', () => {
    const i = info();
    expect(i.name).toBe('@dridha/ui');
    expect(i.version).toBe(VERSION);
    expect(i.placeholder).toBe(true);
    expect(i.message).toMatch(/not released yet/i);
  });

  it('info() returns a frozen object that cannot be mutated', () => {
    const i = info();
    expect(Object.isFrozen(i)).toBe(true);
    expect(() => {
      (i as { version: string }).version = '9.9.9';
    }).toThrow(TypeError);
  });

  it('info() returns a fresh object each call', () => {
    expect(info()).not.toBe(info());
    expect(info()).toEqual(info());
  });

  it('exports nothing beyond the placeholder surface (no framework API is frozen early)', () => {
    expect(Object.keys(api).sort()).toEqual(['PLACEHOLDER', 'VERSION', 'info']);
  });
});
