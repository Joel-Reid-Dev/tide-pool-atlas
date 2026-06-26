import express from 'express';
import { pool, query, waitForDb, migrate } from './db.js';
import { worldsRouter } from './routes/worlds.js';
import { SEED_WORLDS } from './seeds.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const app = express();

// We sit behind the nginx proxy, which sets X-Forwarded-For. Trust exactly one
// hop so req.ip reflects the real client (used by the per-IP rate limiter)
// rather than the proxy's container address.
app.set('trust proxy', 1);

// Modest body cap: a world state with a 6x6 matrix is tiny, so 32kb is ample
// while keeping oversize payloads cheap to reject.
app.use(express.json({ limit: '32kb' }));

// Reject malformed JSON bodies with a clean 400 instead of a 500 stack.
app.use((err, _req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'invalid JSON body' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'payload too large' });
  }
  next(err);
});

// Health: fast SELECT 1 probe used by the web service healthcheck.
app.get('/api/health', async (_req, res) => {
  try {
    await query('SELECT 1');
    res.json({ status: 'ok', db: 'ok' });
  } catch {
    res.status(503).json({ status: 'error', db: 'down' });
  }
});

app.use('/api/worlds', worldsRouter);

// Final error handler: anything that reaches here is unexpected.
app.use((err, _req, res, _next) => {
  console.error('unhandled error:', err);
  res.status(500).json({ error: 'internal server error' });
});

// Seed the six starter worlds only when the table is empty, so restarts and
// repeated boots never duplicate them.
async function seedIfEmpty() {
  const { rows } = await query('SELECT COUNT(*)::int AS count FROM worlds');
  if (rows[0].count > 0) {
    console.log(`worlds table already populated (${rows[0].count} rows); skipping seed`);
    return;
  }

  for (const world of SEED_WORLDS) {
    await query(
      'INSERT INTO worlds (title, author, state) VALUES ($1, $2, $3)',
      [world.title, world.author, world.state],
    );
  }
  console.log(`seeded ${SEED_WORLDS.length} starter worlds`);
}

// Run a named startup phase, wrapping any failure with the phase name so the
// boot log says which step failed (e.g. "seed") rather than a bare stack.
async function phase(name, fn) {
  try {
    await fn();
  } catch (err) {
    throw new Error(`startup phase "${name}" failed: ${err.message}`, { cause: err });
  }
}

async function start() {
  await phase('waitForDb', waitForDb);
  await phase('migrate', migrate);
  await phase('seed', seedIfEmpty);

  const server = app.listen(PORT, HOST, () => {
    console.log(`atlas-api listening on http://${HOST}:${PORT}`);
  });

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`received ${signal}, shutting down`);

    // Failsafe: a hung keep-alive connection can stop server.close from ever
    // firing its callback. Force-exit rather than waiting for SIGKILL.
    const forced = setTimeout(() => {
      console.error('graceful shutdown timed out; forcing exit');
      process.exit(1);
    }, 10_000);
    forced.unref();

    server.close(async () => {
      try {
        await pool.end();
      } catch (err) {
        console.error('error closing db pool:', err.message);
      }
      clearTimeout(forced);
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  console.error('failed to start:', err.stack || err);
  if (err.cause) console.error('caused by:', err.cause.stack || err.cause);
  process.exit(1);
});
