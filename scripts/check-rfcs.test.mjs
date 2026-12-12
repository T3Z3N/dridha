// Unit tests for scripts/check-rfcs.mjs (run with `node --test`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFolder, checkIndex, checkRfc, parseFrontMatter, REQUIRED_SECTIONS } from './check-rfcs.mjs';

const sections = REQUIRED_SECTIONS.map((s) => `## ${s}\n\ntext\n`).join('\n');
const rfc = ({ number = '0001', title = 'Thing', status = 'draft', extra = '', body = sections } = {}) =>
  `---\nrfc: ${number}\ntitle: ${title}\nstatus: ${status}\ncreated: 2026-12-12\npackages: ["@dridha/ui"]\n${extra}---\n\n# RFC ${number}: ${title}\n\n${body}`;
const template = rfc({ number: '0000', title: 'RFC template', body: sections }).replace('2026-12-12', 'YYYY-MM-DD');
const readmeFor = (rows) => `# RFCs\n\n| RFC | Title | Status |\n|---|---|---|\n${rows.join('\n')}\n`;

test('the real spec/rfcs folder passes', () => {
  assert.deepEqual(checkFolder(fileURLToPath(new URL('../spec/rfcs', import.meta.url))), []);
});

test('a valid RFC has no problems', () => {
  assert.deepEqual(checkRfc('0001-thing.md', rfc()), []);
});

test('parseFrontMatter reads keys and rejects missing blocks', () => {
  assert.equal(parseFrontMatter(rfc()).title, 'Thing');
  assert.equal(parseFrontMatter('# no front matter'), null);
  assert.equal(parseFrontMatter('---\nnot a key value\n---\n'), null);
});

test('rejects bad file names', () => {
  assert.match(checkRfc('1-thing.md', rfc())[0], /file name/);
  assert.match(checkRfc('0001-Thing.md', rfc())[0], /file name/);
  assert.match(checkRfc('0001_thing.md', rfc())[0], /file name/);
});

test('rejects missing front matter keys and unknown status', () => {
  const noTitle = rfc().replace('title: Thing\n', '');
  assert.ok(checkRfc('0001-thing.md', noTitle).some((p) => p.includes('missing "title"')));
  assert.ok(checkRfc('0001-thing.md', rfc({ status: 'maybe' })).some((p) => p.includes('unknown status')));
});

test('rejects number mismatches between file, front matter and heading', () => {
  assert.ok(checkRfc('0002-thing.md', rfc()).some((p) => p.includes("doesn't match file number")));
  const badHeading = rfc().replace('# RFC 0001:', '# RFC 0009:');
  assert.ok(checkRfc('0001-thing.md', badHeading).some((p) => p.includes('heading number')));
});

test('rejects a heading title that differs from the front matter title', () => {
  const t = rfc().replace('# RFC 0001: Thing', '# RFC 0001: Other');
  assert.ok(checkRfc('0001-thing.md', t).some((p) => p.includes('heading title')));
});

test('rejects malformed created date and packages', () => {
  assert.ok(checkRfc('0001-thing.md', rfc().replace('2026-12-12', '12/12/2026')).some((p) => p.includes('YYYY-MM-DD')));
  assert.ok(checkRfc('0001-thing.md', rfc().replace('["@dridha/ui"]', '@dridha/ui')).some((p) => p.includes('[list]')));
});

test('superseded RFCs need superseded-by', () => {
  assert.ok(checkRfc('0001-thing.md', rfc({ status: 'superseded' })).some((p) => p.includes('superseded-by')));
  assert.deepEqual(checkRfc('0001-thing.md', rfc({ status: 'superseded', extra: 'superseded-by: 0002\n' })), []);
});

test('reports missing and out-of-order sections', () => {
  const missing = rfc({ body: sections.replace('## Motivation', '## Why') });
  assert.ok(checkRfc('0001-thing.md', missing).some((p) => p.includes('missing section "## Motivation"')));
  const swapped = rfc({ body: `## Motivation\n\nx\n\n## Summary\n\nx\n\n` + sections.split('\n## ').slice(2).map((s) => '## ' + s).join('\n') });
  assert.ok(checkRfc('0001-thing.md', swapped).some((p) => p.includes('out of order')));
});

test('index must match files exactly', () => {
  const rfcs = [{ number: '0001', fileName: '0001-thing.md', title: 'Thing', status: 'draft' }];
  assert.deepEqual(checkIndex(readmeFor(['| [0001](0001-thing.md) | Thing | draft |']), rfcs), []);
  assert.ok(checkIndex(readmeFor([]), rfcs).some((p) => p.includes('missing RFC 0001')));
  assert.ok(checkIndex(readmeFor(['| [0001](0001-thing.md) | Thing | accepted |']), rfcs).some((p) => p.includes('status')));
  assert.ok(checkIndex(readmeFor(['| [0001](0001-other.md) | Thing | draft |']), rfcs).some((p) => p.includes('links to')));
  assert.ok(checkIndex(readmeFor(['| [0001](0001-thing.md) | Thing | draft |', '| [0002](0002-x.md) | X | draft |']), rfcs).some((p) => p.includes('has no file')));
});

test('folder check catches duplicate numbers and a missing template or README', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rfcs-'));
  try {
    writeFileSync(join(dir, '0001-thing.md'), rfc());
    writeFileSync(join(dir, '0001-other.md'), rfc());
    const problems = checkFolder(dir);
    assert.ok(problems.some((p) => p.includes('already used')));
    assert.ok(problems.some((p) => p.includes('0000-template.md is missing')));
    assert.ok(problems.some((p) => p.includes('README.md is missing')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('folder check passes for a minimal valid folder', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rfcs-'));
  try {
    writeFileSync(join(dir, '0000-template.md'), template);
    writeFileSync(join(dir, '0001-thing.md'), rfc());
    writeFileSync(join(dir, 'README.md'), readmeFor(['| [0001](0001-thing.md) | Thing | draft |']));
    assert.deepEqual(checkFolder(dir), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
