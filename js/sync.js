// Synchronisation PC ↔ téléphone via un Gist GitHub secret « prospects-swaypoint.json » :
// pistes (avec leur historique), offres déjà vues et description de l'offre.

import { state, saveSettings, replaceSynced, emit, setSyncHook } from './store.js';
import { debounce } from './ui.js';
import { STATUTS } from './fields.js';

const FILE = 'prospects-swaypoint.json';
const API = 'https://api.github.com';
const DAY = 86400000;
const KEEP_TOMBSTONES = 180; // jours pendant lesquels une suppression reste propagée
const KEEP_SEEN = 400;       // jours pendant lesquels une offre écartée reste mémorisée

function setStatus(status, message = '') {
  state.sync = { status, message };
  emit('sync');
}

async function gh(path, { method = 'GET', body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${state.settings.ghToken}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) throw new Error('Jeton GitHub refusé : vérifiez-le dans Réglages.');
  if (res.status === 404) throw Object.assign(new Error('Gist introuvable.'), { notFound: true });
  if (res.status === 403 || res.status === 429) throw new Error('GitHub limite temporairement les envois, nouvel essai dans quelques minutes.');
  if (!res.ok) throw new Error(`GitHub : erreur ${res.status}`);
  return res.status === 204 ? null : res.json();
}

async function readGist(gist) {
  const file = gist.files?.[FILE];
  if (!file) return null;
  const content = file.truncated ? await (await fetch(file.raw_url)).text() : file.content;
  return JSON.parse(content || '{}');
}

async function findGist() {
  for (let page = 1; page <= 10; page++) {
    const list = await gh(`/gists?per_page=100&page=${page}`);
    const hit = list.find(g => g.files?.[FILE]);
    if (hit) return hit.id;
    if (list.length < 100) break;
  }
  return null;
}

/* ---------- Fusion ---------- */

const rank = p => (p.status === 'tri' ? -1 : STATUTS.findIndex(s => s.id === p.status));

export function mergeProspects(local, remote) {
  const byId = new Map();
  for (const p of remote || []) byId.set(p.id, p);
  for (const p of local) {
    const r = byId.get(p.id);
    if (!r || (p.updatedAt || 0) > (r.updatedAt || 0)) byId.set(p.id, p);
  }
  // La même offre trouvée séparément sur deux appareils : on garde la fiche la plus avancée.
  const byKey = new Map();
  for (const p of byId.values()) {
    if (p.deleted || !p.key) continue;
    const other = byKey.get(p.key);
    if (!other) { byKey.set(p.key, p); continue; }
    const keep = rank(p) > rank(other) || (rank(p) === rank(other) && (p.createdAt || 0) < (other.createdAt || 0)) ? p : other;
    const drop = keep === p ? other : p;
    byKey.set(p.key, keep);
    byId.set(drop.id, { id: drop.id, key: drop.key, deleted: true, updatedAt: Date.now() });
  }
  return [...byId.values()].filter(p => !p.deleted || Date.now() - (p.updatedAt || 0) < KEEP_TOMBSTONES * DAY);
}

function mergeSeen(local, remote) {
  const out = { ...(remote || {}) };
  for (const [k, t] of Object.entries(local)) if (!out[k] || t > out[k]) out[k] = t;
  for (const [k, t] of Object.entries(out)) if (Date.now() - t > KEEP_SEEN * DAY) delete out[k];
  return out;
}

const fingerprint = d => JSON.stringify({
  p: (d?.prospects || []).map(p => [p.id, p.updatedAt || 0]).sort(),
  s: Object.keys(d?.seen || {}).length,
  o: d?.profil?.profilUpdatedAt || 0,
  m: d?.lastMailAt || '',
});

/* ---------- Synchronisation complète ---------- */

let running = null;
let again = false;

export function syncNow() {
  if (!state.settings.ghToken) return Promise.resolve(false);
  if (running) { again = true; return running; }
  running = (async () => {
    setStatus('syncing');
    try {
      let gistId = state.settings.gistId;
      if (!gistId) gistId = await findGist();
      let remote = null;
      if (gistId) {
        try {
          remote = await readGist(await gh(`/gists/${gistId}`));
        } catch (err) {
          if (!err.notFound) throw err;
          gistId = await findGist();
          remote = gistId ? await readGist(await gh(`/gists/${gistId}`)) : null;
        }
      }

      const s = state.settings;
      const localProfil = { profil: s.profil, userName: s.userName, profilUpdatedAt: s.profilUpdatedAt || 0 };
      const remoteNewer = (remote?.profil?.profilUpdatedAt || 0) > localProfil.profilUpdatedAt;
      const merged = {
        prospects: mergeProspects(state.prospects, remote?.prospects),
        seen: mergeSeen(state.seen, remote?.seen),
        profil: remoteNewer ? remote.profil : localProfil,
        lastMailAt: [s.lastMailAt, remote?.lastMailAt].filter(Boolean).sort().pop() || '',
      };

      const local = { prospects: state.prospects, seen: state.seen, profil: localProfil, lastMailAt: s.lastMailAt };
      if (fingerprint(merged) !== fingerprint(local)) {
        replaceSynced({ prospects: merged.prospects, seen: merged.seen, profil: remoteNewer ? merged.profil : null });
      }

      const payload = { app: 'prospects-swaypoint', version: 1, ...merged };
      if (!gistId) {
        const created = await gh('/gists', {
          method: 'POST',
          body: { description: 'Prospects – données synchronisées (ne pas supprimer)', public: false, files: { [FILE]: { content: JSON.stringify(payload) } } },
        });
        gistId = created.id;
      } else if (fingerprint(payload) !== fingerprint(remote)) {
        await gh(`/gists/${gistId}`, { method: 'PATCH', body: { files: { [FILE]: { content: JSON.stringify(payload) } } } });
      }
      saveSettings({ gistId, lastSync: Date.now(), lastMailAt: merged.lastMailAt }, { sync: false });
      setStatus('ok');
      return true;
    } catch (err) {
      console.error(err);
      setStatus('error', err.message);
      return false;
    } finally {
      running = null;
      if (again) { again = false; setTimeout(syncNow, 0); }
    }
  })();
  return running;
}

const scheduled = debounce(() => syncNow(), 2000);

export function initSync() {
  setSyncHook(() => { if (state.settings.ghToken) scheduled(); });
  if (state.settings.ghToken) syncNow();
  const stale = ms => state.settings.ghToken && Date.now() - state.settings.lastSync > ms;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && stale(15000)) syncNow();
  });
  // Application ouverte : on récupère régulièrement ce qui a été ajouté ailleurs.
  setInterval(() => { if (document.visibilityState === 'visible' && stale(120000)) syncNow(); }, 30000);
}
