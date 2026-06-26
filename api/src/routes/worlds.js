import { Router } from 'express';
import { query } from '../db.js';
import { validateState, StateError } from '../validateState.js';

export const worldsRouter = Router();

const SELECT_COLUMNS = 'id, title, author, votes, created_at, state';

// Sort -> ORDER BY clause. The values are fixed SQL literals chosen by the
// validated `sort` enum, never built from user input, so the ORDER BY can never
// carry attacker-controlled text even if upstream validation were to change.
const ORDER_BY = Object.freeze({
  top: 'votes DESC, created_at DESC',
  new: 'created_at DESC',
});

// pg returns BIGINT as a string by default; the contract wants a JSON number.
// title and author are returned as raw text: clients MUST render them with
// textContent / DOM text nodes, never innerHTML, since the API does not escape
// HTML (the frontend gallery and player already do this).
function rowToWorld(row) {
  return {
    id: Number(row.id),
    title: row.title,
    author: row.author,
    votes: row.votes,
    created_at: row.created_at ? row.created_at.toISOString() : null,
    state: row.state,
  };
}

// Parses a path id param: a positive integer string only. Returns null when the
// value is not a clean positive integer (callers turn that into a 400).
export function parseId(raw) {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1) return null;
  return id;
}

// Reject cross-origin writes. The client is served same-origin through the
// nginx proxy, so any write carrying a foreign Origin is not a legitimate
// caller; a same-origin or Origin-less request (curl, server-to-server) passes.
function sameOriginOnly(req, res, next) {
  const origin = req.get('origin');
  if (origin && origin !== `${req.protocol}://${req.get('host')}`) {
    return res.status(403).json({ error: 'cross-origin requests are not allowed' });
  }
  next();
}

// Require a JSON content type on write bodies so a body parsed as JSON cannot be
// smuggled in under a different declared type.
function requireJson(req, res, next) {
  const type = req.get('content-type') || '';
  if (!type.toLowerCase().includes('application/json')) {
    return res.status(415).json({ error: 'Content-Type must be application/json' });
  }
  next();
}

// Dependency-free fixed-window rate limiter, keyed by client IP. Guards the
// create endpoint against bulk abuse filling the worlds table without pulling
// in an external package. Entries are pruned lazily on each call.
function rateLimit({ windowMs, max }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip;
    const entry = hits.get(key);
    if (!entry || now >= entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
    } else if (entry.count >= max) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({ error: 'too many requests; slow down' });
    } else {
      entry.count += 1;
    }
    // Prune expired keys so the map does not grow unbounded over a long uptime.
    if (hits.size > 1024) {
      for (const [k, v] of hits) if (now >= v.resetAt) hits.delete(k);
    }
    next();
  };
}

const createLimiter = rateLimit({ windowMs: 60_000, max: 5 });
// Upvotes are anonymous and not idempotent server-side, so cap per-IP bursts to
// blunt ballot-stuffing while still allowing a person to vote across the gallery.
const voteLimiter = rateLimit({ windowMs: 60_000, max: 30 });

// GET /api/worlds?sort=top|new&limit=N
worldsRouter.get('/', async (req, res, next) => {
  try {
    const rawSort = req.query.sort ?? 'new';
    if (rawSort !== 'top' && rawSort !== 'new') {
      return res.status(400).json({ error: 'sort must be "top" or "new"' });
    }

    // limit is silently clamped into 1..100 (no 400 for out-of-range values),
    // per the contract; a non-numeric limit is still a 400.
    let limit = 24;
    if (req.query.limit !== undefined) {
      const parsed = Number(req.query.limit);
      if (!Number.isFinite(parsed)) {
        return res.status(400).json({ error: 'limit must be a number' });
      }
      limit = Math.min(100, Math.max(1, Math.trunc(parsed)));
    }

    const { rows } = await query(
      `SELECT ${SELECT_COLUMNS} FROM worlds ORDER BY ${ORDER_BY[rawSort]} LIMIT $1`,
      [limit],
    );

    res.json({ worlds: rows.map(rowToWorld) });
  } catch (err) {
    next(err);
  }
});

// GET /api/worlds/:id
worldsRouter.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (id === null) {
      return res.status(400).json({ error: 'id must be a positive integer' });
    }

    const { rows } = await query(
      `SELECT ${SELECT_COLUMNS} FROM worlds WHERE id = $1`,
      [id],
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'not found' });
    }

    res.json(rowToWorld(rows[0]));
  } catch (err) {
    next(err);
  }
});

// POST /api/worlds
worldsRouter.post('/', sameOriginOnly, requireJson, createLimiter, async (req, res, next) => {
  try {
    const body = req.body;
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: 'body must be a JSON object' });
    }

    const title = typeof body.title === 'string' ? body.title.trim() : null;
    if (title === null || title.length < 1 || title.length > 80) {
      return res.status(400).json({ error: 'title must be 1..80 characters' });
    }

    const author = typeof body.author === 'string' ? body.author.trim() : null;
    if (author === null || author.length < 1 || author.length > 40) {
      return res.status(400).json({ error: 'author must be 1..40 characters' });
    }

    let state;
    try {
      state = validateState(body.state);
    } catch (err) {
      if (err instanceof StateError) {
        return res.status(400).json({ error: 'invalid state', detail: err.message });
      }
      throw err;
    }

    const { rows } = await query(
      `INSERT INTO worlds (title, author, state)
       VALUES ($1, $2, $3)
       RETURNING ${SELECT_COLUMNS}`,
      [title, author, state],
    );

    res.status(201).json(rowToWorld(rows[0]));
  } catch (err) {
    next(err);
  }
});

// POST /api/worlds/:id/upvote
worldsRouter.post('/:id/upvote', sameOriginOnly, voteLimiter, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (id === null) {
      return res.status(400).json({ error: 'id must be a positive integer' });
    }

    const { rows } = await query(
      `UPDATE worlds SET votes = votes + 1 WHERE id = $1 RETURNING id, votes`,
      [id],
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'not found' });
    }

    res.json({ id: Number(rows[0].id), votes: rows[0].votes });
  } catch (err) {
    next(err);
  }
});
