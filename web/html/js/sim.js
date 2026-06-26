// Particle Life engine. Renders a worldStateShape (see API contract) onto a
// <canvas> at ~60fps using a uniform spatial grid for neighbour queries.
//
// Force model (matches the contract verbatim):
//   r = distance / rMax, in [0,1]. Beyond rMax there is no interaction.
//   r < beta            -> universal repulsion ramping from -1 (at r=0) to 0 (at r=beta).
//   beta <= r <= 1      -> matrix attraction with a triangular falloff peaking at (beta+1)/2.
// World wraps toroidally on both axes; positions are normalised [0,1).

const TAU = Math.PI * 2;

// Triangular attraction profile for the attractive band [beta, 1].
function attractionFalloff(r, beta) {
  const peak = (beta + 1) / 2;
  if (r < peak) return (r - beta) / (peak - beta);
  return (1 - r) / (1 - peak);
}

export class ParticleSim {
  // opts: { canvas, state, preview }. preview=true drops trail cost slightly and
  // skips pointer interaction wiring (the caller decides; sim itself stays passive).
  constructor(canvas, state, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.preview = !!opts.preview;
    this.speed = 1; // wall-clock substep multiplier driven by the speed slider
    this.running = false;
    this._raf = null;
    this._lastT = 0;
    this._acc = 0;
    this.setState(state);
  }

  // Replace the whole world. Re-seeds particle positions/velocities.
  setState(state) {
    this.state = {
      v: 1,
      K: state.K,
      n: state.n,
      rMax: state.rMax,
      force: state.force,
      beta: state.beta,
      friction: state.friction,
      dt: state.dt,
      // Deep copy the matrix so editing one sim never mutates a shared world object.
      matrix: state.matrix.map((row) => row.slice()),
    };
    this._allocate();
    this._seed();
  }

  // Hot-update a single scalar without reseeding particles (slider drags).
  setParam(key, value) {
    if (key === 'n') {
      this.state.n = value;
      this._allocate();
      this._seed();
      return;
    }
    this.state[key] = value;
  }

  setMatrixCell(i, j, value) {
    this.state.matrix[i][j] = value;
  }

  _allocate() {
    const n = this.state.n;
    this.px = new Float32Array(n);
    this.py = new Float32Array(n);
    this.vx = new Float32Array(n);
    this.vy = new Float32Array(n);
    this.species = new Uint8Array(n);
    // Precompute per-species colours: HSL hue = i/K*360, bioluminescent (high sat/light).
    this.colours = [];
    for (let i = 0; i < this.state.K; i++) {
      const hue = Math.round((i / this.state.K) * 360);
      this.colours.push(`hsl(${hue} 90% 62%)`);
    }
    // Spatial grid: cell size = rMax so a particle only inspects its cell + 8 neighbours.
    this._buildGrid();
  }

  // Cell size must be >= rMax so the 3x3 toroidal scan covers the interaction
  // radius; floor(1/rMax) guarantees that. When rMax > 1/3 the grid would have
  // fewer than 3 cells per axis, where the wrapped 3x3 scan double-counts cells,
  // so we fall back to a single-bucket all-pairs scan (gridDim 1) for those
  // wide-radius worlds. Returns the grid dimension implied by the current rMax.
  _desiredGridDim() {
    const dim = Math.floor(1 / this.state.rMax);
    return dim < 3 ? 1 : dim;
  }

  _buildGrid() {
    this.gridDim = this._desiredGridDim();
    this.allPairs = this.gridDim < 3;
    this.cellHeads = new Int32Array(this.gridDim * this.gridDim).fill(-1);
    this.cellNext = new Int32Array(this.state.n).fill(-1);
  }

  _seed() {
    const { n, K } = this.state;
    const per = n / K;
    for (let i = 0; i < n; i++) {
      this.px[i] = Math.random();
      this.py[i] = Math.random();
      this.vx[i] = 0;
      this.vy[i] = 0;
      // Species i = floor(index / (n/K)), clamped for the final partial bucket.
      this.species[i] = Math.min(K - 1, Math.floor(i / per));
    }
  }

  _rebuildGrid() {
    if (this.gridDim !== this._desiredGridDim()) this._buildGrid();
    this.cellHeads.fill(-1);
    const dim = this.gridDim;
    for (let i = 0; i < this.state.n; i++) {
      let cx = (this.px[i] * dim) | 0;
      let cy = (this.py[i] * dim) | 0;
      if (cx >= dim) cx = dim - 1;
      if (cy >= dim) cy = dim - 1;
      const c = cy * dim + cx;
      this.cellNext[i] = this.cellHeads[c];
      this.cellHeads[c] = i;
    }
  }

