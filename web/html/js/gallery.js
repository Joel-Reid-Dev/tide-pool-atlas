// Gallery view: a responsive grid of world cards, each running a LIVE mini
// preview of its matrix. Throttling strategy (see returned notes):
//   1. Each preview is capped at PREVIEW_CAP particles regardless of the world's n.
//   2. An IntersectionObserver pauses any preview whose card is off-screen, so
//      only visible cards consume RAF time.
//   3. A shared scheduler steps a bounded number of previews per animation frame
//      and round-robins the rest, so a screen full of cards still holds ~60fps.

import { ParticleSim } from './sim.js';

const PREVIEW_CAP = 320;          // hard particle ceiling per preview (brief: <=350)
const MAX_STEPS_PER_FRAME = 6;    // how many previews advance physics each frame

// Shared cooperative scheduler so N visible previews never each run their own RAF.
class PreviewScheduler {
  constructor() {
    this.active = new Set();
    this._cursor = 0;
    this._raf = null;
  }
  add(p) { this.active.add(p); this._ensure(); }
  remove(p) { this.active.delete(p); if (!this.active.size && this._raf) { cancelAnimationFrame(this._raf); this._raf = null; } }
  _ensure() { if (!this._raf) this._raf = requestAnimationFrame(() => this._tick()); }
  _tick() {
    const list = [...this.active];
    if (list.length) {
      // Always render every visible preview (cheap), but only step physics on a
      // rotating subset each frame to bound CPU when many cards are on screen.
      const stepCount = Math.min(MAX_STEPS_PER_FRAME, list.length);
      for (let k = 0; k < stepCount; k++) {
        const p = list[(this._cursor + k) % list.length];
        p.sim.step();
      }
      this._cursor = (this._cursor + stepCount) % Math.max(1, list.length);
      for (const p of list) p.sim.render();
    }
    this._raf = this.active.size ? requestAnimationFrame(() => this._tick()) : null;
  }
}

const scheduler = new PreviewScheduler();

function previewState(world) {
  // Clone the world state but cap n for the preview.
  const s = world.state;
  return { ...s, matrix: s.matrix.map((r) => r.slice()), n: Math.min(PREVIEW_CAP, s.n) };
}

export class Gallery {
  constructor(root, { api, router, onError }) {
    this.root = root;
    this.api = api;
    this.router = router;
    this.onError = onError;
    this.sort = 'top';
    this._previews = [];
    this._observer = new IntersectionObserver((entries) => this._onIntersect(entries), { rootMargin: '120px' });
  }

  async show() {
    this.destroy();
    this.root.innerHTML = '';
    this.root.appendChild(this._header());
    const grid = document.createElement('div');
    grid.className = 'gallery-grid';
    grid.setAttribute('role', 'list');
    this.root.appendChild(grid);
    this._grid = grid;

    grid.innerHTML = '<p class="muted gallery-loading">Loading worlds…</p>';
    let worlds;
    try {
      worlds = await this.api.listWorlds({ sort: this.sort, limit: 48 });
    } catch (err) {
      grid.innerHTML = '';
      this.onError(err.message);
      const retry = document.createElement('button');
      retry.className = 'btn';
      retry.textContent = 'Retry';
      retry.onclick = () => this.show();
      grid.appendChild(retry);
      return;
    }

    grid.innerHTML = '';
    if (!worlds.length) {
      grid.innerHTML = '<p class="muted">No worlds yet. Open one and save your own.</p>';
      return;
    }
    for (const w of worlds) grid.appendChild(this._card(w));
  }

  _header() {
    const head = document.createElement('div');
    head.className = 'gallery-head';

    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    tabs.setAttribute('role', 'tablist');
    for (const [key, label] of [['top', 'Top'], ['new', 'New']]) {
      const b = document.createElement('button');
      b.className = 'tab' + (this.sort === key ? ' tab-active' : '');
      b.textContent = label;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(this.sort === key));
      b.onclick = () => { if (this.sort !== key) { this.sort = key; this.show(); } };
      tabs.appendChild(b);
    }
    head.appendChild(tabs);
    return head;
  }

  _card(world) {
    const card = document.createElement('article');
    card.className = 'card';
    card.setAttribute('role', 'listitem');

    const canvas = document.createElement('canvas');
    canvas.className = 'card-canvas';
    canvas.width = 360;
    canvas.height = 220;
    // Decorative preview; the keyboard-reachable title is the accessible control.
    canvas.setAttribute('aria-hidden', 'true');
    const open = () => this.router.go(`/world/${world.id}`);
    canvas.onclick = open;
    card.appendChild(canvas);

    const sim = new ParticleSim(canvas, previewState(world), { preview: true });
    sim.ctx.fillStyle = '#060a12';
    sim.ctx.fillRect(0, 0, canvas.width, canvas.height);
    const preview = { sim, canvas, world, card };
    card._preview = preview; // O(1) lookup from an IntersectionObserver entry
    this._previews.push(preview);
    this._observer.observe(card);

    const body = document.createElement('div');
    body.className = 'card-body';

    const title = document.createElement('h3');
    title.className = 'card-title';
    title.textContent = world.title; // textContent: never inject author/title as HTML
    title.tabIndex = 0;
    title.setAttribute('role', 'link');
    title.onclick = open;
    title.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { open(); e.preventDefault(); } };
    body.appendChild(title);

    const meta = document.createElement('div');
    meta.className = 'card-meta';
    const author = document.createElement('span');
    author.className = 'card-author';
    author.textContent = 'by ' + world.author;
    meta.appendChild(author);

    const vote = document.createElement('button');
    vote.className = 'vote-btn';
    const count = document.createElement('span');
    count.className = 'vote-count';
    count.textContent = String(world.votes);
    vote.textContent = '▲ ';
    vote.appendChild(count);
    vote.setAttribute('aria-label', `Upvote ${world.title}, currently ${world.votes} votes`);
    vote.onclick = (e) => { e.stopPropagation(); this._vote(world, vote, count); };
    meta.appendChild(vote);

    body.appendChild(meta);
    card.appendChild(body);
    return card;
  }

  async _vote(world, btn, countEl) {
    if (btn.disabled) return;
    // Optimistic: bump locally and lock the button, reconcile from the response.
    btn.disabled = true;
    btn.classList.add('voted');
    const optimistic = world.votes + 1;
    countEl.textContent = String(optimistic);
    try {
      const res = await this.api.upvote(world.id);
      world.votes = res.votes;
      countEl.textContent = String(res.votes);
    } catch (err) {
      // Roll back the optimistic bump and re-enable.
      countEl.textContent = String(world.votes);
      btn.disabled = false;
      btn.classList.remove('voted');
      this.onError(err.message);
    }
  }

  _onIntersect(entries) {
    for (const entry of entries) {
      const preview = entry.target._preview;
      if (!preview) continue;
      if (entry.isIntersecting) scheduler.add(preview);
      else scheduler.remove(preview);
    }
  }

  destroy() {
    for (const p of this._previews) { scheduler.remove(p); this._observer.unobserve(p.card); }
    this._previews = [];
  }
}
