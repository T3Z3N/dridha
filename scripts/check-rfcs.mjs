// Checks the RFCs in spec/rfcs: front matter, required sections, numbering and the README index.
// Usage: node scripts/check-rfcs.mjs [folder]   (exit code 1 on any problem)
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const STATUSES = ['draft', 'accepted', 'implemented', 'rejected', 'superseded'];
export const REQUIRED_SECTIONS = [
  'Summary',
  'Motivation',
  'Design',
  'Candidate API',
  'Behaviour guarantees',
  'Alternatives considered',
  'Unresolved questions',
];
const FILE_RE = /^(\d{4})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;

/** Parse the `---` front matter block into a flat key/value object. Returns null if missing. */
export function parseFrontMatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!m) return null;
  const data = {};
  for (const line of m[1].split('\n')) {
    if (!line.trim()) continue;
    const i = line.indexOf(':');
    if (i <= 0) return null;
    data[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return data;
}

/** Check one RFC file's text. Returns a list of problems (empty when valid). */
export function checkRfc(fileName, text) {
  const problems = [];
  const file = FILE_RE.exec(fileName);
  if (!file) return [`${fileName}: file name must be NNNN-lower-case-words.md`];
  const number = file[1];
  const isTemplate = number === '0000';

  const fm = parseFrontMatter(text);
  if (!fm) return [`${fileName}: missing or malformed front matter`];
  for (const key of ['rfc', 'title', 'status', 'created', 'packages']) {
    if (!fm[key]) problems.push(`${fileName}: front matter is missing "${key}"`);
  }
  if (fm.rfc && fm.rfc !== number) problems.push(`${fileName}: front matter rfc ${fm.rfc} doesn't match file number ${number}`);
  if (fm.status && !STATUSES.includes(fm.status)) problems.push(`${fileName}: unknown status "${fm.status}"`);
  if (!isTemplate && fm.created && !/^\d{4}-\d{2}-\d{2}$/.test(fm.created)) problems.push(`${fileName}: created must be YYYY-MM-DD`);
  if (fm.status === 'superseded' && !fm['superseded-by']) problems.push(`${fileName}: superseded RFC needs "superseded-by"`);
  if (fm.packages && !/^\[.*\]$/.test(fm.packages)) problems.push(`${fileName}: packages must be a [list]`);

  const body = text.replace(/^---\n[\s\S]*?\n---\n/, '');
  const h1 = /^# RFC (\d{4}): (.+)$/m.exec(body);
  if (!h1) problems.push(`${fileName}: needs a "# RFC ${number}: Title" heading`);
  else if (h1[1] !== number) problems.push(`${fileName}: heading number ${h1[1]} doesn't match file number ${number}`);
  else if (fm.title && h1[2].trim() !== fm.title && !isTemplate) problems.push(`${fileName}: heading title doesn't match front matter title`);

  const headings = [...body.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
  let last = -1;
  for (const section of REQUIRED_SECTIONS) {
    const at = headings.indexOf(section);
    if (at === -1) problems.push(`${fileName}: missing section "## ${section}"`);
    else if (at < last) problems.push(`${fileName}: section "## ${section}" is out of order`);
    else last = at;
  }
  return problems;
}

/** Check that the README index lists exactly the RFCs (except the template), with matching titles and statuses. */
export function checkIndex(readme, rfcs) {
  const problems = [];
  const rows = new Map();
  for (const m of readme.matchAll(/^\| \[(\d{4})\]\(([^)]+)\) \| (.+?) \| (\w+) \|$/gm)) {
    rows.set(m[1], { file: m[2], title: m[3].trim(), status: m[4] });
  }
  for (const rfc of rfcs) {
    if (rfc.number === '0000') continue;
    const row = rows.get(rfc.number);
    if (!row) { problems.push(`README.md: index is missing RFC ${rfc.number}`); continue; }
    if (row.file !== rfc.fileName) problems.push(`README.md: RFC ${rfc.number} links to ${row.file}, expected ${rfc.fileName}`);
    if (row.title !== rfc.title) problems.push(`README.md: RFC ${rfc.number} title "${row.title}" doesn't match "${rfc.title}"`);
    if (row.status !== rfc.status) problems.push(`README.md: RFC ${rfc.number} status "${row.status}" doesn't match "${rfc.status}"`);
    rows.delete(rfc.number);
  }
  for (const number of rows.keys()) problems.push(`README.md: index lists RFC ${number}, which has no file`);
  return problems;
}

/** Check a whole RFC folder. Returns all problems. */
export function checkFolder(dir) {
  const problems = [];
  const files = readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md').sort();
  const seen = new Map();
  const rfcs = [];
  for (const fileName of files) {
    const text = readFileSync(join(dir, fileName), 'utf8');
    problems.push(...checkRfc(fileName, text));
    const number = FILE_RE.exec(fileName)?.[1];
    if (!number) continue;
    if (seen.has(number)) problems.push(`${fileName}: number ${number} is already used by ${seen.get(number)}`);
    seen.set(number, fileName);
    const fm = parseFrontMatter(text) ?? {};
    rfcs.push({ number, fileName, title: fm.title, status: fm.status });
  }
  if (!seen.has('0000')) problems.push('0000-template.md is missing');
  let readme = '';
  try { readme = readFileSync(join(dir, 'README.md'), 'utf8'); } catch { problems.push('README.md is missing'); }
  if (readme) problems.push(...checkIndex(readme, rfcs));
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = resolve(process.argv[2] ?? fileURLToPath(new URL('../spec/rfcs', import.meta.url)));
  const problems = checkFolder(dir);
  if (problems.length) {
    console.error(problems.map((p) => `✗ ${p}`).join('\n'));
    process.exit(1);
  }
  console.log(`✓ RFCs OK (${dir})`);
}
