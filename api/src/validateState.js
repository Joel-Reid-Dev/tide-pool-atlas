// World-state validator. Mirrors the shared contract exactly: it is the single
// gate the API applies on POST and the shape the frontend renderer consumes
// verbatim. Any drift here desyncs the whole stack, so the bounds are spelled
// out rather than abbreviated.

const isFiniteNumber = (x) => typeof x === 'number' && Number.isFinite(x);
const isInteger = (x) => isFiniteNumber(x) && Number.isInteger(x);

// Exactly the keys the contract permits; any extra key is a 400.
const ALLOWED_KEYS = new Set([
  'v',
  'K',
  'n',
  'rMax',
  'force',
  'beta',
  'friction',
  'dt',
  'matrix',
]);

class StateError extends Error {}

// Validates and returns a normalised copy of the state. Throws StateError with
// a human-readable message on any violation. Every field, including each matrix
// cell, must already be within bounds (no silent fixing) so a malformed sim
// cannot be smuggled past the contract and the client and server agree exactly.
export function validateState(state) {
  if (state === null || typeof state !== 'object' || Array.isArray(state)) {
    throw new StateError('state must be an object');
  }

  for (const key of Object.keys(state)) {
    if (!ALLOWED_KEYS.has(key)) {
      throw new StateError(`unexpected key "${key}"`);
    }
  }

  const { v, K, n, rMax, force, beta, friction, dt, matrix } = state;

  if (v !== 1) throw new StateError('v must equal 1');

  if (!isInteger(K) || K < 3 || K > 6) {
    throw new StateError('K must be an integer in 3..6');
  }

  if (!isInteger(n) || n < 100 || n > 2000) {
    throw new StateError('n must be an integer in 100..2000');
  }

  if (!isFiniteNumber(rMax) || rMax < 0.02 || rMax > 0.5) {
    throw new StateError('rMax must be a number in 0.02..0.5');
  }

  if (!isFiniteNumber(force) || force < 0 || force > 5) {
    throw new StateError('force must be a number in 0..5');
  }

  // beta is strictly inside (0, 1): the boundaries are not valid.
  if (!isFiniteNumber(beta) || beta <= 0 || beta >= 1) {
    throw new StateError('beta must be a number strictly between 0 and 1');
  }

  if (!isFiniteNumber(friction) || friction < 0 || friction > 1) {
    throw new StateError('friction must be a number in 0..1');
  }

  if (!isFiniteNumber(dt) || dt < 0.001 || dt > 0.1) {
    throw new StateError('dt must be a number in 0.001..0.1');
  }

  if (!Array.isArray(matrix) || matrix.length !== K) {
    throw new StateError(`matrix must be exactly ${K} rows`);
  }

  const cleanMatrix = matrix.map((row, i) => {
    if (!Array.isArray(row) || row.length !== K) {
      throw new StateError(`matrix row ${i} must have exactly ${K} numbers`);
    }
    return row.map((cell, j) => {
      if (!isFiniteNumber(cell) || cell < -1 || cell > 1) {
        throw new StateError(`matrix[${i}][${j}] must be a number in [-1, 1]`);
      }
      return cell;
    });
  });

  // Return a fresh object with keys in canonical order and clamped matrix.
  return { v, K, n, rMax, force, beta, friction, dt, matrix: cleanMatrix };
}

export { StateError };
