import { test } from 'node:test';
import assert from 'node:assert/strict';

// worlds.js imports db.js, which requires DATABASE_URL to be set at import time
// (it only constructs a lazy pool, never connects here). Provide a dummy so the
// module loads, then import parseId. No database is contacted by these tests.
process.env.DATABASE_URL ||= 'postgres://test:test@localhost:5432/test';
const { parseId } = await import('./worlds.js');

test('parses a clean positive integer string', () => {
  assert.equal(parseId('1'), 1);
  assert.equal(parseId('42'), 42);
});

const rejected = ['0', '-1', '1.5', 'abc', '', ' 1', '1 ', '01x', '1e3', '٣', String(Number.MAX_SAFE_INTEGER + 1)];
for (const raw of rejected) {
  test(`rejects ${JSON.stringify(raw)} as an id`, () => {
    assert.equal(parseId(raw), null);
  });
}
