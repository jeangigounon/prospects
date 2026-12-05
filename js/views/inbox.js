// À trier : les nouveautés rapportées par la veille, de la plus pertinente à la moins pertinente.

import { state, inboxItems, deleteProspect } from '../store.js';
import { esc, icon, spinner, confirmDialog, toast } from '../ui.js';
import { TYPES } from '../fields.js';
import { oppCard, keep, drop } from './parts.js';
import { openProspectSheet } from './prospectSheet.js';
import { openAddSheet } from './addSheet.js';
import { launchVeille } from './home.js';

export const deps = ['prospects', 'veille'];

let filter = '';

export function render(page) {
  const all = inboxItems();
  if (filter && !all.some(p => p.type === filter)) filter = '';
  const list = filter ? all.filter(p => p.type === filter) : all;
  const low = list.filter(p => p.score <= 2);

  page.innerHTML = `
    <header class="page-head">
      <div><h1 class="large-title">À trier</h1><p class="subtitle">${all.length ? `${all.length} nouveauté${all.length > 1 ? 's' : ''}, de la plus pertinente à la moins pertinente.` : 'Les opportunités rapportées par la veille arrivent ici.'}</p></div>
      <button type="button" class="btn btn-secondary hide-compact" data-act="veille" ${state.veille.running || !state.settings.anthropicKey ? 'disabled' : ''}>${state.veille.running ? spinner() : icon('sync')}Lancer la veille</button>
    </header>

    ${state.veille.running ? `<div class="banner info">${spinner()}<span>${esc(state.veille.step)}</span></div>` : ''}

    ${all.length ? `
      <div class="chips filter-chips">
        <button type="button" class="chip ${filter ? '' : 'on'}" data-filter="">Tout <small>${all.length}</small></button>
        ${TYPES.filter(t => all.some(p => p.type === t.id)).map(t => `<button type="button" class="chip ${filter === t.id ? 'on' : ''}" data-filter="${esc(t.id)}"><span class="dot" style="background:${t.color}"></span>${esc(t.short)} <small>${all.filter(p => p.type === t.id).length}</small></button>`).join('')}
      </div>
      <div class="opp-grid">${list.map(oppCard).join('')}</div>
      ${low.length > 1 ? `<p class="group-foot"><button type="button" class="link" data-act="drop-low">Écarter les ${low.length} pistes notées 1 ou 2</button></p>` : ''}` : `
      <div class="empty">
        ${icon('tray')}
        <h3>Rien à trier</h3>
        <p>Lancez la veille pour relever les nouveaux marchés publics et vos alertes, ou ajoutez une piste vous-même.</p>
        <div class="btn-row center">
          <button type="button" class="btn btn-primary" data-act="veille" ${state.veille.running || !state.settings.anthropicKey ? 'disabled' : ''}>${icon('sync')}Lancer la veille</button>
          <button type="button" class="btn btn-secondary" data-act="add">${icon('plus')}Ajouter une piste</button>
        </div>
      </div>`}
  `;

  page.onclick = async e => {
    if (e.target.closest('[data-stop]')) return;
    const f = e.target.closest('[data-filter]');
    if (f) { filter = f.dataset.filter; return render(page); }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'veille') return launchVeille();
    if (act === 'add') return openAddSheet();
    if (act === 'drop-low') {
      const ok = await confirmDialog({ title: `Écarter ${low.length} pistes ?`, message: 'Elles ne seront plus proposées.', confirm: 'Écarter', destructive: true });
      if (ok) { low.forEach(p => deleteProspect(p.id)); toast(`${low.length} pistes écartées`, { type: 'success' }); }
      return;
    }
    const k = e.target.closest('[data-keep]');
    if (k) return keep(k.dataset.keep);
    const d = e.target.closest('[data-drop]');
    if (d) return drop(d.dataset.drop);
    const open = e.target.closest('[data-open]');
    if (open) openProspectSheet(open.dataset.open);
  };
}
