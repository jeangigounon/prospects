// Réglages : offre, Claude, sources de la veille, synchronisation, téléphone, sauvegarde.

import { state, saveSettings, activeProspects } from '../store.js';
import { esc, icon, toast, debounce, openSheet, confirmDialog, timeAgo, spinner, pickFile, copyText } from '../ui.js';
import { MODELS, testClaudeKey } from '../ai.js';
import { redirectUri, msAccount, msSignIn, msSignOut } from '../outlook.js';
import { syncNow } from '../sync.js';
import { tedFile } from '../veille.js';
import { setupLink, qrSvg, exportBackup, importFile, exportCsv } from '../transfer.js';
import { PROFIL_EXEMPLE } from '../fields.js';

export const deps = ['settings', 'sync'];

export function onStoreChange(what, detail, page) {
  // Pas de rafraîchissement complet pendant la saisie (le champ perdrait le focus).
  if (what === 'sync') { const el = page.querySelector('[data-sync-status]'); if (el) el.innerHTML = syncStatusHtml(); return true; }
  if (page.contains(document.activeElement) && document.activeElement.matches('input, textarea, select')) return true;
  return false;
}

function syncStatusHtml() {
  const s = state.settings;
  if (!s.ghToken) return '<span class="status-dot"></span>Désactivée';
  if (state.sync.status === 'syncing') return `${spinner()}Synchronisation…`;
  if (state.sync.status === 'error') return `<span class="status-dot err"></span>${esc(state.sync.message)}`;
  return `<span class="status-dot ok"></span>Synchronisé ${timeAgo(s.lastSync)}`;
}

