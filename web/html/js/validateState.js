// Client-side mirror of the server worldStateShape validation. The server is
// authoritative (it revalidates on POST); this just lets us fail fast with a
// friendly message and never ship an obviously-invalid state over the wire.

const BOUNDS = {
  K: [3, 6],
  n: [100, 2000],
  rMax: [0.02, 0.5],
  force: [0.0, 5.0],
  beta: [0.0, 1.0], // exclusive both ends, handled below
  friction: [0.0, 1.0],
  dt: [0.001, 0.1],
};

const ALLOWED_KEYS = ['v', 'K', 'n', 'rMax', 'force', 'beta', 'friction', 'dt', 'matrix'];

function num(v) { return typeof v === 'number' && Number.isFinite(v); }

// Returns { ok: true } or { ok: false, detail: '...' }.
export function validateState(s) {
  if (!s || typeof s !== 'object') return fail('state must be an object');
  for (const k of Object.keys(s)) {
    if (!ALLOWED_KEYS.includes(k)) return fail(`unexpected key "${k}"`);
  }
  if (s.v !== 1) return fail('v must equal 1');
  if (!Number.isInteger(s.K) || s.K < 3 || s.K > 6) return fail('K must be an integer 3..6');
  if (!Number.isInteger(s.n) || s.n < 100 || s.n > 2000) return fail('n must be an integer 100..2000');

  for (const key of ['rMax', 'force', 'friction', 'dt']) {
    const [lo, hi] = BOUNDS[key];
    if (!num(s[key]) || s[key] < lo || s[key] > hi) return fail(`${key} must be a number ${lo}..${hi}`);
  }
  if (!num(s.beta) || s.beta <= 0 || s.beta >= 1) return fail('beta must be a number strictly between 0 and 1');

  if (!Array.isArray(s.matrix) || s.matrix.length !== s.K) return fail(`matrix must have exactly K=${s.K} rows`);
  for (let i = 0; i < s.K; i++) {
    const row = s.matrix[i];
    if (!Array.isArray(row) || row.length !== s.K) return fail(`matrix row ${i} must have exactly K=${s.K} numbers`);
    for (let j = 0; j < s.K; j++) {
      if (!num(row[j]) || row[j] < -1 || row[j] > 1) return fail(`matrix[${i}][${j}] must be a number in [-1,1]`);
    }
  }
  return { ok: true };
}

function fail(detail) { return { ok: false, detail }; }

export { BOUNDS };
