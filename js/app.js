// Démarrage, navigation et coquille de l'application (barre latérale sur PC, barre d'onglets sur téléphone).

import { state, onChange, inboxItems, dueItems, updateBadge } from './store.js';
import { $, icon, toast, timeAgo, spinner } from './ui.js';
import { initSync } from './sync.js';
import { msHandleRedirect } from './outlook.js';
import { handleImportLink } from './transfer.js';
import { autoVeille } from './veille.js';
import { openAddSheet } from './views/addSheet.js';
import * as home from './views/home.js';
import * as inbox from './views/inbox.js';
import * as pipeline from './views/pipeline.js';
import * as settings from './views/settings.js';

const ROUTES = {
  '': { view: home, nav: 'home', title: 'Accueil' },
  tri: { view: inbox, nav: 'inbox', title: 'À trier' },
  pipeline: { view: pipeline, nav: 'pipeline', title: 'Pipeline' },
  reglages: { view: settings, nav: 'settings', title: 'Réglages' },
};

const NAV = [
  { id: 'home', label: 'Accueil', icon: 'home', href: '#/' },
  { id: 'inbox', label: 'À trier', icon: 'tray', href: '#/tri' },
  { id: 'pipeline', label: 'Pipeline', icon: 'columns', href: '#/pipeline' },
  { id: 'settings', label: 'Réglages', icon: 'sliders', href: '#/reglages' },
];

let current = null;

function parseRoute() {
  const [path = '', ...params] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  return { path, params };
}

function syncLine() {
  if (state.veille.running) return `${spinner()}Veille en cours…`;
  if (!state.settings.ghToken) return '';
  if (state.sync.status === 'syncing') return `${spinner()}Synchronisation…`;
  if (state.sync.status === 'error') return `<span class="status-dot err"></span>Synchronisation en échec`;
  return `${icon('cloud')}Synchronisé ${timeAgo(state.settings.lastSync)}`;
}

function renderNav(active) {
  const counts = { inbox: inboxItems().length, home: dueItems().length };
  $('#sidebar').innerHTML = `
    <a class="brand" href="#/"><img src="icons/icon.svg" alt="" width="30" height="30"><span>Prospects</span></a>
    <button type="button" class="btn btn-primary btn-block sidebar-cta" data-act="add">${icon('plus')}Nouvelle piste</button>
    <nav class="nav">
      ${NAV.map(n => `<a class="nav-item ${n.id === active ? 'on' : ''}" href="${n.href}">${icon(n.icon)}<span>${n.label}</span>${counts[n.id] ? `<span class="count">${counts[n.id]}</span>` : ''}</a>`).join('')}
    </nav>
    <div class="sidebar-foot" data-sync-line>${syncLine()}</div>`;

  const tab = n => `<a class="tab ${n.id === active ? 'on' : ''}" href="${n.href}">${icon(n.icon)}<span>${n.label}</span>${counts[n.id] ? `<b class="badge">${counts[n.id]}</b>` : ''}</a>`;
  $('#tabbar').innerHTML = `
    ${tab(NAV[0])}${tab(NAV[1])}
    <button type="button" class="tab tab-cam" data-act="add" aria-label="Nouvelle piste"><span class="cam">${icon('plus')}</span></button>
    ${tab(NAV[2])}${tab(NAV[3])}`;
}

function render({ keepScroll = false } = {}) {
  const { path, params } = parseRoute();
  const route = ROUTES[path] || ROUTES[''];
  const changed = current?.route !== route || current?.params.join('/') !== params.join('/');
  const y = window.scrollY;
  renderNav(route.nav);
  const main = $('#main');
  const page = document.createElement('div');
  // Un simple rafraîchissement (donnée modifiée) ne rejoue pas l'animation d'entrée de la page.
  page.className = `page page-${route.nav}${keepScroll && !changed ? ' still' : ''}`;
  main.replaceChildren(page);
  route.view.render(page, params);
  current = { route, params, page };
  document.title = route === ROUTES[''] ? 'Prospects' : `${route.title} · Prospects`;
  if (keepScroll && !changed) window.scrollTo(0, y); else window.scrollTo(0, 0);
}

function onStore(what, detail) {
  if (what === 'sync' || what === 'settings' || what === 'veille') {
    const line = document.querySelector('[data-sync-line]');
    if (line) line.innerHTML = syncLine();
  }
  if (!current) return;
  const view = current.route.view;
  if (!view.deps?.includes(what)) {
    if (what === 'prospects') renderNav(current.route.nav);
    return;
  }
  if (view.onStoreChange?.(what, detail, current.page, current.params)) {
    if (what === 'prospects') renderNav(current.route.nav);
    return;
  }
  // Une recherche en cours de saisie ne doit pas perdre le focus.
  const focused = document.activeElement;
  if (focused?.matches?.('[data-search]') && current.page.contains(focused)) { renderNav(current.route.nav); return; }
  render({ keepScroll: true });
}

async function boot() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('Service worker', err));
  }

  // Retour de la connexion Microsoft.
  try {
    const res = await msHandleRedirect();
    if (res.handled) toast('Connecté à Outlook', { type: 'success' });
  } catch (err) {
    toast(err.message, { type: 'error', duration: 7000 });
  }

  document.addEventListener('click', e => {
    if (!e.target.closest('#sidebar, #tabbar')) return;
    if (e.target.closest('[data-act]')?.dataset.act === 'add') openAddSheet();
  });

  window.addEventListener('hashchange', () => {
    if (location.hash.startsWith('#import=')) { handleImportLink().then(() => render()); return; }
    render();
  });
  onChange(onStore);

  const importing = location.hash.startsWith('#import=');
  render();
  if (importing) await handleImportLink();

  updateBadge();
  initSync();
  // La veille part après la première synchronisation, pour ne pas relire ce qu'un autre appareil a déjà trié.
  setTimeout(autoVeille, state.settings.ghToken ? 6000 : 1500);
  setInterval(() => { const l = document.querySelector('[data-sync-line]'); if (l) l.innerHTML = syncLine(); }, 60000);

  // Outils de diagnostic dans la console.
  window.psp = { state, render };
}

boot();
