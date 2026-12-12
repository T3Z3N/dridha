// Unit tests for the e2e static server's path guard (run with `node --test`).
// HTTP clients normalise "../" before sending, so traversal has to be tested on resolvePath directly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sep } from 'node:path';

import { resolvePath } from './server.mjs';

test('serves the fixture index for /', () => {
  assert.match(resolvePath('/'), new RegExp(`fixtures\\${sep}index\\.html$`));
});

test('maps /ui/ to the built package', () => {
  assert.match(resolvePath('/ui/index.js'), new RegExp(`packages\\${sep}ui\\${sep}dist\\${sep}index\\.js$`));
});

test('ignores query strings', () => {
  assert.equal(resolvePath('/ui/index.js?v=1'), resolvePath('/ui/index.js'));
});

for (const bad of ['/../package.json', '/ui/../../package.json', '/ui/..%2f..%2fpackage.json', '/%2e%2e/LICENSE', '/ui/%2e%2e/%2e%2e/NOTICE']) {
  test(`rejects traversal: ${bad}`, () => {
    assert.equal(resolvePath(bad), null);
  });
}

test('rejects malformed percent-encoding', () => {
  assert.equal(resolvePath('/ui/%E0%A4%A'), null);
});
