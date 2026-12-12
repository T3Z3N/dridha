import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkCoverage, compareLock, findReferences, hashApp, parseLock, parseSpec, run } from './check-contract.mjs';

const spec = (fm, guarantees = '- **B1**: A write is visible to the next read.\n') =>
  `---\n${fm}\n---\n\n# Behaviour: state\n\nIntro.\n\n## Guarantees\n\n${guarantees}\n## Notes\n\nFree text.\n`;
const STABLE = 'id: ui.state\napi: state\npackage: "@dridha/ui"\nrfc: "0002"\nstatus: stable\nsince: 1.0';
const DRAFT = STABLE.replace('status: stable', 'status: draft').replace('since: 1.0', 'since: unreleased');

const temps = [];
function repo(files) {
  const root = mkdtempSync(join(tmpdir(), 'dridha-contract-'));
  temps.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}
after(() => temps.forEach((t) => rmSync(t, { recursive: true, force: true })));

describe('parseSpec', () => {
  it('accepts a valid spec and reads its guarantees', () => {
    const { spec: s, problems } = parseSpec('ui/state.md', spec(STABLE, '- **B1**: one\n- **B2**: two\n'));
    assert.deepEqual(problems, []);
    assert.equal(s.id, 'ui.state');
    assert.deepEqual([...s.guarantees], [['B1', 'one'], ['B2', 'two']]);
  });

  it('handles CRLF line endings', () => {
    assert.deepEqual(parseSpec('ui/state.md', spec(STABLE).replace(/\n/g, '\r\n')).problems, []);
  });

  it('reports missing front matter', () => {
    assert.match(parseSpec('ui/state.md', '# Behaviour: state\n').problems[0], /front matter/);
  });

  it('reports each missing key', () => {
    const { problems } = parseSpec('ui/state.md', spec('id: ui.state'));
    for (const key of ['api', 'package', 'rfc', 'status', 'since']) assert.ok(problems.some((p) => p.includes(`"${key}"`)), key);
  });

  it('requires the id to match the path', () => {
    assert.ok(parseSpec('ui/derived.md', spec(STABLE)).problems.some((p) => /expected "ui.derived"/.test(p)));
    assert.ok(parseSpec('Ui/state.md', spec(STABLE.replace('ui.state', 'Ui.state'))).problems.some((p) => /lower-case/.test(p)));
  });

  it('checks status, rfc, package and since', () => {
    const bad = parseSpec('ui/state.md', spec(STABLE.replace('stable', 'final').replace('"0002"', '2').replace('@dridha/ui', 'react'))).problems;
    assert.ok(bad.some((p) => /unknown status "final"/.test(p)));
    assert.ok(bad.some((p) => /rfc must be 4 digits/.test(p)));
    assert.ok(bad.some((p) => /@dridha/.test(p)));
    assert.ok(parseSpec('ui/state.md', spec(STABLE.replace('since: 1.0', 'since: unreleased'))).problems.some((p) => /MAJOR.MINOR/.test(p)));
    assert.ok(parseSpec('ui/state.md', spec(DRAFT.replace('unreleased', '1.0'))).problems.some((p) => /"unreleased"/.test(p)));
  });

  it('requires a heading that matches the api', () => {
    assert.ok(parseSpec('ui/state.md', spec(STABLE).replace('# Behaviour: state', '# State')).problems.some((p) => /heading/.test(p)));
    assert.ok(parseSpec('ui/state.md', spec(STABLE).replace('# Behaviour: state', '# Behaviour: derived')).problems.some((p) => /names "derived"/.test(p)));
  });

  it('requires a Guarantees section with at least one guarantee', () => {
    assert.ok(parseSpec('ui/state.md', spec(STABLE).replace('## Guarantees', '## Rules')).problems.some((p) => /missing section/.test(p)));
    assert.ok(parseSpec('ui/state.md', spec(STABLE, 'None yet.\n')).problems.some((p) => /lists no guarantees/.test(p)));
  });

  it('requires B1..Bn with no gaps and the exact line format', () => {
    assert.ok(parseSpec('ui/state.md', spec(STABLE, '- **B1**: a\n- **B3**: c\n')).problems.some((p) => /B3 is out of sequence/.test(p)));
    assert.ok(parseSpec('ui/state.md', spec(STABLE, '- **B1** a\n')).problems.some((p) => /must look like/.test(p)));
  });

  it('only reads bullets inside the Guarantees section', () => {
    const text = spec(STABLE).replace('Free text.', '- **B9**: not a guarantee');
    assert.deepEqual(parseSpec('ui/state.md', text).problems, []);
  });
});

