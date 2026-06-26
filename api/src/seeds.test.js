import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEED_WORLDS } from './seeds.js';
import { validateState } from './validateState.js';

test('ships exactly six starter worlds', () => {
  assert.equal(SEED_WORLDS.length, 6);
});

// If a seed ever drifts out of the contract, the API would fail to boot when
// seeding an empty table. This catches that at test time instead.
for (const world of SEED_WORLDS) {
  test(`seed "${world.title}" satisfies the contract`, () => {
    assert.equal(typeof world.title, 'string');
    assert.ok(world.title.length >= 1 && world.title.length <= 80);
    assert.equal(world.author, 'Atlas');
    assert.ok(world.author.length >= 1 && world.author.length <= 40);
    assert.doesNotThrow(() => validateState(world.state));
  });
}
