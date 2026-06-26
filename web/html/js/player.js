// Player view: full-screen sim of one world with an editable matrix, parameter
// sliders, pointer spray/stir, and fork-and-save. Editing is local until saved;
// "Save as new world" POSTs the current state (client-side fork, no parent link).

import { ParticleSim } from './sim.js';
import { MatrixEditor } from './matrixEditor.js';
import { validateState, BOUNDS } from './validateState.js';

const SLIDERS = [
  { key: 'n', label: 'Particles', min: 100, max: 2000, step: 10, fmt: (v) => String(v) },
  { key: 'rMax', label: 'Radius', min: 0.02, max: 0.5, step: 0.005, fmt: (v) => v.toFixed(3) },
  { key: 'force', label: 'Force', min: 0, max: 5, step: 0.05, fmt: (v) => v.toFixed(2) },
  { key: 'friction', label: 'Friction', min: 0, max: 1, step: 0.01, fmt: (v) => v.toFixed(2) },
  { key: 'speed', label: 'Speed', min: 1, max: 4, step: 1, fmt: (v) => v + '×', sim: 'speed' },
];

export class Player {
  constructor(root, { api, router, onError, onToast }) {
    this.root = root;
    this.api = api;
    this.router = router;
    this.onError = onError;
    this.onToast = onToast;
    this._resize = () => this._fit();
  }

  async show(id) {
    this.destroy();
    this.root.innerHTML = '<p class="muted player-loading">Summoning world…</p>';
    let world;
    try {
      world = await this.api.getWorld(id);
    } catch (err) {
      this.onError(err.message);
      this.root.innerHTML = '';
      const back = document.createElement('button');
      back.className = 'btn';
      back.textContent = '← Back to gallery';
      back.onclick = () => this.router.go('/');
      this.root.appendChild(back);
      return;
    }
    this.world = world;
    this._render(world);
  }

  _render(world) {
    this.root.innerHTML = '';
    const layout = document.createElement('div');
    layout.className = 'player';

    // --- Stage (canvas) ---
    const stage = document.createElement('div');
    stage.className = 'stage';
    const canvas = document.createElement('canvas');
    canvas.className = 'stage-canvas';
    stage.appendChild(canvas);
    layout.appendChild(stage);
    this.canvas = canvas;
    this.stage = stage;

    this.sim = new ParticleSim(canvas, world.state, {});
    this._wirePointer(canvas);

    // --- Side panel ---
    const panel = document.createElement('aside');
    panel.className = 'panel';

    const top = document.createElement('div');
    top.className = 'panel-top';
    const back = document.createElement('button');
    back.className = 'icon-btn';
    back.textContent = '← Gallery';
    back.onclick = () => this.router.go('/');
    top.appendChild(back);
    panel.appendChild(top);

    const h = document.createElement('h2');
    h.className = 'panel-title';
    h.textContent = world.title;
    panel.appendChild(h);
    const by = document.createElement('p');
    by.className = 'panel-sub';
    by.textContent = 'by ' + world.author;
    panel.appendChild(by);

    // Matrix editor.
    const mLabel = document.createElement('h3');
    mLabel.className = 'panel-section';
    mLabel.textContent = 'Attraction matrix';
    panel.appendChild(mLabel);
    const mWrap = document.createElement('div');
    panel.appendChild(mWrap);
    this.matrixEditor = new MatrixEditor(mWrap, this.sim.state.matrix, this.sim.colours, (i, j, v) => {
      this.sim.setMatrixCell(i, j, v);
    });

    // Sliders.
    const sLabel = document.createElement('h3');
    sLabel.className = 'panel-section';
    sLabel.textContent = 'Parameters';
    panel.appendChild(sLabel);
    for (const def of SLIDERS) panel.appendChild(this._slider(def));

    // Actions.
    const actions = document.createElement('div');
    actions.className = 'panel-actions';

    const saveBtn = document.createElement('button');
    saveBtn.className = 'btn btn-primary';
    saveBtn.textContent = 'Save as new world';
    saveBtn.onclick = () => this._openSave();
    actions.appendChild(saveBtn);

    const linkBtn = document.createElement('button');
    linkBtn.className = 'btn';
    linkBtn.textContent = 'Copy link';
    linkBtn.onclick = () => this._copyLink();
    actions.appendChild(linkBtn);

    panel.appendChild(actions);
    layout.appendChild(panel);
    this.root.appendChild(layout);

    this._fit();
    window.addEventListener('resize', this._resize);
    this.sim.start();
  }

  _slider(def) {
    const wrap = document.createElement('label');
    wrap.className = 'slider';
    const head = document.createElement('span');
    head.className = 'slider-head';
    const name = document.createElement('span');
    name.textContent = def.label;
    const val = document.createElement('span');
    val.className = 'slider-val';
    const current = def.sim === 'speed' ? this.sim.speed : this.sim.state[def.key];
    val.textContent = def.fmt(current);
    head.append(name, val);

    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(def.min);
    input.max = String(def.max);
    input.step = String(def.step);
    input.value = String(current);
    input.setAttribute('aria-label', def.label);
    input.oninput = () => {
      const v = parseFloat(input.value);
      val.textContent = def.fmt(v);
      if (def.sim === 'speed') this.sim.speed = v;
      else this.sim.setParam(def.key, def.key === 'n' ? Math.round(v) : v);
    };
    wrap.append(head, input);
    return wrap;
  }

