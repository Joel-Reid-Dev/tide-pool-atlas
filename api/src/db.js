import pg from 'pg';

const { Pool } = pg;

// DATABASE_URL is supplied by the environment (compose .env); there is no
// in-code default so a misconfigured deploy fails loudly rather than silently
// pointing at the wrong database. Validate up front so the error names the
// missing variable instead of surfacing as cryptic pool connection failures.
if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL environment variable is required');
}

// Single shared pool for the process. Explicit limits keep a slow or downed
// database from hanging requests indefinitely on the driver defaults.
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

// An idle client erroring (e.g. the database restarting) emits 'error' on the
// pool; unhandled, that event would crash the process. Log and let the pool
// discard the client so the next query reconnects.
pool.on('error', (err) => {
  console.error('idle postgres client error:', err.message);
});

export function query(text, params) {
  return pool.query(text, params);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The db healthcheck can pass before Postgres is actually accepting client
// connections, so boot retries with linear backoff (capped at maxDelayMs)
// before giving up, keeping the worst-case wall-clock time predictable.
export async function waitForDb({ retries = 10, baseDelayMs = 500, maxDelayMs = 5000 } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (err) {
      lastErr = err;
      const delay = Math.min(baseDelayMs * attempt, maxDelayMs);
      console.warn(
        `db not ready (attempt ${attempt}/${retries}): ${err.message}; retrying in ${delay}ms`,
      );
      await sleep(delay);
    }
  }
  throw new Error(`database unreachable after ${retries} attempts: ${lastErr?.message}`);
}

const MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS worlds (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title      TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
  author     TEXT NOT NULL CHECK (char_length(author) BETWEEN 1 AND 40),
  state      JSONB NOT NULL,
  votes      INTEGER NOT NULL DEFAULT 0 CHECK (votes >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS worlds_top_idx ON worlds (votes DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS worlds_new_idx ON worlds (created_at DESC);
`;

export async function migrate() {
  await pool.query(MIGRATION_SQL);
}
