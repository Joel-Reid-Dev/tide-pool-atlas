import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateState, StateError } from './validateState.js';

// A known-good state used as the base for every case; mutators below break one
// field at a time so each assertion isolates a single rule.
const validState = () => ({
  v: 1,
  K: 3,
  n: 500,
  rMax: 0.1,
  force: 0.4,
  beta: 0.3,
  friction: 0.9,
  dt: 0.02,
  matrix: [
    [0.1, 0.05, -0.05],
    [-0.05, 0.1, 0.05],
    [0.05, -0.05, 0.1],
  ],
});

test('accepts a valid state and returns keys in canonical order', () => {
  const out = validateState(validState());
  assert.deepEqual(Object.keys(out), [
    'v', 'K', 'n', 'rMax', 'force', 'beta', 'friction', 'dt', 'matrix',
  ]);
  assert.equal(out.K, 3);
  assert.deepEqual(out.matrix, validState().matrix);
});

test('returns a fresh copy and does not mutate the input', () => {
  const input = validState();
  const out = validateState(input);
  assert.notStrictEqual(out, input);
  assert.notStrictEqual(out.matrix, input.matrix);
  out.matrix[0][0] = 0.999;
  assert.equal(input.matrix[0][0], 0.1, 'mutating the result must not touch the input');
});

test('accepts matrix cells exactly at the -1 and 1 boundaries', () => {
  const s = validState();
  s.matrix[0][0] = 1;
  s.matrix[1][1] = -1;
  assert.doesNotThrow(() => validateState(s));
});

// Each entry breaks exactly one rule; all must be rejected with a StateError.
const invalidCases = [
  ['rejects non-object state', () => 42],
  ['rejects null state', () => null],
  ['rejects array state', () => []],
  ['rejects v !== 1', () => ({ ...validState(), v: 2 })],
  ['rejects K below 3', () => ({ ...validState(), K: 2 })],
  ['rejects K above 6', () => ({ ...validState(), K: 7 })],
  ['rejects non-integer K', () => ({ ...validState(), K: 3.5 })],
  ['rejects n below 100', () => ({ ...validState(), n: 99 })],
  ['rejects n above 2000', () => ({ ...validState(), n: 2001 })],
  ['rejects rMax below 0.02', () => ({ ...validState(), rMax: 0.01 })],
  ['rejects rMax above 0.5', () => ({ ...validState(), rMax: 0.51 })],
  ['rejects negative force', () => ({ ...validState(), force: -0.1 })],
  ['rejects force above 5', () => ({ ...validState(), force: 5.1 })],
  ['rejects beta at lower boundary 0', () => ({ ...validState(), beta: 0 })],
  ['rejects beta at upper boundary 1', () => ({ ...validState(), beta: 1 })],
  ['rejects friction below 0', () => ({ ...validState(), friction: -0.1 })],
  ['rejects friction above 1', () => ({ ...validState(), friction: 1.1 })],
  ['rejects dt below 0.001', () => ({ ...validState(), dt: 0.0009 })],
  ['rejects dt above 0.1', () => ({ ...validState(), dt: 0.11 })],
  ['rejects an unexpected key', () => ({ ...validState(), surprise: 1 })],
  ['rejects matrix with wrong row count', () => ({ ...validState(), matrix: [[0, 0, 0], [0, 0, 0]] })],
  ['rejects matrix row with wrong column count', () => {
    const s = validState();
    s.matrix[0] = [0, 0];
    return s;
  }],
  ['rejects a non-finite matrix cell', () => {
    const s = validState();
    s.matrix[1][1] = NaN;
    return s;
  }],
  ['rejects (not clamps) a matrix cell above 1', () => {
    const s = validState();
    s.matrix[0][0] = 1.5;
    return s;
  }],
  ['rejects (not clamps) a matrix cell below -1', () => {
    const s = validState();
    s.matrix[2][2] = -1.5;
    return s;
  }],
];

for (const [name, build] of invalidCases) {
  test(name, () => {
    assert.throws(() => validateState(build()), StateError);
  });
}
