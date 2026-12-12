import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import pkg from '../package.json' with { type: 'json' };

const root = fileURLToPath(new URL('..', import.meta.url));

// Run pnpm the same way the test runner was started (corepack locally, pnpm/action-setup in CI).
const execPath = process.env['npm_execpath'] ?? '';
const pnpm = /pnpm/.test(execPath)
  ? /\.c?js$/.test(execPath)
    ? `"${process.execPath}" "${execPath}"`
    : `"${execPath}"`
  : 'pnpm';

interface PackResult {
  files: { path: string }[];
  manifest: Record<string, unknown> & {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
}

describe('package manifest', () => {
  it('is published under the @dridha scope with public access', () => {
    expect(pkg.name).toBe('@dridha/ui');
    expect(pkg.publishConfig.access).toBe('public');
  });

  it('only exposes the root entry and package.json (no deep imports)', () => {
    expect(Object.keys(pkg.exports).sort()).toEqual(['.', './package.json']);
  });

  it('uses a valid semver version', () => {
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+(-[\w.]+)?$/);
  });

  it('is licensed Apache-2.0 (SPDX identifier)', () => {
    expect(pkg.license).toBe('Apache-2.0');
  });

  it('points npm at the GitHub monorepo and this package folder', () => {
    expect(pkg.repository).toEqual({
      type: 'git',
      url: 'git+https://github.com/T3Z3N/dridha.git',
      directory: 'packages/ui',
    });
    expect(pkg.homepage).toBe('https://github.com/T3Z3N/dridha/tree/main/packages/ui#readme');
    expect(pkg.bugs.url).toBe('https://github.com/T3Z3N/dridha/issues');
  });

  it('repository directory exists relative to the repo root', () => {
    expect(existsSync(`${root}../../${pkg.repository.directory}/package.json`)).toBe(true);
  });
});

describe('license files', () => {
  const read = (f: string) => readFileSync(`${root}${f}`, 'utf8');

  it('ships the full Apache License 2.0 text', () => {
    const text = read('LICENSE');
    expect(text).toContain('Apache License');
    expect(text).toContain('Version 2.0, January 2004');
    expect(text).toContain('END OF TERMS AND CONDITIONS');
  });

  it('LICENSE is identical to the repository root LICENSE', () => {
    expect(read('LICENSE')).toBe(read('../../LICENSE'));
  });

  it('NOTICE names the project and copyright holder', () => {
    const notice = read('NOTICE');
    expect(notice).toMatch(/^Dridha\n/);
    expect(notice).toMatch(/Copyright \d{4} /);
    expect(notice).toContain('Apache License, Version 2.0');
  });

  it('NOTICE is identical to the repository root NOTICE', () => {
    expect(read('NOTICE')).toBe(read('../../NOTICE'));
  });
});

describe('packed tarball (as pnpm publishes it)', () => {
  let files: string[] = [];
  let manifest: PackResult['manifest'];

  beforeAll(() => {
    execSync(`${pnpm} run build`, { cwd: root, stdio: 'ignore' });
    const out = execSync(`${pnpm} pack --dry-run --json`, { cwd: root, encoding: 'utf8' });
    // pnpm prints lifecycle output before the JSON result; parse from the first '{' at line start.
    const json = out.slice(out.search(/^\{/m));
    const result = JSON.parse(json) as PackResult;
    files = result.files.map((f) => f.path).sort();
    manifest = result.manifest;
  }, 60_000);

  it('contains the built entry, types, README, LICENSE, NOTICE and package.json', () => {
    expect(files).toEqual(['LICENSE', 'NOTICE', 'README.md', 'dist/index.d.ts', 'dist/index.js', 'package.json']);
  });

  it('published manifest has no workspace or catalog protocols left in it', () => {
    const specs = [
      ...Object.values(manifest.dependencies ?? {}),
      ...Object.values(manifest.devDependencies ?? {}),
    ];
    expect(specs.length).toBeGreaterThan(0);
    for (const spec of specs) {
      expect(spec).not.toMatch(/^(catalog|workspace):/);
    }
  });

  it('does not ship sources or tests', () => {
    expect(files.some((f) => f.startsWith('src/') || f.includes('.test.'))).toBe(false);
  });

  it('built entry is importable and matches the source behaviour', async () => {
    expect(existsSync(`${root}dist/index.js`)).toBe(true);
    const built = await import(`${root}dist/index.js`);
    expect(built.info().name).toBe('@dridha/ui');
    expect(built.VERSION).toBe(pkg.version);
  });
});
