// Minimal hash router. Routes:
//   #/            gallery
//   #/world/:id   player for an existing world
// Listeners receive a parsed route object.

function parse() {
  const hash = location.hash.replace(/^#/, '') || '/';
  const parts = hash.split('/').filter(Boolean);
  if (parts[0] === 'world' && parts[1]) {
    return { name: 'player', id: parseInt(parts[1], 10) };
  }
  return { name: 'gallery' };
}

export class Router {
  constructor() {
    this._handlers = [];
    window.addEventListener('hashchange', () => this._emit());
  }

  onChange(fn) { this._handlers.push(fn); }

  _emit() {
    const route = parse();
    for (const h of this._handlers) h(route);
  }

  start() { this._emit(); }

  go(path) {
    if (location.hash === '#' + path) this._emit();
    else location.hash = path;
  }

  current() { return parse(); }
}
