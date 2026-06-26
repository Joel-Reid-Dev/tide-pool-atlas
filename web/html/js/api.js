// Thin client over the worlds API. Every call surfaces a typed error with a
// human-readable message so callers can show a friendly banner (no silent fails).

const BASE = '/api';

export class ApiError extends Error {
  constructor(message, status, detail) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

async function request(path, options) {
  let res;
  try {
    res = await fetch(BASE + path, options);
  } catch (networkErr) {
    throw new ApiError('Could not reach the Atlas. Check your connection and retry.', 0, String(networkErr));
  }
  let body = null;
  const text = await res.text();
  if (text) {
    try { body = JSON.parse(text); } catch { body = null; }
  }
  if (!res.ok) {
    const msg = (body && (body.error || body.detail)) || `Request failed (${res.status}).`;
    throw new ApiError(msg, res.status, body && body.detail);
  }
  return body;
}

export const api = {
  listWorlds({ sort = 'new', limit = 24 } = {}) {
    const q = new URLSearchParams({ sort, limit: String(limit) });
    return request(`/worlds?${q}`).then((r) => r.worlds);
  },

  getWorld(id) {
    return request(`/worlds/${id}`);
  },

  createWorld({ title, author, state }) {
    return request('/worlds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, author, state }),
    });
  },

  // Contract path is /upvote; returns { id, votes }.
  upvote(id) {
    return request(`/worlds/${id}/upvote`, { method: 'POST' });
  },
};
