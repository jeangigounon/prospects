// Accueil : ce qu'il y a à faire aujourd'hui (relances, échéances, nouveautés à trier) et l'état de la veille.

import { state, inboxItems, dueItems, upcomingItems, noNextItems, deadlineItems, pipelineItems } from '../store.js';
import { esc, icon, spinner, timeAgo, fmtDateShort, relDay, toast } from '../ui.js';
import { STATUTS } from '../fields.js';
import { runVeille } from '../veille.js';
import { oppCard, followRow, avatar, typeTag, keep, drop, markDone } from './parts.js';
import { openProspectSheet } from './prospectSheet.js';
import { openAddSheet } from './addSheet.js';

export const deps = ['prospects', 'settings', 'veille'];

function veilleCard() {
  const s = state.settings;
  const r = s.lastReport;
  if (state.veille.running) {
    return `
      <section class="card veille">
        <div class="veille-icon">${icon('radar')}</div>
        <div class="veille-text"><h2>Veille en cours</h2><p>${spinner()} ${esc(state.veille.step)}</p></div>
      </section>`;
  }
  const bits = [];
  if (r?.ted) bits.push(r.ted.fresh > 1 ? `${r.ted.fresh} nouveaux avis de marché lus` : r.ted.fresh ? '1 nouvel avis de marché lu' : 'aucun nouvel avis de marché');
  if (r?.mails) bits.push(r.mails.fresh > 1 ? `${r.mails.fresh} e-mails d'alerte lus` : r.mails.fresh ? "1 e-mail d'alerte lu" : "aucun nouvel e-mail d'alerte");
  const summary = s.lastVeille
    ? `Dernière veille ${timeAgo(s.lastVeille)} : ${r?.added || 0} piste${(r?.added || 0) > 1 ? 's' : ''} ajoutée${(r?.added || 0) > 1 ? 's' : ''}${bits.length ? ` (${bits.join(', ')})` : ''}.`
    : 'La veille lit les nouveaux marchés publics et vos alertes Outlook, puis Claude note chaque opportunité.';
  return `
    <section class="card veille">
      <div class="veille-icon">${icon('radar')}</div>
      <div class="veille-text">
        <h2>Veille</h2>
        <p>${summary}</p>
        ${r?.errors?.length ? `<ul class="veille-errors">${r.errors.slice(0, 4).map(e => `<li>${esc(e)}</li>`).join('')}${r.errors.length > 4 ? `<li>… et ${r.errors.length - 4} autre(s)</li>` : ''}</ul>` : ''}
      </div>
      <div class="btn-row">
        <button type="button" class="btn btn-primary btn-lg" data-act="veille" ${s.anthropicKey ? '' : 'disabled'}>${icon('sync')}Lancer la veille</button>
        <button type="button" class="btn btn-secondary btn-lg" data-act="add">${icon('plus')}Ajouter une piste</button>
      </div>
    </section>`;
}