  _wirePointer(canvas) {
    let down = false;
    const toNorm = (e) => {
      const r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    };
    canvas.addEventListener('pointerdown', (e) => {
      down = true;
      canvas.setPointerCapture(e.pointerId);
      const [nx, ny] = toNorm(e);
      // Plain click sprays outward; holding shift stirs (tangential swirl).
      this.sim.poke(nx, ny, e.shiftKey ? 'stir' : 'spray', 1.2);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!down) return;
      const [nx, ny] = toNorm(e);
      this.sim.poke(nx, ny, e.shiftKey ? 'stir' : 'spray', 0.6);
    });
    canvas.addEventListener('pointerup', () => { down = false; });
    canvas.addEventListener('pointercancel', () => { down = false; });
  }

  _fit() {
    if (!this.canvas || !this.stage) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.stage.clientWidth;
    const h = this.stage.clientHeight;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
  }

  _copyLink() {
    const url = `${location.origin}${location.pathname}#/world/${this.world.id}`;
    const done = () => this.onToast('Link copied to clipboard');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(() => this._fallbackCopy(url, done));
    } else {
      this._fallbackCopy(url, done);
    }
  }

  _fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch { this.onError('Could not copy link.'); }
    document.body.removeChild(ta);
  }

  // --- Fork & save modal ---
  _openSave() {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Save as new world');

    const modal = document.createElement('form');
    modal.className = 'modal';

    const mh = document.createElement('h3');
    mh.textContent = 'Save as new world';
    modal.appendChild(mh);
    const note = document.createElement('p');
    note.className = 'muted modal-note';
    note.textContent = 'Forks the current matrix and parameters into a fresh entry.';
    modal.appendChild(note);

    const titleField = this._field('Title', 'text', this.world.title + ' (fork)', 80);
    const authorField = this._field('Author', 'text', '', 40);
    authorField.input.placeholder = 'your name';
    modal.append(titleField.wrap, authorField.wrap);

    const err = document.createElement('p');
    err.className = 'modal-error';
    modal.appendChild(err);

    const row = document.createElement('div');
    row.className = 'modal-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn';
    cancel.textContent = 'Cancel';
    cancel.onclick = () => close();
    const save = document.createElement('button');
    save.type = 'submit';
    save.className = 'btn btn-primary';
    save.textContent = 'Save world';
    row.append(cancel, save);
    modal.appendChild(row);

    overlay.appendChild(modal);
    this.root.appendChild(overlay);
    titleField.input.focus();

    const onKeydown = (e) => { if (e.key === 'Escape') close(); };
    const close = () => {
      if (overlay.parentNode) overlay.remove();
      document.removeEventListener('keydown', onKeydown);
    };
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', onKeydown);

    modal.onsubmit = async (e) => {
      e.preventDefault();
      err.textContent = '';
      const title = titleField.input.value.trim();
      const author = authorField.input.value.trim();
      if (title.length < 1 || title.length > 80) { err.textContent = 'Title must be 1 to 80 characters.'; return; }
      if (author.length < 1 || author.length > 40) { err.textContent = 'Author must be 1 to 40 characters.'; return; }

      // Build a clean state object with only contract keys, snapshotting live params.
      const s = this.sim.state;
      const state = {
        v: 1, K: s.K, n: s.n, rMax: s.rMax, force: s.force,
        beta: s.beta, friction: s.friction, dt: s.dt,
        matrix: s.matrix.map((r) => r.slice()),
      };
      const check = validateState(state);
      if (!check.ok) { err.textContent = 'Invalid state: ' + check.detail; return; }

      save.disabled = true;
      save.textContent = 'Saving…';
      try {
        const created = await this.api.createWorld({ title, author, state });
        close();
        this.onToast(`Saved "${created.title}"`);
        this.router.go('/'); // gallery shows the new entry (New tab)
      } catch (apiErr) {
        save.disabled = false;
        save.textContent = 'Save world';
        err.textContent = apiErr.message + (apiErr.detail ? ` (${apiErr.detail})` : '');
      }
    };
  }

  _field(label, type, value, maxlen) {
    const wrap = document.createElement('label');
    wrap.className = 'field';
    const span = document.createElement('span');
    span.textContent = label;
    const input = document.createElement('input');
    input.type = type;
    input.value = value;
    input.maxLength = maxlen;
    wrap.append(span, input);
    return { wrap, input };
  }

  destroy() {
    if (this.sim) this.sim.stop();
    window.removeEventListener('resize', this._resize);
    this.sim = null;
  }
}

export { BOUNDS };
