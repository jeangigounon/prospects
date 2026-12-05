// Éléments d'affichage communs aux écrans : pastilles de note, étiquettes, lignes et cartes de piste.

import { esc, icon, fmtDateShort, relDay, daysUntil, safeUrl, todayISO, addDays, actionSheet, toast } from '../ui.js';
import { typeOf, statutOf, RELANCES } from '../fields.js';
import { saveProspect, deleteProspect, restoreProspect, addHistory, getProspect } from '../store.js';

export const initials = name => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';

export const scoreDots = n => (n ? `<span class="score" title="Pertinence ${n} sur 5" aria-label="Pertinence ${n} sur 5">${'●'.repeat(n)}<i>${'●'.repeat(5 - n)}</i></span>` : '');

export function typeTag(type) {
  const t = typeOf(type);
  return `<span class="tag" style="background:${t.color}">${esc(t.short)}</span>`;
}

export const avatar = p => `<span class="avatar" style="background:${typeOf(p.type).color}">${esc(initials(p.org || p.title))}</span>`;

export const metaLine = p => [p.org, p.place, p.source].filter(Boolean).map(esc).join(' · ');

export function deadlineText(p) {
  if (!p.deadline) return '';
  const n = daysUntil(p.deadline);
  const cls = n < 0 ? 'past' : n <= 5 ? 'soon' : '';
  return `<span class="due ${cls}">${icon('clock')}Échéance ${fmtDateShort(p.deadline)}${n >= 0 ? ` · ${relDay(p.deadline)}` : ' · dépassée'}</span>`;
}

// Carte d'une nouveauté à trier.
export function oppCard(p) {
  const url = safeUrl(p.link);
  return `
    <article class="opp" data-open="${p.id}">
      <div class="opp-top">${scoreDots(p.score)}${typeTag(p.type)}${deadlineText(p)}</div>
      <h3 class="opp-title">${esc(p.title)}</h3>
      <p class="opp-meta">${metaLine(p)}</p>
      ${p.summary ? `<p class="opp-sum">${esc(p.summary)}</p>` : ''}
      <div class="opp-actions">
        ${url ? `<a class="btn btn-sm btn-plain" href="${esc(url)}" target="_blank" rel="noopener noreferrer" data-stop>${icon('external')}Voir l'annonce</a>` : '<span></span>'}
        <span class="opp-btns">
          <button type="button" class="btn btn-sm btn-secondary" data-drop="${p.id}">Écarter</button>
          <button type="button" class="btn btn-sm btn-primary" data-keep="${p.id}">${icon('check')}Garder</button>
        </span>
      </div>
    </article>`;
}

// Ligne d'une piste suivie : prochaine action et date de relance.
export function followRow(p, { action = true } = {}) {
  const late = p.nextDate && p.nextDate < todayISO();
  const when = p.nextDate ? `${fmtDateShort(p.nextDate)} · ${relDay(p.nextDate)}` : 'Aucune relance prévue';
  return `
    <div class="row row-btn follow-row" data-open="${p.id}">
      ${avatar(p)}
      <span class="row-main">
        <span class="row-title">${esc(p.org || p.title)}</span>
        <span class="row-sub">${esc(p.nextAction || statutOf(p.status)?.label || '')}${p.org && p.title !== p.org ? ` · ${esc(p.title)}` : ''}</span>
        <span class="row-sub when${late ? ' late' : ''}">${when}</span>
      </span>
      ${action ? `<button type="button" class="btn btn-sm btn-secondary" data-done="${p.id}" title="Noter la relance et planifier la suivante">${icon('check')}Fait</button>` : icon('chevronRight', 'chev')}
    </div>`;
}

/* ---------- Gestes communs ---------- */

export function keep(id) {
  const p = getProspect(id);
  if (!p) return;
  p.status = 'piste';
  if (!p.nextDate) {
    p.nextDate = addDays(todayISO(), 2);
    p.nextAction ||= p.type === 'Marché public' ? 'Lire le cahier des charges et décider' : 'Prendre un premier contact';
  }
  saveProspect(p);
  toast('Ajoutée au pipeline · relance dans 2 jours', { type: 'success' });
}

export function drop(id) {
  const old = deleteProspect(id);
  if (!old) return;
  toast('Écartée', { duration: 5000, action: { label: 'Annuler', onClick: () => restoreProspect(old) } });
}

// « Fait » : on note ce qui a été fait et on choisit la date de la prochaine relance.
export async function markDone(id) {
  const p = getProspect(id);
  if (!p) return;
  const choice = await actionSheet({
    title: `${p.org || p.title} · prochaine relance`,
    actions: [...RELANCES.map(r => ({ label: r.label, value: r.days })), { label: 'Plus de relance pour le moment', value: 0 }],
  });
  if (choice == null) return;
  const done = p.nextAction || 'Relance';
  p.nextDate = choice ? addDays(todayISO(), choice) : '';
  if (p.status === 'piste') p.status = 'contact';
  addHistory(p, 'note', `Fait : ${done}`);
  toast(choice ? `Prochaine relance le ${fmtDateShort(p.nextDate)}` : 'Relance retirée', { type: 'success' });
}
