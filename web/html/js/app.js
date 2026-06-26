// App entry: wires the router to the gallery and player views and owns the two
// global feedback surfaces (an error banner and a transient toast) so no fetch
// failure is ever silent.

import { api } from './api.js';
import { Router } from './router.js';
import { Gallery } from './gallery.js';
import { Player } from './player.js';

const view = document.getElementById('view');
const banner = document.getElementById('banner');
const toast = document.getElementById('toast');

let bannerTimer = null;
function showError(message) {
  banner.textContent = message;
  banner.classList.add('show');
  if (bannerTimer) clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => banner.classList.remove('show'), 6000);
}

let toastTimer = null;
function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}

banner.addEventListener('click', () => banner.classList.remove('show'));

const router = new Router();
const ctx = { api, router, onError: showError, onToast: showToast };
const gallery = new Gallery(view, ctx);
const player = new Player(view, ctx);

let activeView = null;
function deactivate() {
  if (activeView && activeView.destroy) activeView.destroy();
}

router.onChange((route) => {
  // Tearing down the outgoing view stops its RAF loops and observers.
  deactivate();
  if (route.name === 'player' && Number.isInteger(route.id) && route.id > 0) {
    activeView = player;
    player.show(route.id);
  } else {
    activeView = gallery;
    gallery.show();
  }
  document.body.dataset.route = route.name;
});

router.start();
