// Checks the Dridha Contract suite: behaviour specs, guarantee references, and the lock file.
// Usage: node scripts/check-contract.mjs [--update-lock]   (exit code 1 on any problem)
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseFrontMatter } from './check-rfcs.mjs';

export const SPEC_STATUSES = ['draft', 'stable', 'deprecated'];
export const SPEC_KEYS = ['id', 'api', 'package', 'rfc', 'status', 'since'];
const SEGMENT = '[a-z][a-z0-9-]*';
const ID_RE = new RegExp(`^${SEGMENT}(?:\\.${SEGMENT})*$`);
const GUARANTEE_LINE_RE = /^- \*\*B(\d+)\*\*: (\S.*)$/;
const REF_RE = /\bguarantee\(\s*(['"`])([^'"`]*)\1/g;
const NON_LITERAL_RE = /\bguarantee\(\s*(?![\s'"`])/g;
const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', '.turbo']);

/** Remove one pair of matching quotes around a front matter value. */
function unquote(value) {
  const m = /^(['"])(.*)\1$/.exec(value);
  return m ? m[2] : value;
}

/** List files under `dir` (recursively, sorted, repo-style `/` paths relative to `dir`). */
export function listFiles(dir, accept = () => true) {
  const out = [];
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) {
        if (!SKIP_DIRS.has(name)) walk(full);
      } else if (accept(name)) out.push(relative(dir, full).split(sep).join('/'));
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}

/**
 * Parse and check one behaviour spec. `path` is relative to spec/behaviour, e.g. "ui/state.md".
 * Returns { spec, problems }; spec is null when the file can't be used at all.
 */
export function parseSpec(path, text) {
  const problems = [];
  const fm = parseFrontMatter(text.replace(/\r\n/g, '\n'));
  if (!fm) return { spec: null, problems: [`${path}: missing or malformed front matter`] };
  const data = Object.fromEntries(Object.entries(fm).map(([k, v]) => [k, unquote(v)]));
  for (const key of SPEC_KEYS) if (!data[key]) problems.push(`${path}: front matter is missing "${key}"`);

  const expectedId = path.replace(/\.md$/, '').split('/').join('.');
  if (data.id && !ID_RE.test(data.id)) problems.push(`${path}: id "${data.id}" must be lower-case segments joined by "."`);
  else if (data.id && data.id !== expectedId) problems.push(`${path}: id "${data.id}" doesn't match its path (expected "${expectedId}")`);
  if (data.status && !SPEC_STATUSES.includes(data.status)) problems.push(`${path}: unknown status "${data.status}"`);
  if (data.rfc && !/^\d{4}$/.test(data.rfc)) problems.push(`${path}: rfc must be 4 digits`);
  if (data.package && !/^@dridha\/[a-z0-9-]+$/.test(data.package)) problems.push(`${path}: package must be an @dridha/* name`);
  if (data.since) {
    if (data.status === 'draft' && data.since !== 'unreleased') problems.push(`${path}: a draft spec has since "unreleased"`);
    if (data.status !== 'draft' && !/^\d+\.\d+$/.test(data.since)) problems.push(`${path}: since must be MAJOR.MINOR for a ${data.status} spec`);
  }

  const body = text.replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '');
  const h1 = /^# Behaviour: (.+)$/m.exec(body);
  if (!h1) problems.push(`${path}: needs a "# Behaviour: <api>" heading`);
  else if (data.api && h1[1].trim() !== data.api) problems.push(`${path}: heading names "${h1[1].trim()}" but api is "${data.api}"`);

  const section = /^## Guarantees\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(body);
  const guarantees = new Map();
  if (!section) problems.push(`${path}: missing section "## Guarantees"`);
  else {
    for (const line of section[1].split('\n')) {
      if (!line.startsWith('- ')) continue;
      const m = GUARANTEE_LINE_RE.exec(line);
      if (!m) { problems.push(`${path}: guarantee line must look like "- **B1**: text": ${line}`); continue; }
      const n = Number(m[1]);
      if (n !== guarantees.size + 1) problems.push(`${path}: guarantee B${m[1]} is out of sequence (expected B${guarantees.size + 1})`);
      guarantees.set(`B${m[1]}`, m[2].trim());
    }
    if (guarantees.size === 0) problems.push(`${path}: "## Guarantees" lists no guarantees`);
  }
  return { spec: { path, id: data.id ?? expectedId, status: data.status, guarantees }, problems };
}

/** Load every spec under `dir` (skips README.md and files starting with "_"). */
export function loadSpecs(dir) {
  const problems = [];
  const specs = [];
  const files = listFiles(dir, (n) => n.endsWith('.md') && n !== 'README.md' && !n.startsWith('_'));
  for (const path of files) {
    const r = parseSpec(path, readFileSync(join(dir, path), 'utf8'));
    problems.push(...r.problems);
    if (r.spec) specs.push(r.spec);
  }
  return { specs, problems };
}

/** Find guarantee() references in test sources. `files` maps a path to its text. */
export function findReferences(files) {
  const refs = [];
  for (const [path, text] of files) {
    for (const m of text.matchAll(REF_RE)) {
      const line = text.slice(0, m.index).split('\n').length;
      refs.push({ id: m[2], where: `${path}:${line}`, literal: m[1] !== '`' || !m[2].includes('${') });
    }
    for (const m of text.matchAll(NON_LITERAL_RE)) {
      const line = text.slice(0, m.index).split('\n').length;
      refs.push({ id: '', where: `${path}:${line}`, literal: false });
    }
  }
  return refs;
}

/** Check references against specs: no dangling ones, and every stable guarantee is tested. */
export function checkCoverage(specs, refs) {
  const problems = [];
  const known = new Map();
  for (const spec of specs) for (const g of spec.guarantees.keys()) known.set(`${spec.id}#${g}`, spec);
  const tested = new Set();
  for (const ref of refs) {
    if (!ref.literal) { problems.push(`${ref.where}: guarantee id must be a plain string literal`); continue; }
    if (!known.has(ref.id)) problems.push(`${ref.where}: guarantee "${ref.id}" doesn't exist in spec/behaviour`);
    else tested.add(ref.id);
  }
  for (const [id, spec] of known) {
    if (spec.status !== 'draft' && !tested.has(id)) problems.push(`${spec.path}: ${spec.status} guarantee ${id} has no contract test`);
  }
  return problems;
}

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/** Hash a golden app folder: every file path and its bytes, in a fixed order. */
export function hashApp(dir) {
  const h = createHash('sha256');
  for (const path of listFiles(dir)) {
    h.update(`${path}\0`);
    h.update(readFileSync(join(dir, path)));
    h.update('\0');
  }
  return `sha256:${h.digest('hex')}`;
}

/** Current lockable state: golden app hashes and the text hash of every non-draft guarantee. */
export function currentState(specs, appsDir) {
  const apps = {};
  for (const name of existsSync(appsDir) ? readdirSync(appsDir).sort() : []) {
    if (statSync(join(appsDir, name)).isDirectory()) apps[name] = hashApp(join(appsDir, name));
  }
  const guarantees = {};
  for (const spec of specs) {
    if (spec.status === 'draft') continue;
    for (const [g, text] of spec.guarantees) guarantees[`${spec.id}#${g}`] = `sha256:${sha256(text)}`;
  }
  return { apps, guarantees };
}

/**
 * Compare the current state with the lock. Entries in the lock must be unchanged and present.
 * Returns { problems, added, next }: `added` lists new entries, `next` is the lock with them added.
 */
export function compareLock(lock, current) {
  const problems = [];
  const added = [];
  const next = { version: 1, apps: { ...lock.apps }, guarantees: { ...lock.guarantees } };
  for (const kind of ['apps', 'guarantees']) {
    const label = kind === 'apps' ? 'golden app' : 'guarantee';
    for (const [key, hash] of Object.entries(lock[kind] ?? {})) {
      if (!(key in current[kind])) problems.push(`${label} "${key}" is in contract.lock.json but no longer exists`);
      else if (current[kind][key] !== hash) problems.push(`${label} "${key}" changed since it was locked`);
    }
    for (const [key, hash] of Object.entries(current[kind])) {
      if (!(key in (lock[kind] ?? {}))) { added.push(`${label} "${key}"`); next[kind][key] = hash; }
    }
  }
  next.apps = Object.fromEntries(Object.entries(next.apps).sort(([a], [b]) => a.localeCompare(b)));
  next.guarantees = Object.fromEntries(Object.entries(next.guarantees).sort(([a], [b]) => a.localeCompare(b)));
  return { problems, added, next };
}

/** Parse the lock file text. Throws a readable error when it's malformed. */
export function parseLock(text) {
  const lock = JSON.parse(text);
  const isMap = (v) => v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((h) => typeof h === 'string');
  if (lock?.version !== 1 || !isMap(lock.apps) || !isMap(lock.guarantees)) {
    throw new Error('contract.lock.json must be { "version": 1, "apps": {…}, "guarantees": {…} }');
  }
  return lock;
}

/** Run every check. With update=true, new entries are written to the lock (changed ones still fail). */
export function run({ root, update = false }) {
  const specDir = join(root, 'spec/behaviour');
  const contractDir = join(root, 'contract');
  const lockPath = join(contractDir, 'contract.lock.json');
  const problems = [];

  const { specs, problems: specProblems } = loadSpecs(specDir);
  problems.push(...specProblems);
  const seen = new Map();
  for (const s of specs) {
    if (seen.has(s.id)) problems.push(`${s.path}: id "${s.id}" is also used by ${seen.get(s.id)}`);
    seen.set(s.id, s.path);
  }

  const testFiles = new Map();
  for (const sub of ['behaviour', 'apps']) {
    for (const path of listFiles(join(contractDir, sub), (n) => /\.(?:spec|test)\.[cm]?[jt]sx?$/.test(n))) {
      testFiles.set(`contract/${sub}/${path}`, readFileSync(join(contractDir, sub, path), 'utf8'));
    }
  }
  problems.push(...checkCoverage(specs, findReferences(testFiles)));

  let lock = { version: 1, apps: {}, guarantees: {} };
  if (existsSync(lockPath)) {
    try { lock = parseLock(readFileSync(lockPath, 'utf8')); } catch (e) { problems.push(`contract.lock.json: ${e.message}`); }
  } else if (!update) problems.push('contract/contract.lock.json is missing: run pnpm contract:lock');

  const { problems: lockProblems, added, next } = compareLock(lock, currentState(specs, join(contractDir, 'apps')));
  problems.push(...lockProblems);
  if (added.length && !update) problems.push(...added.map((a) => `${a} is not locked yet: run pnpm contract:lock`));
  if (update && problems.length === 0 && (added.length || !existsSync(lockPath))) {
    writeFileSync(lockPath, `${JSON.stringify(next, null, 2)}\n`);
  }
  return { problems, added: update && problems.length === 0 ? added : [], specs: specs.length, testFiles: testFiles.size };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const update = process.argv.includes('--update-lock');
  const { problems, added, specs } = run({ root, update });
  if (problems.length) {
    console.error(problems.map((p) => `✗ ${p}`).join('\n'));
    process.exit(1);
  }
  for (const a of added) console.log(`+ locked ${a}`);
  console.log(`✓ Contract OK (${specs} behaviour specs)`);
}