const modelSelect = (key, cur) => `<select data-s="${key}">${MODELS.map(m => `<option value="${m.id}" ${m.id === cur ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select>`;

export function render(page) {
  const s = state.settings;
  const account = msAccount();
  const ghTokenUrl = 'https://github.com/settings/tokens/new?scopes=gist&description=Prospects';

  page.innerHTML = `
    <header class="page-head"><div><h1 class="large-title">Réglages</h1></div></header>

    <h3 class="group-label">Mon offre</h3>
    <div class="list form">
      <label class="field"><span>Nom</span><input data-s="userName" autocomplete="name" placeholder="Prénom Nom (signature des messages)" value="${esc(s.userName)}"></label>
      <label class="field stack"><span>Description de l'offre</span><textarea data-s="profil" rows="9" placeholder="${esc(PROFIL_EXEMPLE)}">${esc(s.profil)}</textarea></label>
    </div>
    <p class="group-foot">C'est sur ce texte que Claude note chaque opportunité de 1 à 5 et rédige vos messages : plus il est précis, meilleur est le tri. Il est synchronisé entre vos appareils, jamais publié.</p>

    <h3 class="group-label">Claude</h3>
    <div class="list form">
      <label class="field"><span>Clé API</span><input data-s="anthropicKey" type="password" autocomplete="off" spellcheck="false" placeholder="sk-ant-…" value="${esc(s.anthropicKey)}"></label>
      <label class="field"><span>Modèle du tri</span>${modelSelect('modelTri', s.modelTri)}</label>
      <label class="field"><span>Modèle de rédaction</span>${modelSelect('modelRedaction', s.modelRedaction)}</label>
      <div class="row"><span class="row-sub">Tri : ${esc(MODELS.find(m => m.id === s.modelTri)?.hint || '')}</span><button type="button" class="btn btn-sm btn-secondary" data-act="test-key" ${s.anthropicKey ? '' : 'disabled'}>Tester la clé</button></div>
    </div>
    <p class="group-foot">Créez une clé sur <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">console.anthropic.com</a> (rubrique API Keys) : vous pouvez réutiliser celle des notes de frais. Elle reste enregistrée sur cet appareil. Le tri lit beaucoup de texte chaque jour, la rédaction écrit peu : d'où deux modèles distincts.</p>

    <h3 class="group-label">Veille</h3>
    <div class="list form">
      <label class="field"><span>Note minimale</span><select data-s="scoreMin" data-num>${[1, 2, 3, 4].map(n => `<option value="${n}" ${n === s.scoreMin ? 'selected' : ''}>${n} sur 5${n === 1 ? ' (tout garder)' : ''}</option>`).join('')}</select></label>
      <label class="field"><span>Lancer la veille à l'ouverture</span><span class="switch"><input type="checkbox" data-s="autoVeille" ${s.autoVeille ? 'checked' : ''}><span></span></span></label>
      <div class="row"><span class="row-sub" data-ted>${spinner()}Marchés publics…</span></div>
    </div>
    <p class="group-foot">Les opportunités notées sous la note minimale ne sont pas proposées. Les marchés publics européens (TED) sont relevés chaque matin par GitHub pour la Belgique, la France et le Luxembourg ; les codes CPV se règlent dans le fichier <code>veille/ted_config.json</code> du dépôt.</p>

    <h3 class="group-label">Alertes Outlook · dossier de veille</h3>
    <div class="list form">
      <label class="field"><span>ID d'application</span><input data-s="msClientId" autocomplete="off" spellcheck="false" placeholder="00000000-0000-0000-0000-000000000000" value="${esc(s.msClientId)}"></label>
      <label class="field"><span>Organisation</span><input data-s="msTenant" autocomplete="off" spellcheck="false" placeholder="votre-domaine.be" value="${esc(s.msTenant)}"></label>
      <label class="field"><span>Adresse</span><input data-s="msLoginHint" type="email" autocomplete="email" spellcheck="false" placeholder="vous@votre-domaine.be" value="${esc(s.msLoginHint)}"></label>
      <label class="field"><span>Dossier</span><input data-s="mailFolder" autocomplete="off" placeholder="Veille" value="${esc(s.mailFolder)}"></label>
      <div class="row">
        <span class="row-main">${account ? `<span class="row-title">${esc(account.name || account.email)}</span><span class="row-sub">${esc(account.email)} · connecté</span>` : '<span class="row-sub">Non connecté</span>'}</span>
        ${account ? '<button type="button" class="btn btn-sm btn-secondary" data-act="ms-out">Se déconnecter</button>' : `<button type="button" class="btn btn-sm btn-primary" data-act="ms-in" ${s.msClientId ? '' : 'disabled'}>Se connecter</button>`}
      </div>
    </div>
    <p class="group-foot">L'application lit, sans rien modifier, les e-mails du dossier où arrivent vos alertes (LinkedIn, Malt, e-Procurement, lettres d'information). Elle ne peut ni envoyer ni supprimer de message.</p>
    <details class="help">
      <summary>${icon('info')}Comment connecter Outlook ?</summary>
      <ol>
        <li>Ouvrez <a href="https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade" target="_blank" rel="noopener">entra.microsoft.com → Inscriptions d'applications</a>. Vous pouvez reprendre l'application déjà créée pour les notes de frais, ou cliquer sur <em>Nouvelle inscription</em> (nom : « Prospects », comptes de cet annuaire uniquement).</li>
        <li>Dans <em>Authentification</em>, ajoutez une URI de redirection de type <em>Application monopage (SPA)</em> :<br><code class="code" data-copy>${esc(redirectUri())}</code></li>
        <li>Dans <em>Autorisations de l'API</em>, ajoutez <em>Microsoft Graph › Autorisations déléguées › Mail.Read</em>.</li>
        <li>Copiez l'<em>ID d'application (client)</em> ci-dessus, indiquez votre domaine et votre adresse, puis « Se connecter ». Avec un compte personnel (outlook.com, hotmail, live), laissez « Organisation » vide : l'adresse suffit.</li>
        <li>Microsoft redemande une connexion après 24 heures sans utilisation : la veille vous le signale, un clic suffit.</li>
      </ol>
    </details>

    <h3 class="group-label">Synchronisation PC ↔ téléphone</h3>
    <div class="list form">
      <label class="field"><span>Jeton GitHub</span><input data-s="ghToken" type="password" autocomplete="off" spellcheck="false" placeholder="ghp_…" value="${esc(s.ghToken)}"></label>
      <div class="row"><span class="row-sub sync-status" data-sync-status>${syncStatusHtml()}</span><button type="button" class="btn btn-sm btn-secondary" data-act="sync" ${s.ghToken ? '' : 'disabled'}>${icon('sync')}Synchroniser</button></div>
    </div>
    <p class="group-foot">Vos pistes, leur historique et la description de votre offre sont copiés dans un Gist secret de votre compte GitHub : non listé, accessible seulement avec son lien. Vous pouvez réutiliser le jeton des notes de frais, ou <a href="${ghTokenUrl}" target="_blank" rel="noopener">créer un jeton</a> avec uniquement l'autorisation « gist ».</p>

    <h3 class="group-label">Configurer mon téléphone</h3>
    <div class="list">
      <button type="button" class="row row-btn" data-act="qr">
        <span class="att-icon">${icon('qr')}</span>
        <span class="row-main"><span class="row-title">Afficher le QR code de configuration</span><span class="row-sub">Scannez-le avec le téléphone : clé Claude, synchronisation et Outlook sont copiés.</span></span>
        ${icon('chevronRight', 'chev')}
      </button>
    </div>
    <details class="help">
      <summary>${icon('phone')}Installer l'application sur l'iPhone</summary>
      <ol>
        <li>Ouvrez ce site dans Safari.</li>
        <li>Touchez ${icon('share')} <em>Partager</em>, puis <em>Sur l'écran d'accueil</em>.</li>
        <li>L'icône « Prospects » s'ouvre en plein écran et affiche en pastille le nombre de relances et de nouveautés.</li>
      </ol>
    </details>

    <h3 class="group-label">Sauvegarde et export</h3>
    <div class="list">
      <button type="button" class="row row-btn" data-act="export"><span class="att-icon">${icon('download')}</span><span class="row-main"><span class="row-title">Exporter une sauvegarde</span><span class="row-sub">Toutes les pistes, leur historique et votre offre (.json)</span></span></button>
      <button type="button" class="row row-btn" data-act="import"><span class="att-icon">${icon('upload')}</span><span class="row-main"><span class="row-title">Importer une sauvegarde ou des pistes</span><span class="row-sub">Les pistes déjà présentes sont conservées</span></span></button>
      <button type="button" class="row row-btn" data-act="csv"><span class="att-icon xl">${icon('table')}</span><span class="row-main"><span class="row-title">Exporter le pipeline pour Notion</span><span class="row-sub">Fichier CSV aux colonnes de la base « Clients et prospects »</span></span></button>
    </div>
    <p class="group-foot">${activeProspects().length} piste${activeProspects().length > 1 ? 's' : ''} sur cet appareil · ${Object.keys(state.seen).length} offre${Object.keys(state.seen).length > 1 ? 's' : ''} déjà vue${Object.keys(state.seen).length > 1 ? 's' : ''} ou écartée${Object.keys(state.seen).length > 1 ? 's' : ''}.</p>
  `;

  tedFile().then(f => {
    const el = page.querySelector('[data-ted]');
    if (!el) return;
    const when = f.generatedAt ? timeAgo(new Date(f.generatedAt).getTime()) : 'date inconnue';
    el.innerHTML = `<span class="status-dot ${f.notices?.length ? 'ok' : ''}"></span>Marchés publics : ${f.notices?.length || 0} avis en cours, relevés ${when}`;
  }).catch(() => {
    const el = page.querySelector('[data-ted]');
    if (el) el.innerHTML = '<span class="status-dot err"></span>Fichier des marchés publics introuvable : la tâche GitHub n\'a pas encore tourné.';
  });

  const saveField = debounce((key, value) => saveSettings({ [key]: value }), 400);
  page.oninput = e => {
    const el = e.target;
    if (!el.dataset?.s || el.matches('select, [type="checkbox"]')) return;
    saveField(el.dataset.s, el.value.trim() === '' ? '' : (el.matches('textarea') ? el.value : el.value.trim()));
  };
  page.onchange = e => {
    const el = e.target;
    if (!el.dataset?.s) return;
    if (el.matches('[type="checkbox"]')) return saveSettings({ [el.dataset.s]: el.checked });
    if (el.matches('select')) { saveSettings({ [el.dataset.s]: 'num' in el.dataset ? +el.value : el.value }); return render(page); }
    saveField.flush(el.dataset.s, el.matches('textarea') ? el.value : el.value.trim());
    if (el.dataset.s === 'ghToken' && el.value.trim()) syncNow();
  };

  page.onclick = async e => {
    const code = e.target.closest('[data-copy]');
    if (code) return toast((await copyText(code.textContent)) ? 'Adresse copiée' : 'Copie impossible', { type: 'success' });
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    try {
      if (act === 'test-key') {
        const btn = e.target.closest('button');
        btn.disabled = true;
        try { await testClaudeKey(); toast('Clé valide', { type: 'success' }); } finally { btn.disabled = false; }
      }
      if (act === 'ms-in') await msSignIn();
      if (act === 'ms-out') { msSignOut(); render(page); }
      if (act === 'sync') { const ok = await syncNow(); if (ok) toast('Synchronisé', { type: 'success' }); }
      if (act === 'export') exportBackup();
      if (act === 'csv') { const n = exportCsv(); toast(`${n} piste${n > 1 ? 's' : ''} exportée${n > 1 ? 's' : ''}`, { type: 'success' }); }
      if (act === 'import') {
        const file = await pickFile('application/json,.json');
        if (!file) return;
        const res = await importFile(file);
        toast(`${res.added} piste${res.added > 1 ? 's' : ''} ajoutée${res.added > 1 ? 's' : ''}${res.profil ? ' · offre mise à jour' : ''}`, { type: 'success', duration: 5000 });
        render(page);
      }
      if (act === 'qr') {
        const ok = await confirmDialog({ title: 'Afficher le QR code ?', message: 'Il contient votre clé Claude et votre jeton GitHub : ne le montrez pas et ne le photographiez pas pour le partager.', confirm: 'Afficher' });
        if (!ok) return;
        const svg = await qrSvg(setupLink());
        openSheet({ title: 'Configurer le téléphone', body: `<div class="qr-box"><div class="qr">${svg}</div><ol class="qr-steps"><li>Ouvrez l'appareil photo du téléphone et visez ce code.</li><li>Touchez le lien qui s'affiche, puis « Configurer ».</li><li>Vos pistes arrivent par la synchronisation.</li></ol></div>` });
      }
    } catch (err) {
      toast(err.message, { type: 'error', duration: 7000 });
    }
  };
}
