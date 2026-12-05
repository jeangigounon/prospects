// Configurer le téléphone par QR code, sauvegarde complète, import de pistes et export CSV pour Notion.

import { state, saveSettings, replaceSynced, activeProspects, pipelineItems, newProspect, keyOf, isKnown, addProspects } from './store.js';
import { mergeProspects } from './sync.js';
import { CDN, loadScript } from './lib.js';
import { confirmDialog, download, todayISO, toast } from './ui.js';
import { statutOf, TYPE_IDS, STATUTS } from './fields.js';

const SETTING_KEYS = ['anthropicKey', 'modelTri', 'modelRedaction', 'scoreMin', 'mailFolder', 'msClientId', 'msTenant', 'msLoginHint', 'ghToken', 'gistId'];

const b64urlEncode = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlDecode = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

export function setupLink() {
  const s = {};
  for (const k of SETTING_KEYS) if (state.settings[k]) s[k] = state.settings[k];
  return `${location.origin}${location.pathname}#import=${b64urlEncode(JSON.stringify({ v: 1, s }))}`;
}

export async function qrSvg(text) {
  await loadScript(CDN.qrcode);
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

// Appelé au démarrage : #import=… dans l'adresse.
export async function handleImportLink() {
  if (!location.hash.startsWith('#import=')) return false;
  const raw = location.hash.slice('#import='.length);
  history.replaceState(null, '', location.pathname + location.search + '#/');
  let payload;
  try { payload = JSON.parse(b64urlDecode(raw)); } catch { toast('Lien de configuration illisible', { type: 'error' }); return true; }
  const ok = await confirmDialog({
    title: 'Configurer cet appareil ?',
    message: 'Les réglages de votre PC (clé Claude, synchronisation et Microsoft 365) vont être copiés ici. Vos pistes arriveront par la synchronisation.',
    confirm: 'Configurer',
  });
  if (!ok) return true;
  const s = {};
  for (const k of SETTING_KEYS) if (payload.s?.[k] != null) s[k] = payload.s[k];
  saveSettings(s);
  toast('Appareil configuré', { type: 'success' });
  const { syncNow } = await import('./sync.js');
  syncNow();
  return true;
}

/* ---------- Sauvegarde ---------- */

export function exportBackup() {
  const { profil, userName, profilUpdatedAt } = state.settings;
  const data = { app: 'prospects-swaypoint', version: 1, exportedAt: Date.now(), profil: { profil, userName, profilUpdatedAt }, prospects: activeProspects(), seen: state.seen };
  download(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }), `prospects-sauvegarde-${todayISO()}.json`);
}

// Accepte une sauvegarde complète, ou un simple fichier de pistes de départ ({ profil, userName, pistes: [...] }).
export async function importFile(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== 'prospects-swaypoint') throw new Error("Ce fichier n'est pas une sauvegarde de Prospects.");
  const out = { added: 0, profil: false };

  if (Array.isArray(data.prospects)) {
    const before = activeProspects().length;
    const merged = mergeProspects(state.prospects, data.prospects);
    const seen = { ...(data.seen || {}), ...state.seen };
    replaceSynced({ prospects: merged, seen });
    out.added = merged.filter(p => !p.deleted).length - before;
  }

  // Pistes de départ : champs en clair, ajoutées seulement si elles ne sont pas déjà connues.
  const fresh = [];
  for (const d of data.pistes || []) {
    if (!d?.nom) continue;
    const key = keyOf(d.nom, d.organisation || '', d.lien || '');
    if (isKnown(key) || fresh.some(p => p.key === key)) continue;
    fresh.push(newProspect({
      key,
      title: d.nom,
      org: d.organisation || '',
      type: TYPE_IDS.includes(d.type) ? d.type : 'Cible',
      nature: d.nature || '',
      place: d.lieu || '',
      link: d.lien || '',
      source: d.source || 'Recherche',
      summary: d.resume || '',
      angle: d.angle || '',
      contactName: d.contact || '',
      email: d.email || '',
      lang: d.langue || 'FR',
      nextAction: d.prochaineAction || '',
      nextDate: d.dateRelance || '',
      status: STATUTS.some(s => s.id === d.statut) ? d.statut : 'piste',
    }));
  }
  addProspects(fresh);
  out.added += fresh.length;

  const p = data.profil;
  if (p?.profil && (!state.settings.profil || (p.profilUpdatedAt || 0) > (state.settings.profilUpdatedAt || 0))) {
    saveSettings({ profil: p.profil, userName: p.userName || state.settings.userName });
    out.profil = true;
  }
  return out;
}

/* ---------- Export CSV (colonnes de la base Notion « Clients et prospects ») ---------- */

const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;

export function exportCsv() {
  const cols = ['Nom', 'Type', 'Statut', 'Source', 'Contact principal', 'Email', 'Langue', 'Prochaine action', 'Date de relance', 'Catégorie', 'Lien', 'Échéance', 'Résumé'];
  const rows = pipelineItems().map(p => [
    p.org && p.org !== p.title ? `${p.org} – ${p.title}` : p.title,
    p.nature,
    statutOf(p.status)?.notion || '',
    p.source,
    p.contactName,
    p.email,
    p.lang,
    p.nextAction,
    p.nextDate,
    p.type,
    p.link,
    p.deadline,
    p.summary,
  ]);
  const csv = [cols, ...rows].map(r => r.map(cell).join(',')).join('\r\n');
  download(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }), `prospects-${todayISO()}.csv`);
  return rows.length;
}
