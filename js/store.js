// État de l'application, conservé dans le navigateur (localStorage) et synchronisable via un Gist GitHub secret.
// - prospects : opportunités à trier et pipeline commercial ;
// - seen : clés des opportunités déjà vues (pour ne jamais reproposer une offre écartée) ;
// - settings : clés, réglages et description de l'offre.

import { uid, todayISO, addDays } from './ui.js';
import { OPEN_STATUTS } from './fields.js';

const KEYS = { prospects: 'psp.prospects', settings: 'psp.settings', seen: 'psp.seen', mails: 'psp.mails' };

export const DEFAULT_SETTINGS = {
  userName: '',
  profil: '',
  profilUpdatedAt: 0,
  anthropicKey: '',
  modelTri: 'claude-haiku-5-5',
  modelRedaction: 'claude-opus-5-5',
  scoreMin: 2,
  autoVeille: true,
  lastVeille: 0,
  lastReport: null,
  lastMailAt: '',
  mailFolder: 'Veille',
  msClientId: '',
  msTenant: '',
  msLoginHint: '',
  ghToken: '',
  gistId: '',
  lastSync: 0,
};

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.error(err);
    throw new Error("Stockage plein : impossible d'enregistrer. Exportez une sauvegarde puis supprimez d'anciennes pistes.");
  }
}

export const state = {
  prospects: read(KEYS.prospects, []),
  seen: read(KEYS.seen, {}),
  settings: { ...DEFAULT_SETTINGS, ...read(KEYS.settings, {}) },
  sync: { status: 'idle', message: '' },
  veille: { running: false, step: '' },
};

/* ---------- Évènements ---------- */

const listeners = new Set();
export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function emit(what, detail = {}) {
  for (const fn of [...listeners]) {
    try { fn(what, detail); } catch (err) { console.error(err); }
  }
}

let syncHook = null;
export function setSyncHook(fn) { syncHook = fn; }

/* ---------- Réglages ---------- */

const SYNCED_SETTINGS = ['profil', 'userName'];

export function saveSettings(patch, { sync = true } = {}) {
  const touchesSynced = SYNCED_SETTINGS.some(k => k in patch && patch[k] !== state.settings[k]);
  state.settings = { ...state.settings, ...patch };
  if (touchesSynced && !('profilUpdatedAt' in patch)) state.settings.profilUpdatedAt = Date.now();
  write(KEYS.settings, state.settings);
  emit('settings');
  if (touchesSynced && sync) syncHook?.();
}

/* ---------- Clé de déduplication ---------- */

