// Pipeline : les pistes gardées, rangées par statut. Tableau en colonnes sur PC, une colonne à la fois sur téléphone.

import { pipelineItems, getProspect, setStatus } from '../store.js';
import { esc, icon, fmtDateShort, todayISO, relDay } from '../ui.js';
import { STATUTS, TYPES } from '../fields.js';
import { typeTag, scoreDots } from './parts.js';
import { openProspectSheet } from './prospectSheet.js';
import { openAddSheet } from './addSheet.js';

export const deps = ['prospects'];

let query = '';
let typeFilter = '';
let current = 'piste';
let showClosed = false;

// Ordre des cartes dans chaque colonne : simple préférence d'affichage, gardée sur l'appareil. Les pistes ne sont pas modifiées.
const SORT_KEY = 'psp.pipelineSort';
const far = d => d || '9999-99-99';
const byScore = (a, b) => (b.score || 0) - (a.score || 0);
const byNext = (a, b) => far(a.nextDate).localeCompare(far(b.nextDate));
const byDeadline = (a, b) => {
  const t = todayISO();
  const k = p => (p.deadline && p.deadline >= t ? p.deadline : '9999-99-99');
  return k(a).localeCompare(k(b));
};
const byRecent = (a, b) => (b.createdAt || 0) - (a.createdAt || 0);
const SORTS = [
  { id: 'priorite', label: 'Tri : priorité', cmp: (a, b) => byScore(a, b) || byDeadline(a, b) || byNext(a, b) || byRecent(a, b) },
  { id: 'echeance', label: 'Tri : échéance', cmp: (a, b) => byDeadline(a, b) || byScore(a, b) || byNext(a, b) },
  { id: 'relance', label: 'Tri : date de relance', cmp: (a, b) => byNext(a, b) || byScore(a, b) || byRecent(a, b) },
  { id: 'recent', label: 'Tri : ajout récent', cmp: byRecent },
];
function readSort() {
  try { const v = localStorage.getItem(SORT_KEY); if (SORTS.some(s => s.id === v)) return v; } catch { /* stockage indisponible */ }
  return 'priorite';
}
let sortBy = readSort();

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function card(p) {
  const late = p.nextDate && p.nextDate <= todayISO();
  return `
    <article class="kcard" draggable="true" data-open="${p.id}">
      <div class="kcard-top">${typeTag(p.type)}${scoreDots(p.score)}</div>
      <h4>${esc(p.org || p.title)}</h4>
      ${p.org && p.title !== p.org ? `<p class="kcard-sub">${esc(p.title)}</p>` : ''}
      ${p.nextAction || p.nextDate ? `<p class="kcard-next${late ? ' late' : ''}">${icon('bell')}<span>${esc(p.nextAction || 'Relance')}${p.nextDate ? ` · ${fmtDateShort(p.nextDate)}` : ''}</span></p>` : `<p class="kcard-next none">${icon('bell')}<span>Pas de relance prévue</span></p>`}
      ${p.deadline && p.deadline >= todayISO() ? `<p class="kcard-next">${icon('clock')}<span>Échéance ${fmtDateShort(p.deadline)} · ${relDay(p.deadline)}</span></p>` : ''}
    </article>`;
}

function board(page) {
  const q = norm(query);
  const items = pipelineItems().filter(p => (!typeFilter || p.type === typeFilter) && (!q || norm(`${p.title} ${p.org} ${p.contactName} ${p.place} ${p.summary}`).includes(q)));
  const cols = STATUTS.filter(s => showClosed || s.id !== 'sans-suite');
  const cmp = (SORTS.find(s => s.id === sortBy) || SORTS[0]).cmp;
  const sort = list => list.sort(cmp);
  const closed = pipelineItems().filter(p => p.status === 'sans-suite').length;

  page.querySelector('[data-board]').innerHTML = `
    <div class="seg block seg-status">
      ${cols.map(s => `<button type="button" data-col="${s.id}" class="${s.id === current ? 'on' : ''}">${esc(s.label.split(' ')[0])} <small>${items.filter(p => p.status === s.id).length}</small></button>`).join('')}
    </div>
    <div class="board" style="--cols:${cols.length}">
      ${cols.map(s => {
        const list = sort(items.filter(p => p.status === s.id));
        return `
          <section class="col ${s.id === current ? 'on' : ''}" data-status="${s.id}">
            <h3 class="col-head">${esc(s.label)} <span class="pill">${list.length}</span></h3>
            <div class="col-body">${list.map(card).join('') || '<p class="col-empty">Aucune piste</p>'}</div>
          </section>`;
      }).join('')}
    </div>
    ${closed || showClosed ? `<p class="group-foot"><button type="button" class="link" data-act="closed">${showClosed ? 'Masquer la colonne « Sans suite »' : `Afficher les ${closed} piste${closed > 1 ? 's' : ''} sans suite`}</button></p>` : ''}`;
}

