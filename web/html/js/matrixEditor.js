// Colour-coded KxK matrix editor. Each cell shows matrix[i][j] in [-1,1]:
// blue = repulsion (negative), warm = attraction (positive). Click or drag
// vertically on a cell to set its value; reports changes via onChange(i, j, v).

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Diverging blue->dark->amber scale so sign and magnitude read at a glance.
function cellColour(v) {
  const a = Math.min(1, Math.abs(v));
  if (v < 0) return `hsl(205 80% ${18 + a * 34}%)`;
  return `hsl(35 90% ${14 + a * 40}%)`;
}

export class MatrixEditor {
  constructor(root, matrix, colours, onChange) {
    this.root = root;
    this.matrix = matrix;
    this.colours = colours;
    this.onChange = onChange;
    this.K = matrix.length;
    this._drag = null;
    this._build();
  }

  _build() {
    const K = this.K;
    this.root.innerHTML = '';
    const grid = document.createElement('div');
    grid.className = 'matrix-grid';
    grid.style.gridTemplateColumns = `auto repeat(${K}, 1fr)`;

    // Corner spacer.
    grid.appendChild(this._swatch(null, 'matrix-corner'));
    // Column headers (species j, the "felt" species).
    for (let j = 0; j < K; j++) grid.appendChild(this._swatch(j, 'matrix-head'));

    this.cells = [];
    for (let i = 0; i < K; i++) {
      grid.appendChild(this._swatch(i, 'matrix-head matrix-head-row'));
      this.cells[i] = [];
      for (let j = 0; j < K; j++) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'matrix-cell';
        cell.setAttribute('aria-label', `Species ${i + 1} toward species ${j + 1}`);
        this._paint(cell, this.matrix[i][j]);
        this._wire(cell, i, j);
        grid.appendChild(cell);
        this.cells[i][j] = cell;
      }
    }
    this.root.appendChild(grid);
  }

  _swatch(idx, cls) {
    const el = document.createElement('div');
    el.className = cls;
    if (idx !== null) {
      const dot = document.createElement('span');
      dot.className = 'matrix-dot';
      dot.style.background = this.colours[idx];
      el.appendChild(dot);
    }
    return el;
  }

  _paint(cell, v) {
    cell.style.background = cellColour(v);
    cell.textContent = v.toFixed(1);
    cell.style.color = Math.abs(v) > 0.55 ? '#06101a' : 'rgba(220,235,255,0.85)';
  }

  _set(i, j, v) {
    const nv = clamp(Math.round(v * 10) / 10, -1, 1);
    this.matrix[i][j] = nv;
    this._paint(this.cells[i][j], nv);
    this.onChange(i, j, nv);
  }

  _wire(cell, i, j) {
    // Pointer drag: vertical movement scrubs the value (up = more attractive).
    cell.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      cell.setPointerCapture(e.pointerId);
      this._drag = { i, j, startY: e.clientY, startV: this.matrix[i][j] };
    });
    cell.addEventListener('pointermove', (e) => {
      if (!this._drag || this._drag.i !== i || this._drag.j !== j) return;
      const dv = (this._drag.startY - e.clientY) / 80; // 80px ~ full -1..1 sweep
      this._set(i, j, this._drag.startV + dv * 2);
    });
    const endDrag = () => { this._drag = null; };
    cell.addEventListener('pointerup', endDrag);
    cell.addEventListener('pointercancel', endDrag);
    cell.addEventListener('lostpointercapture', endDrag);
    // Keyboard: arrows nudge by 0.1 for accessibility.
    cell.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp') { this._set(i, j, this.matrix[i][j] + 0.1); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { this._set(i, j, this.matrix[i][j] - 0.1); e.preventDefault(); }
    });
  }

  // Swap in a different matrix (e.g. after loading another world).
  update(matrix, colours) {
    this.matrix = matrix;
    this.colours = colours;
    this.K = matrix.length;
    this._build();
  }
}