// Le lien nettoyé s'il existe (les offres LinkedIn ont un identifiant stable), sinon titre + organisation.
export function keyOf(title, org, link) {
  let base;
  if (link) {
    base = String(link).trim().toLowerCase().replace(/[?#].*$/, '').replace(/\/+$/, '');
    const m = /linkedin\.com\/.*?(\d{8,})/.exec(base);
    if (m) base = `linkedin-${m[1]}`;
  } else {
    base = `${title || ''} ${org || ''}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  return base.slice(0, 180);
}

export const isKnown = key => !!key && (!!state.seen[key] || state.prospects.some(p => !p.deleted && p.key === key));

export function markSeen(keys) {
  const now = Date.now();
  for (const k of [].concat(keys)) if (k) state.seen[k] = now;
  write(KEYS.seen, state.seen);
}

export function replaceSeen(map) {
  state.seen = map;
  write(KEYS.seen, state.seen);
}

// E-mails d'alerte déjà lus sur cet appareil.
export const readMails = () => read(KEYS.mails, {});
export function markMail(id) {
  const all = readMails();
  all[id] = Date.now();
  for (const [k, t] of Object.entries(all)) if (Date.now() - t > 90 * 86400000) delete all[k];
  write(KEYS.mails, all);
}

/* ---------- Prospects ---------- */

export function newProspect(patch = {}) {
  const now = Date.now();
  const p = {
    id: uid(),
    key: '',
    title: '',
    org: '',
    type: 'Cible',
    nature: '',
    place: '',
    link: '',
    source: '',
    score: 0,
    summary: '',
    deadline: '',
    contactName: '',
    contactRole: '',
    email: '',
    phone: '',
    lang: 'FR',
    angle: '',
    nextAction: '',
    nextDate: '',
    status: 'piste',
    history: [],
    createdAt: now,
    updatedAt: now,
    ...patch,
  };
  if (!p.key) p.key = keyOf(p.title, p.org, p.link);
  return p;
}

export const getProspect = id => state.prospects.find(p => p.id === id && !p.deleted) || null;
export const activeProspects = () => state.prospects.filter(p => !p.deleted);
export const inboxItems = () => activeProspects().filter(p => p.status === 'tri').sort((a, b) => (b.score - a.score) || (a.deadline || '9999').localeCompare(b.deadline || '9999') || b.createdAt - a.createdAt);
export const pipelineItems = () => activeProspects().filter(p => p.status !== 'tri');
export const openItems = () => activeProspects().filter(p => OPEN_STATUTS.includes(p.status));

// Relances arrivées à échéance (la plus en retard d'abord).
export const dueItems = () => openItems().filter(p => p.nextDate && p.nextDate <= todayISO()).sort((a, b) => a.nextDate.localeCompare(b.nextDate));
export const upcomingItems = (days = 7) => openItems().filter(p => p.nextDate > todayISO() && p.nextDate <= addDays(todayISO(), days)).sort((a, b) => a.nextDate.localeCompare(b.nextDate));
export const noNextItems = () => openItems().filter(p => !p.nextDate).sort((a, b) => b.updatedAt - a.updatedAt);
// Échéances de remise d'offre dans les prochains jours (pistes à trier comprises).
export const deadlineItems = (days = 10) => activeProspects()
  .filter(p => (p.status === 'tri' || OPEN_STATUTS.includes(p.status)) && p.deadline && p.deadline >= todayISO() && p.deadline <= addDays(todayISO(), days))
  .sort((a, b) => a.deadline.localeCompare(b.deadline));

function persist(what, detail, sync = true) {
  write(KEYS.prospects, state.prospects);
  updateBadge();
  emit(what, detail);
  if (sync) syncHook?.();
}

export function saveProspect(p, { touch = true, sync = true } = {}) {
  if (touch) p.updatedAt = Date.now();
  const i = state.prospects.findIndex(x => x.id === p.id);
  if (i >= 0) state.prospects[i] = p; else state.prospects.push(p);
  persist('prospects', { id: p.id }, sync);
  return p;
}

export function addProspects(list) {
  for (const p of list) state.prospects.push(p);
  if (list.length) persist('prospects', {});
}

// Pierre tombale : la suppression se propage aux autres appareils, et l'offre n'est plus jamais reproposée.
export function deleteProspect(id) {
  const i = state.prospects.findIndex(p => p.id === id);
  if (i < 0) return null;
  const old = state.prospects[i];
  if (old.key) markSeen(old.key);
  state.prospects[i] = { id, key: old.key, deleted: true, updatedAt: Date.now() };
  persist('prospects', { id, deleted: true });
  return old;
}

export function restoreProspect(old) {
  const i = state.prospects.findIndex(p => p.id === old.id);
  const p = { ...old, updatedAt: Date.now() };
  if (i >= 0) state.prospects[i] = p; else state.prospects.push(p);
  persist('prospects', { id: p.id });
}

export function addHistory(p, kind, text) {
  p.history = [{ id: uid(), at: Date.now(), kind, text: String(text || '').trim() }, ...(p.history || [])];
  return saveProspect(p);
}

export function setStatus(p, status) {
  if (p.status === status) return p;
  p.status = status;
  return saveProspect(p);
}

export function replaceSynced({ prospects, seen, profil }) {
  if (seen) replaceSeen(seen);
  if (profil) {
    state.settings = { ...state.settings, ...profil };
    write(KEYS.settings, state.settings);
    emit('settings', { source: 'sync' });
  }
  if (prospects) {
    state.prospects = prospects;
    write(KEYS.prospects, state.prospects);
    updateBadge();
    emit('prospects', { source: 'sync' });
  }
}

export const badgeCount = () => dueItems().length + inboxItems().length;

export function updateBadge() {
  const n = badgeCount();
  try {
    if (n) navigator.setAppBadge?.(n); else navigator.clearAppBadge?.();
  } catch { /* non supporté */ }
}