  step() {
    const s = this.state;
    const { rMax, beta, force, friction, dt, n, matrix } = s;
    const dim = this.gridDim;
    this._rebuildGrid();

    const px = this.px, py = this.py, vx = this.vx, vy = this.vy, sp = this.species;

    const rMax2 = rMax * rMax;
    // The pair-force maths is inlined in both scan paths below rather than
    // extracted to a helper: it runs millions of times per frame, so a per-pair
    // function call or closure allocation would dominate the hot loop.
    for (let i = 0; i < n; i++) {
      let fx = 0, fy = 0;
      const xi = px[i], yi = py[i], si = sp[i];

      if (this.allPairs) {
        // Wide-radius world: every other particle is a candidate, scanned once.
        for (let j = 0; j < n; j++) {
          if (j === i) continue;
          let ddx = px[j] - xi;
          let ddy = py[j] - yi;
          if (ddx > 0.5) ddx -= 1; else if (ddx < -0.5) ddx += 1;
          if (ddy > 0.5) ddy -= 1; else if (ddy < -0.5) ddy += 1;
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 > 0 && d2 < rMax2) {
            const d = Math.sqrt(d2);
            const r = d / rMax;
            const f = r < beta ? r / beta - 1 : matrix[si][sp[j]] * attractionFalloff(r, beta);
            const inv = f / d;
            fx += ddx * inv;
            fy += ddy * inv;
          }
        }
      } else {
        const ci = (xi * dim) | 0, cj = (yi * dim) | 0;
        const cxi = ci >= dim ? dim - 1 : ci;
        const cyi = cj >= dim ? dim - 1 : cj;
        // Scan the 3x3 block of cells around i, wrapping toroidally.
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const gx = (cxi + dx + dim) % dim;
            const gy = (cyi + dy + dim) % dim;
            let j = this.cellHeads[gy * dim + gx];
            while (j !== -1) {
              if (j !== i) {
                let ddx = px[j] - xi;
                let ddy = py[j] - yi;
                if (ddx > 0.5) ddx -= 1; else if (ddx < -0.5) ddx += 1;
                if (ddy > 0.5) ddy -= 1; else if (ddy < -0.5) ddy += 1;
                const d2 = ddx * ddx + ddy * ddy;
                if (d2 > 0 && d2 < rMax2) {
                  const d = Math.sqrt(d2);
                  const r = d / rMax;
                  const f = r < beta ? r / beta - 1 : matrix[si][sp[j]] * attractionFalloff(r, beta);
                  const inv = f / d;
                  fx += ddx * inv;
                  fy += ddy * inv;
                }
              }
              j = this.cellNext[j];
            }
          }
        }
      }

      vx[i] = (vx[i] + fx * force * rMax * dt) * friction;
      vy[i] = (vy[i] + fy * force * rMax * dt) * friction;
    }

    // Integrate positions with toroidal wrap.
    for (let i = 0; i < n; i++) {
      let x = px[i] + vx[i] * dt;
      let y = py[i] + vy[i] * dt;
      x -= Math.floor(x);
      y -= Math.floor(y);
      px[i] = x;
      py[i] = y;
    }
  }

  // Spray a radial impulse at normalised (nx, ny): used by pointer interaction.
  // mode 'spray' pushes outward, 'stir' adds tangential swirl.
  poke(nx, ny, mode = 'spray', strength = 1) {
    const reach = this.state.rMax * 2.5;
    const n = this.state.n;
    for (let i = 0; i < n; i++) {
      let ddx = this.px[i] - nx;
      let ddy = this.py[i] - ny;
      if (ddx > 0.5) ddx -= 1; else if (ddx < -0.5) ddx += 1;
      if (ddy > 0.5) ddy -= 1; else if (ddy < -0.5) ddy += 1;
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 < reach * reach && d2 > 0) {
        const d = Math.sqrt(d2);
        const fall = (1 - d / reach) * strength * 0.4;
        if (mode === 'stir') {
          this.vx[i] += -ddy / d * fall;
          this.vy[i] += ddx / d * fall;
        } else {
          this.vx[i] += ddx / d * fall;
          this.vy[i] += ddy / d * fall;
        }
      }
    }
  }

  // Draw one frame. Fades the previous frame for trails, then additive glow dots.
  render() {
    const ctx = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    // Trail fade: paint a translucent dark rect rather than clearing.
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = this.preview ? 'rgba(6,10,18,0.30)' : 'rgba(6,10,18,0.18)';
    ctx.fillRect(0, 0, W, H);

    ctx.globalCompositeOperation = 'lighter';
    const n = this.state.n;
    const radius = this.preview ? 1.2 : Math.max(1.4, W / 480);
    const px = this.px, py = this.py, sp = this.species;
    const colours = this.colours;
    // Batch by species to minimise fillStyle churn.
    for (let k = 0; k < this.state.K; k++) {
      ctx.fillStyle = colours[k];
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        if (sp[i] !== k) continue;
        const x = px[i] * W, y = py[i] * H;
        ctx.moveTo(x + radius, y);
        ctx.arc(x, y, radius, 0, TAU);
      }
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  _frame(t) {
    if (!this.running) return;
    const now = t / 1000;
    if (!this._lastT) this._lastT = now;
    let elapsed = now - this._lastT;
    this._lastT = now;
    // Clamp the first frame after the tab returns from the background so we
    // don't burst-simulate a huge backlog.
    if (elapsed > 0.1) elapsed = 0.1;
    // Advance physics at a fixed 60 steps/second scaled by the speed multiplier,
    // so the simulation runs at the same rate on any display refresh rate.
    this._acc += elapsed * 60 * this.speed;
    let steps = Math.floor(this._acc);
    this._acc -= steps;
    if (steps > 5) steps = 5; // cap work per frame to avoid a spiral of death
    for (let s = 0; s < steps; s++) this.step();
    this.render();
    this._raf = requestAnimationFrame((tt) => this._frame(tt));
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._lastT = 0;
    this._acc = 0;
    // Prime the canvas with the dark backdrop so the first fade has something to eat.
    this.ctx.fillStyle = '#060a12';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this._raf = requestAnimationFrame((t) => this._frame(t));
  }

  stop() {
    this.running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
  }
}