describe('references and coverage', () => {
  const specs = [
    { path: 'ui/state.md', id: 'ui.state', status: 'stable', guarantees: new Map([['B1', 'a'], ['B2', 'b']]) },
    { path: 'ui/derived.md', id: 'ui.derived', status: 'draft', guarantees: new Map([['B1', 'a']]) },
  ];

  it('finds references with their line numbers', () => {
    const refs = findReferences(new Map([['t.spec.ts', "x\nguarantee('ui.state#B1', 't', f);\nguarantee(\n  \"ui.state#B2\", 't', f);"]]));
    assert.deepEqual(refs.map((r) => [r.id, r.where]), [['ui.state#B1', 't.spec.ts:2'], ['ui.state#B2', 't.spec.ts:3']]);
  });

  it('passes when every stable guarantee is tested', () => {
    assert.deepEqual(checkCoverage(specs, [{ id: 'ui.state#B1', where: 'a', literal: true }, { id: 'ui.state#B2', where: 'b', literal: true }]), []);
  });

  it('reports an untested stable guarantee but not an untested draft one', () => {
    const problems = checkCoverage(specs, [{ id: 'ui.state#B1', where: 'a', literal: true }]);
    assert.deepEqual(problems, ['ui/state.md: stable guarantee ui.state#B2 has no contract test']);
  });

  it('reports dangling references', () => {
    const problems = checkCoverage(specs, [
      { id: 'ui.state#B1', where: 'a', literal: true },
      { id: 'ui.state#B2', where: 'b', literal: true },
      { id: 'ui.state#B7', where: 'c:1', literal: true },
    ]);
    assert.deepEqual(problems, ['c:1: guarantee "ui.state#B7" doesn\'t exist in spec/behaviour']);
  });

  it('rejects ids that are not plain literals', () => {
    const refs = findReferences(new Map([['t.ts', 'guarantee(`ui.state#B${n}`, "t", f);\nguarantee(id, "t", f);']]));
    const problems = checkCoverage(specs, refs);
    assert.equal(problems.filter((p) => /plain string literal/.test(p)).length, 2);
  });
});

describe('lock', () => {
  const lock = { version: 1, apps: { empty: 'sha256:1' }, guarantees: { 'ui.state#B1': 'sha256:a' } };

  it('passes when nothing changed', () => {
    const r = compareLock(lock, { apps: { empty: 'sha256:1' }, guarantees: { 'ui.state#B1': 'sha256:a' } });
    assert.deepEqual([r.problems, r.added], [[], []]);
  });

  it('lists new entries and adds them, sorted, to the next lock', () => {
    const r = compareLock(lock, { apps: { empty: 'sha256:1', counter: 'sha256:2' }, guarantees: { 'ui.state#B1': 'sha256:a', 'ui.state#B2': 'sha256:b' } });
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.added, ['golden app "counter"', 'guarantee "ui.state#B2"']);
    assert.deepEqual(Object.keys(r.next.apps), ['counter', 'empty']);
  });

  it('fails when a locked entry changed or disappeared', () => {
    const r = compareLock(lock, { apps: { empty: 'sha256:X' }, guarantees: {} });
    assert.deepEqual(r.problems, [
      'golden app "empty" changed since it was locked',
      'guarantee "ui.state#B1" is in contract.lock.json but no longer exists',
    ]);
  });

  it('rejects a malformed lock file', () => {
    assert.throws(() => parseLock('{"version":2,"apps":{},"guarantees":{}}'), /version/);
    assert.throws(() => parseLock('{"version":1,"apps":[],"guarantees":{}}'), /version/);
    assert.throws(() => parseLock('{"version":1,"apps":{"a":1},"guarantees":{}}'), /version/);
    assert.throws(() => parseLock('not json'));
  });

  it('hashes an app from its paths and bytes, ignoring node_modules and dist', () => {
    const root = repo({ 'a/src/m.ts': 'x', 'a/node_modules/d/i.js': '1', 'a/dist/m.js': '2' });
    const before = hashApp(join(root, 'a'));
    writeFileSync(join(root, 'a/node_modules/d/i.js'), 'changed');
    writeFileSync(join(root, 'a/dist/m.js'), 'changed');
    assert.equal(hashApp(join(root, 'a')), before);
    writeFileSync(join(root, 'a/src/m.ts'), 'y');
    assert.notEqual(hashApp(join(root, 'a')), before);
    const renamed = repo({ 'a/src/n.ts': 'x' });
    assert.notEqual(hashApp(join(renamed, 'a')), before);
  });
});