export function render(page) {
  const s = state.settings;
  const inbox = inboxItems();
  const due = dueItems();
  const soon = upcomingItems(7);
  const noNext = noNextItems();
  const deadlines = deadlineItems(10);
  const pipeline = pipelineItems();
  const today = new Date().toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long' });
  const firstName = (s.userName || '').split(' ')[0];

  page.innerHTML = `
    <header class="page-head">
      <div><p class="eyebrow">${esc(today)}</p><h1 class="large-title">${firstName ? `Bonjour ${esc(firstName)}` : 'Prospects'}</h1></div>
    </header>

    ${veilleCard()}

    ${!s.anthropicKey ? `<a class="banner info" href="#/reglages">${icon('key')}<span><strong>Ajoutez votre clé API Claude</strong> pour que la veille puisse lire et noter les opportunités.</span>${icon('chevronRight', 'chev')}</a>` : ''}
    ${!s.profil ? `<a class="banner info" href="#/reglages">${icon('user')}<span><strong>Décrivez votre offre</strong> : c'est sur ce texte que chaque opportunité est notée.</span>${icon('chevronRight', 'chev')}</a>` : ''}

    <div class="stats">
      ${STATUTS.slice(0, 4).map(st => `<a class="stat" href="#/pipeline/${st.id}"><b>${pipeline.filter(p => p.status === st.id).length}</b><span>${esc(st.label)}</span></a>`).join('')}
    </div>

    <section class="section">
      <h2 class="section-title">À relancer <span class="pill">${due.length}</span></h2>
      ${due.length ? `<div class="list">${due.map(p => followRow(p)).join('')}</div>` : `
        <div class="all-done">${icon('check')}<div><strong>Aucune relance en retard.</strong><span>${soon.length ? `${soon.length} relance${soon.length > 1 ? 's' : ''} prévue${soon.length > 1 ? 's' : ''} dans les 7 jours.` : 'Rien de prévu dans les 7 jours.'}</span></div></div>`}
      ${soon.length ? `<h3 class="group-label">Dans les 7 jours</h3><div class="list">${soon.map(p => followRow(p, { action: false })).join('')}</div>` : ''}
    </section>

    ${deadlines.length ? `
      <section class="section">
        <h2 class="section-title">Échéances proches <span class="pill">${deadlines.length}</span></h2>
        <div class="list">${deadlines.map(p => `
          <div class="row row-btn" data-open="${p.id}">
            ${avatar(p)}
            <span class="row-main"><span class="row-title">${esc(p.title)}</span><span class="row-sub">${esc(p.org)}${p.status === 'tri' ? ' · à trier' : ''}</span></span>
            <span class="row-end"><span class="amount">${fmtDateShort(p.deadline)}</span><span class="row-sub">${relDay(p.deadline)}</span></span>
          </div>`).join('')}</div>
        <p class="group-foot">Dates limites de remise d'offre dans les 10 jours.</p>
      </section>` : ''}

    ${inbox.length ? `
      <section class="section">
        <h2 class="section-title">À trier <span class="pill">${inbox.length}</span><a class="section-link" href="#/tri">Tout voir</a></h2>
        <div class="opp-grid">${inbox.slice(0, 4).map(oppCard).join('')}</div>
      </section>` : ''}

    ${noNext.length ? `
      <section class="section">
        <h2 class="section-title">Sans prochaine action <span class="pill">${noNext.length}</span></h2>
        <div class="list">${noNext.slice(0, 6).map(p => `
          <div class="row row-btn" data-open="${p.id}">
            ${avatar(p)}
            <span class="row-main"><span class="row-title">${esc(p.org || p.title)}</span><span class="row-sub">${esc(STATUTS.find(x => x.id === p.status)?.label || '')}</span></span>
            ${typeTag(p.type)}${icon('chevronRight', 'chev')}
          </div>`).join('')}</div>
        <p class="group-foot">Ces pistes n'ont pas de date de relance : ouvrez-les pour en fixer une, sinon elles s'oublient.</p>
      </section>` : ''}
  `;

  page.onclick = e => {
    if (e.target.closest('[data-stop]')) return;
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'veille') return launchVeille();
    if (act === 'add') return openAddSheet();
    const k = e.target.closest('[data-keep]');
    if (k) return keep(k.dataset.keep);
    const d = e.target.closest('[data-drop]');
    if (d) return drop(d.dataset.drop);
    const done = e.target.closest('[data-done]');
    if (done) return markDone(done.dataset.done);
    const open = e.target.closest('[data-open]');
    if (open) openProspectSheet(open.dataset.open);
  };
}

export async function launchVeille() {
  const report = await runVeille();
  if (report.errors.length && !report.added) toast(report.errors[0], { type: 'error', duration: 7000 });
  else toast(report.added ? `${report.added} nouvelle${report.added > 1 ? 's' : ''} piste${report.added > 1 ? 's' : ''} à trier` : 'Rien de nouveau', { type: 'success' });
}
