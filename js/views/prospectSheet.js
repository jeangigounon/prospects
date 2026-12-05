// Fiche d'une piste : statut, suivi (prochaine action, relance), contact, historique et rédaction d'un message.

import { state, getProspect, saveProspect, deleteProspect, restoreProspect, addHistory, keyOf, markSeen } from '../store.js';
import { esc, icon, openSheet, toast, debounce, confirmDialog, actionSheet, fmtDateShort, addDays, todayISO, safeUrl, copyText, spinner, relDay } from '../ui.js';
import { TYPES, NATURES, STATUTS, SOURCES, LANGS, HISTORY_KINDS, RELANCES } from '../fields.js';
import { redigerMessage, MESSAGE_KINDS } from '../ai.js';
import { scoreDots, typeTag, deadlineText, keep, drop } from './parts.js';

const opt = (v, cur, label = v) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label || '—')}</option>`;

function historyHtml(p) {
  if (!p.history?.length) return '<p class="group-foot">Aucun échange noté pour le moment.</p>';
  return `<ol class="timeline">${p.history.map(h => {
    const k = HISTORY_KINDS.find(x => x.id === h.kind) || HISTORY_KINDS[0];
    return `<li><span class="tl-icon">${icon(k.icon)}</span><div><p>${esc(h.text).replace(/\n/g, '<br>')}</p><small>${esc(k.label)} · ${new Date(h.at).toLocaleDateString('fr-BE', { day: 'numeric', month: 'short', year: 'numeric' })}</small></div><button type="button" class="btn-icon" data-del-h="${h.id}" title="Supprimer cette note">${icon('x')}</button></li>`;
  }).join('')}</ol>`;
}

export function openProspectSheet(id) {
  let p = getProspect(id);
  if (!p) return;
  let kind = 'note';
  const isTri = () => p.status === 'tri';

  // Enregistrement différé pendant la saisie ; `flush` enregistre tout de suite ce qui reste en attente.
  let dirty = false;
  const flush = () => {
    save.cancel();
    if (dirty && getProspect(p.id)) {
      const key = keyOf(p.title, p.org, p.link);
      if (key && key !== p.key) { markSeen(p.key); p.key = key; }
      saveProspect(p);
    }
    dirty = false;
  };
  const save = debounce(flush, 600);

  const sheet = openSheet({
    title: p.org || p.title || 'Piste',
    onClose: () => flush(),
    right: `<button type="button" class="btn-icon" data-act="more" title="Autres actions">${icon('more')}</button>`,
  });
  const body = sheet.body;

  function draw() {
    const url = safeUrl(p.link);
    body.innerHTML = `
      <div class="fiche-head">
        <div class="opp-top">${typeTag(p.type)}${scoreDots(p.score)}${deadlineText(p)}</div>
        ${p.summary ? `<p class="fiche-sum">${esc(p.summary)}</p>` : ''}
        ${url ? `<a class="btn btn-sm btn-secondary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon('external')}Ouvrir l'annonce</a>` : ''}
      </div>

      ${isTri() ? `
        <div class="btn-pair tri-actions">
          <button type="button" class="btn btn-secondary btn-lg" data-act="drop">Écarter</button>
          <button type="button" class="btn btn-primary btn-lg" data-act="keep">${icon('check')}Garder</button>
        </div>` : `
        <h3 class="group-label">Statut</h3>
        <div class="seg block seg-status in-sheet">
          ${STATUTS.map(s => `<button type="button" data-status="${s.id}" class="${s.id === p.status ? 'on' : ''}">${esc(s.label)}</button>`).join('')}
        </div>

        <h3 class="group-label">Suivi</h3>
        <div class="list form">
          <label class="field"><span>Prochaine action</span><input data-f="nextAction" placeholder="Ex. : envoyer une proposition" value="${esc(p.nextAction)}"></label>
          <label class="field"><span>Date de relance</span><input data-f="nextDate" type="date" value="${esc(p.nextDate)}"></label>
          <label class="field"><span>Priorité</span><select data-f="score">${[[5, '5 · très prioritaire'], [4, '4'], [3, '3'], [2, '2'], [1, '1 · faible'], [0, 'Non notée']].map(([v, l]) => `<option value="${v}" ${(+p.score || 0) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        </div>
        <div class="chips quick">
          ${RELANCES.map(r => `<button type="button" class="chip sm" data-plus="${r.days}">${esc(r.label.replace('Dans ', '+ '))}</button>`).join('')}
          ${p.nextDate ? '<button type="button" class="chip sm ghost" data-plus="0">Retirer</button>' : ''}
        </div>
        <p class="group-foot" data-next-hint>${p.nextDate ? `Relance ${relDay(p.nextDate)}, le ${fmtDateShort(p.nextDate)}.` : 'Sans date de relance, la piste n\'apparaîtra pas dans « À relancer ».'}</p>

        <div class="sheet-actions tight">
          <button type="button" class="btn btn-secondary" data-act="draft" ${state.settings.anthropicKey ? '' : 'disabled'}>${icon('sparkles')}Rédiger un message</button>
        </div>`}

      <h3 class="group-label">Angle d'approche</h3>
      <div class="list form"><label class="field stack"><textarea data-f="angle" rows="2" placeholder="Ce que vous pouvez leur proposer, par quel bout les aborder">${esc(p.angle)}</textarea></label></div>

      <h3 class="group-label">Contact</h3>
      <div class="list form">
        <label class="field"><span>Nom</span><input data-f="contactName" autocomplete="off" placeholder="Prénom Nom" value="${esc(p.contactName)}"></label>
        <label class="field"><span>Fonction</span><input data-f="contactRole" autocomplete="off" value="${esc(p.contactRole)}"></label>
        <label class="field"><span>E-mail</span><input data-f="email" type="email" autocomplete="off" value="${esc(p.email)}"></label>
        <label class="field"><span>Téléphone</span><input data-f="phone" type="tel" autocomplete="off" value="${esc(p.phone)}"></label>
        <label class="field"><span>Langue</span><select data-f="lang">${LANGS.map(l => opt(l, p.lang)).join('')}</select></label>
      </div>

      ${isTri() ? '' : `
        <h3 class="group-label">Historique</h3>
        <div class="list form">
          <label class="field stack"><textarea data-note rows="2" placeholder="Ce qui s'est dit, ce qui a été envoyé…"></textarea></label>
          <div class="row note-row">
            <span class="chips">${HISTORY_KINDS.map(k => `<button type="button" class="chip sm ${k.id === kind ? 'on' : ''}" data-kind="${k.id}">${icon(k.icon)}${esc(k.label)}</button>`).join('')}</span>
            <button type="button" class="btn btn-sm btn-primary" data-act="note">Ajouter</button>
          </div>
        </div>
        <div data-history>${historyHtml(p)}</div>`}

      <h3 class="group-label">Fiche</h3>
      <div class="list form">
        <label class="field"><span>Intitulé</span><input data-f="title" value="${esc(p.title)}"></label>
        <label class="field"><span>Organisation</span><input data-f="org" value="${esc(p.org)}"></label>
        <label class="field"><span>Type</span><select data-f="type">${TYPES.map(t => opt(t.id, p.type)).join('')}</select></label>
        <label class="field"><span>Nature</span><select data-f="nature">${opt('', p.nature, '—')}${NATURES.map(n => opt(n, p.nature)).join('')}</select></label>
        <label class="field"><span>Lieu</span><input data-f="place" value="${esc(p.place)}"></label>
        <label class="field"><span>Source</span><select data-f="source">${opt('', p.source, '—')}${[...new Set([...SOURCES, p.source].filter(Boolean))].map(s => opt(s, p.source)).join('')}</select></label>
        <label class="field"><span>Lien</span><input data-f="link" type="url" inputmode="url" placeholder="https://…" value="${esc(p.link)}"></label>
        <label class="field"><span>Échéance</span><input data-f="deadline" type="date" value="${esc(p.deadline)}"></label>
        <label class="field stack"><span>Résumé</span><textarea data-f="summary" rows="3">${esc(p.summary)}</textarea></label>
      </div>
      <p class="group-foot">Ajoutée ${new Date(p.createdAt).toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric' })}. Les modifications sont enregistrées automatiquement.</p>
    `;
  }

  body.addEventListener('input', e => {
    const f = e.target.dataset?.f;
    if (!f) return;
    p[f] = f === 'score' ? (+e.target.value || 0) : e.target.value;
    if (f === 'title' || f === 'org') sheet.setTitle(p.org || p.title || 'Piste');
    if (f === 'nextDate') {
      const hint = body.querySelector('[data-next-hint]');
      if (hint) hint.textContent = p.nextDate ? `Relance ${relDay(p.nextDate)}, le ${fmtDateShort(p.nextDate)}.` : 'Sans date de relance, la piste n\'apparaîtra pas dans « À relancer ».';
    }
    dirty = true;
    save();
  });
  body.addEventListener('change', e => {
    if (e.target.dataset?.f && e.target.matches('select')) { flush(); draw(); }
  });

  const commit = () => { dirty = true; flush(); draw(); };

  const onClick = async e => {
    const st = e.target.closest('[data-status]');
    if (st) { p.status = st.dataset.status; if (p.status === 'gagne' || p.status === 'sans-suite') p.nextDate = ''; return commit(); }
    const plus = e.target.closest('[data-plus]');
    if (plus) { p.nextDate = +plus.dataset.plus ? addDays(todayISO(), +plus.dataset.plus) : ''; return commit(); }
    const k = e.target.closest('[data-kind]');
    if (k) { kind = k.dataset.kind; body.querySelectorAll('[data-kind]').forEach(b => b.classList.toggle('on', b === k)); return; }
    const del = e.target.closest('[data-del-h]');
    if (del) { p.history = p.history.filter(h => h.id !== del.dataset.delH); return commit(); }

    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'keep') { flush(); keep(p.id); p = getProspect(p.id); return draw(); }
    if (act === 'drop') { save.cancel(); dirty = false; drop(p.id); return sheet.close(); }
    if (act === 'note') {
      const ta = body.querySelector('[data-note]');
      if (!ta.value.trim()) { ta.focus(); return; }
      flush();
      addHistory(p, kind, ta.value);
      return draw();
    }
    if (act === 'draft') { flush(); return openDraftSheet(p, () => { p = getProspect(p.id) || p; draw(); }); }
    if (act === 'more') {
      const choice = await actionSheet({
        actions: [
          ...(isTri() ? [] : [{ label: 'Remettre dans « À trier »', icon: 'tray', value: 'tri' }]),
          { label: 'Supprimer la piste', icon: 'trash', value: 'delete', destructive: true },
        ],
      });
      if (choice === 'tri') { p.status = 'tri'; commit(); }
      if (choice === 'delete') {
        const ok = await confirmDialog({ title: 'Supprimer cette piste ?', message: 'Son historique sera perdu et elle ne sera plus proposée par la veille.', confirm: 'Supprimer', destructive: true });
        if (!ok) return;
        save.cancel();
        dirty = false;
        const old = deleteProspect(p.id);
        sheet.close();
        toast('Piste supprimée', { duration: 5000, action: { label: 'Annuler', onClick: () => restoreProspect(old) } });
      }
    }
  };
  sheet.el.addEventListener('click', onClick);

  draw();
}