export function render(page, params) {
  if (params?.[0] && STATUTS.some(s => s.id === params[0])) { current = params[0]; if (current === 'sans-suite') showClosed = true; }
  const total = pipelineItems().length;

  page.classList.add('page-wide');
  page.innerHTML = `
    <header class="page-head">
      <div><h1 class="large-title">Pipeline</h1><p class="subtitle">${total ? `${total} piste${total > 1 ? 's' : ''} suivie${total > 1 ? 's' : ''}.<span class="desk-hint"> Glissez une carte pour changer son statut.</span>` : 'Les pistes que vous gardez arrivent ici.'}</p></div>
      <button type="button" class="btn btn-primary hide-compact" data-act="add">${icon('plus')}Ajouter une piste</button>
    </header>
    ${total ? `
      <div class="toolbar">
        <label class="search">${icon('search')}<input type="search" placeholder="Rechercher une structure, un contact…" value="${esc(query)}" data-search></label>
        <select class="inline-select" data-type aria-label="Type">
          <option value="">Tous les types</option>
          ${TYPES.map(t => `<option value="${esc(t.id)}" ${typeFilter === t.id ? 'selected' : ''}>${esc(t.id)}</option>`).join('')}
        </select>
        <select class="inline-select" data-sort aria-label="Ordre des cartes">
          ${SORTS.map(s => `<option value="${s.id}" ${sortBy === s.id ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}
        </select>
      </div>
      <div data-board></div>` : `
      <div class="empty">
        ${icon('columns')}
        <h3>Pipeline vide</h3>
        <p>Gardez une nouveauté depuis « À trier », ou ajoutez vous-même une structure à démarcher.</p>
        <button type="button" class="btn btn-primary" data-act="add">${icon('plus')}Ajouter une piste</button>
      </div>`}
  `;
  if (total) board(page);

  page.oninput = e => {
    if (e.target.matches('[data-search]')) { query = e.target.value; board(page); }
  };
  page.onchange = e => {
    if (e.target.matches('[data-type]')) { typeFilter = e.target.value; board(page); }
    if (e.target.matches('[data-sort]')) {
      sortBy = e.target.value;
      try { localStorage.setItem(SORT_KEY, sortBy); } catch { /* stockage indisponible */ }
      board(page);
    }
  };
  page.onclick = e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'add') return openAddSheet();
    if (act === 'closed') { showClosed = !showClosed; if (!showClosed && current === 'sans-suite') current = 'piste'; return board(page); }
    const col = e.target.closest('[data-col]');
    if (col) { current = col.dataset.col; return board(page); }
    const open = e.target.closest('[data-open]');
    if (open) openProspectSheet(open.dataset.open);
  };

  // Glisser-déposer entre colonnes (PC).
  let dragged = null;
  page.ondragstart = e => {
    const c = e.target.closest?.('.kcard');
    if (!c) return;
    dragged = c.dataset.open;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragged);
    c.classList.add('dragging');
  };
  page.ondragend = () => { dragged = null; page.querySelectorAll('.dragging, .drop').forEach(el => el.classList.remove('dragging', 'drop')); };
  page.ondragover = e => {
    const col = e.target.closest?.('.col');
    if (!col || !dragged) return;
    e.preventDefault();
    page.querySelectorAll('.col.drop').forEach(el => el !== col && el.classList.remove('drop'));
    col.classList.add('drop');
  };
  page.ondrop = e => {
    const col = e.target.closest?.('.col');
    if (!col || !dragged) return;
    e.preventDefault();
    const p = getProspect(dragged);
    if (p) setStatus(p, col.dataset.status);
  };
}
