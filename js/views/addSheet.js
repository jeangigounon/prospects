// Ajouter une piste : saisie directe, ou texte collé (annonce, e-mail, liste de structures) que Claude analyse.

import { state, newProspect, saveProspect, keyOf, isKnown } from '../store.js';
import { esc, icon, openSheet, toast, spinner, addDays, todayISO } from '../ui.js';
import { TYPES, SOURCES } from '../fields.js';
import { triTexte } from '../ai.js';
import { deposer } from '../veille.js';
import { openProspectSheet } from './prospectSheet.js';

export function openAddSheet() {
  let mode = 'saisie';
  let busy = false;
  let error = '';
  const draft = { org: '', title: '', type: 'Cible', source: 'Réseau', link: '', text: '' };

  const sheet = openSheet({ title: 'Nouvelle piste' });
  const body = sheet.body;

  function draw() {
    body.innerHTML = `
      <div class="seg block">
        <button type="button" data-mode="saisie" class="${mode === 'saisie' ? 'on' : ''}">${icon('pencil')}Saisir</button>
        <button type="button" data-mode="texte" class="${mode === 'texte' ? 'on' : ''}">${icon('paste')}Coller un texte</button>
      </div>
      ${mode === 'saisie' ? `
        <div class="list form" style="margin-top:12px">
          <label class="field"><span>Organisation</span><input data-d="org" placeholder="Ex. : une fédération, un institut" value="${esc(draft.org)}"></label>
          <label class="field"><span>Intitulé</span><input data-d="title" placeholder="Ce que vous visez (facultatif)" value="${esc(draft.title)}"></label>
          <label class="field"><span>Type</span><select data-d="type">${TYPES.map(t => `<option value="${esc(t.id)}" ${t.id === draft.type ? 'selected' : ''}>${esc(t.id)}</option>`).join('')}</select></label>
          <label class="field"><span>Source</span><select data-d="source">${SOURCES.map(s => `<option ${s === draft.source ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
          <label class="field"><span>Lien</span><input data-d="link" type="url" inputmode="url" placeholder="https://… (facultatif)" value="${esc(draft.link)}"></label>
        </div>
        <p class="group-foot">${esc(TYPES.find(t => t.id === draft.type)?.hint || '')}</p>
        <div class="sheet-actions"><button type="button" class="btn btn-primary btn-lg" data-act="create">Ajouter au pipeline</button></div>` : `
        <div class="list form" style="margin-top:12px">
          <label class="field stack"><textarea data-d="text" rows="10" placeholder="Collez ici une annonce, un e-mail, le texte d'une page ou une liste de structures.">${esc(draft.text)}</textarea></label>
        </div>
        <p class="group-foot">Claude repère les opportunités, les note par rapport à votre offre et les dépose dans « À trier ».</p>
        ${error ? `<div class="banner">${icon('alert')}<span>${esc(error)}</span></div>` : ''}
        <div class="sheet-actions"><button type="button" class="btn btn-primary btn-lg" data-act="analyse" ${busy || !state.settings.anthropicKey ? 'disabled' : ''}>${busy ? spinner('light') : icon('sparkles')}Analyser</button></div>
        ${state.settings.anthropicKey ? '' : '<p class="group-foot">Ajoutez d\'abord votre clé API Claude dans Réglages.</p>'}`}
    `;
  }

  body.addEventListener('input', e => {
    const d = e.target.dataset?.d;
    if (d) draft[d] = e.target.value;
  });
  body.addEventListener('change', e => { if (e.target.matches('select[data-d="type"]')) draw(); });

  sheet.el.addEventListener('click', async e => {
    const m = e.target.closest('[data-mode]');
    if (m) { mode = m.dataset.mode; error = ''; return draw(); }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'create') {
      const org = draft.org.trim();
      const title = draft.title.trim() || org;
      if (!title) { body.querySelector('[data-d="org"]').focus(); return; }
      const key = keyOf(title, org, draft.link.trim());
      if (isKnown(key)) return toast('Cette piste existe déjà (ou a été écartée).', { type: 'error' });
      const p = saveProspect(newProspect({ key, title, org, type: draft.type, source: draft.source, link: draft.link.trim(), status: 'piste', nextDate: addDays(todayISO(), 2), nextAction: 'Prendre un premier contact' }));
      sheet.close();
      openProspectSheet(p.id);
    }
    if (act === 'analyse') {
      if (!draft.text.trim()) { body.querySelector('[data-d="text"]').focus(); return; }
      busy = true; error = ''; draw();
      try {
        const opps = await triTexte(draft.text);
        const added = deposer(opps, 'Recherche');
        busy = false;
        if (!opps.length) { error = "Aucune opportunité repérée dans ce texte."; draw(); return; }
        toast(added ? `${added} piste${added > 1 ? 's' : ''} à trier` : `Rien de nouveau : déjà connues ou sous votre note minimale (${opps.length} repérée${opps.length > 1 ? 's' : ''})`, { type: 'success', duration: 5000 });
        sheet.close();
        if (added) location.hash = '#/tri';
      } catch (err) {
        busy = false; error = err.message;
        if (!sheet.closed) draw();
      }
    }
  });

  draw();
}