/* ---------- Rédaction d'un message avec Claude ---------- */

function openDraftSheet(p, onLogged) {
  let kind = p.history?.some(h => h.kind === 'email') ? 'relance' : (p.type === 'Besoin exprimé' || p.type === 'Marché public') ? 'reponse' : 'premier';
  let draft = null;
  let busy = false;
  let error = '';

  const sheet = openSheet({ title: 'Rédiger un message' });
  const body = sheet.body;

  function draw() {
    body.innerHTML = `
      <div class="seg block">${MESSAGE_KINDS.map(k => `<button type="button" data-kind="${k.id}" class="${k.id === kind ? 'on' : ''}">${esc(k.label)}</button>`).join('')}</div>
      <div class="list form" style="margin-top:12px">
        <label class="field stack"><span>Consigne (facultatif)</span><textarea data-brief rows="2" placeholder="Ex. : mentionner notre rencontre à Bruxelles, proposer un appel la semaine prochaine">${esc(body.querySelector('[data-brief]')?.value || '')}</textarea></label>
      </div>
      <p class="group-foot">Destinataire : ${esc(p.contactName || 'contact inconnu')}${p.email ? ` (${esc(p.email)})` : ''} · langue : ${esc(p.lang)}. Le message s'appuie sur la fiche et sur votre offre.</p>
      <div class="sheet-actions tight"><button type="button" class="btn btn-primary" data-act="go" ${busy ? 'disabled' : ''}>${busy ? spinner('light') : icon('sparkles')}${draft ? 'Rédiger une autre version' : 'Rédiger'}</button></div>
      ${error ? `<div class="banner">${icon('alert')}<span>${esc(error)}</span></div>` : ''}
      ${draft ? `
        <h3 class="group-label">Brouillon à relire</h3>
        <div class="list form">
          <label class="field"><span>Objet</span><input data-subject value="${esc(draft.subject)}"></label>
          <label class="field stack"><textarea data-body rows="12" class="draft-body">${esc(draft.body)}</textarea></label>
        </div>
        <div class="sheet-actions">
          <div class="btn-pair">
            <button type="button" class="btn btn-secondary" data-act="copy">${icon('copy')}Copier</button>
            <button type="button" class="btn btn-secondary" data-act="mail">${icon('mail')}Ouvrir dans la messagerie</button>
          </div>
          <button type="button" class="btn btn-primary" data-act="log">${icon('check')}Noter comme envoyé</button>
        </div>
        <p class="group-foot">Rien n'est envoyé depuis l'application : relisez, puis envoyez le message depuis votre messagerie.</p>` : ''}
    `;
  }

  const current = () => ({ subject: body.querySelector('[data-subject]')?.value || '', body: body.querySelector('[data-body]')?.value || '' });

  sheet.el.addEventListener('click', async e => {
    const k = e.target.closest('[data-kind]');
    if (k) { kind = k.dataset.kind; return draw(); }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'go') {
      const brief = body.querySelector('[data-brief]')?.value || '';
      busy = true; error = ''; draw();
      try { draft = await redigerMessage(p, kind, brief); } catch (err) { error = err.message; }
      busy = false;
      if (!sheet.closed) draw();
    }
    if (act === 'copy') {
      const d = current();
      toast((await copyText(`${d.subject}\n\n${d.body}`)) ? 'Message copié' : 'Copie impossible : sélectionnez le texte à la main', { type: 'success' });
    }
    if (act === 'mail') {
      const d = current();
      location.href = `mailto:${encodeURIComponent(p.email || '')}?subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`;
    }
    if (act === 'log') {
      const d = current();
      const fresh = getProspect(p.id);
      if (!fresh) return sheet.close();
      if (fresh.status === 'piste') fresh.status = 'contact';
      if (!fresh.nextDate || fresh.nextDate <= todayISO()) { fresh.nextDate = addDays(todayISO(), 7); fresh.nextAction = 'Relancer si pas de réponse'; }
      addHistory(fresh, 'email', `${MESSAGE_KINDS.find(x => x.id === kind).label} envoyé : « ${d.subject} »\n${d.body}`);
      toast(`Noté · relance le ${fmtDateShort(fresh.nextDate)}`, { type: 'success' });
      sheet.close();
      onLogged?.();
    }
  });

  draw();
}