describe('run (whole repo layout)', () => {
  const base = () => ({
    'spec/behaviour/README.md': 'ignored',
    'spec/behaviour/_template.md': 'ignored',
    'spec/behaviour/ui/state.md': spec(STABLE),
    'contract/behaviour/ui/state.spec.ts': "guarantee('ui.state#B1', 'reads see writes', () => {});",
    'contract/apps/empty/src/main.ts': 'export {};',
  });

  it('needs a lock, then --update-lock creates one and the check passes', () => {
    const root = repo(base());
    assert.ok(run({ root }).problems.some((p) => /contract.lock.json is missing/.test(p)));
    const u = run({ root, update: true });
    assert.deepEqual(u.problems, []);
    assert.deepEqual(u.added, ['golden app "empty"', 'guarantee "ui.state#B1"']);
    assert.deepEqual(run({ root }).problems, []);
  });

  it('refuses to update the lock when a locked app changed, and leaves it untouched', () => {
    const root = repo(base());
    run({ root, update: true });
    const lockText = readFileSync(join(root, 'contract/contract.lock.json'), 'utf8');
    writeFileSync(join(root, 'contract/apps/empty/src/main.ts'), 'export const x = 1;');
    assert.ok(run({ root, update: true }).problems.some((p) => /"empty" changed/.test(p)));
    assert.equal(readFileSync(join(root, 'contract/contract.lock.json'), 'utf8'), lockText);
  });

  it('fails when a stable guarantee is reworded', () => {
    const root = repo(base());
    run({ root, update: true });
    writeFileSync(join(root, 'spec/behaviour/ui/state.md'), spec(STABLE, '- **B1**: Reworded.\n'));
    assert.ok(run({ root }).problems.some((p) => /"ui.state#B1" changed/.test(p)));
  });

  it('asks for a lock update when a new app is added', () => {
    const root = repo(base());
    run({ root, update: true });
    writeFileSync(join(root, 'contract/apps/README.md'), 'docs are not an app');
    mkdirSync(join(root, 'contract/apps/counter'));
    writeFileSync(join(root, 'contract/apps/counter/main.ts'), 'export {};');
    assert.deepEqual(run({ root }).problems, ['golden app "counter" is not locked yet: run pnpm contract:lock']);
  });

  it('reports untested guarantees and dangling references together', () => {
    const root = repo({
      ...base(),
      'spec/behaviour/ui/state.md': spec(STABLE, '- **B1**: a\n- **B2**: b\n'),
      'contract/apps/empty/test/main.test.ts': "guarantee('ui.missing#B1', 'x', f);",
    });
    const { problems } = run({ root, update: true });
    assert.ok(problems.some((p) => /ui.state#B2 has no contract test/.test(p)));
    assert.ok(problems.some((p) => /contract\/apps\/empty\/test\/main.test.ts:1: guarantee "ui.missing#B1"/.test(p)));
  });

  it('reports a corrupt lock file instead of crashing', () => {
    const root = repo({ ...base(), 'contract/contract.lock.json': '{oops' });
    assert.ok(run({ root }).problems.some((p) => /^contract.lock.json:/.test(p)));
  });
});

describe('CLI on this repo', () => {
  it('the spec template is itself a valid spec', () => {
    const text = readFileSync(fileURLToPath(new URL('../spec/behaviour/_template.md', import.meta.url)), 'utf8');
    assert.deepEqual(parseSpec('package/api.md', text.replace('api: apiName', 'api: api').replace('# Behaviour: apiName', '# Behaviour: api')).problems, []);
  });

  it('passes on the committed specs, tests and lock', () => {
    const script = fileURLToPath(new URL('./check-contract.mjs', import.meta.url));
    const out = execFileSync(process.execPath, [script], { encoding: 'utf8' });
    assert.match(out, /✓ Contract OK/);
  });
});
