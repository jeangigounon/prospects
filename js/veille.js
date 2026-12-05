// La veille : marchés publics (fichier data/ted.json, mis à jour chaque matin par GitHub) et alertes du dossier Outlook.
// Chaque nouveauté est notée par Claude, dédoublonnée, puis déposée dans « À trier ».

import { state, emit, saveSettings, keyOf, isKnown, markSeen, newProspect, addProspects, readMails, markMail } from './store.js';
import { triEmail, triTed } from './ai.js';
import { msAccount, veilleMessages } from './outlook.js';

const MAX_MAIL = 150000; // au-delà, l'e-mail est coupé et le rapport le signale

function setStep(step) {
  state.veille = { running: true, step };
  emit('veille');
}

export function sourceFromSender(address) {
  const a = String(address || '').toLowerCase();
  if (a.includes('linkedin')) return 'LinkedIn';
  if (a.includes('malt')) return 'Malt';
  if (a.includes('publicprocurement') || a.includes('bosa') || a.includes('e-procurement')) return 'e-Procurement';
  if (a.includes('ted.europa') || a.includes('publications.europa')) return 'TED';
  if (a.includes('eurobrussels')) return 'EuroBrussels';
  if (a.includes('euractiv')) return 'Euractiv';
  return 'Autre e-mail';
}

export async function tedFile() {
  const res = await fetch(`data/ted.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Fichier des marchés publics introuvable (erreur ${res.status}).`);
  return res.json();
}

// Transforme les opportunités notées en pistes « À trier ». Renvoie le nombre de pistes ajoutées.
export function deposer(opps, source) {
  const fresh = [];
  const keys = [];
  for (const o of opps) {
    const key = keyOf(o.titre, o.organisation, o.lien);
    if (isKnown(key) || keys.includes(key)) continue;
    keys.push(key);
    if (o.score < state.settings.scoreMin) continue;
    fresh.push(newProspect({
      key,
      title: o.titre,
      org: o.organisation,
      type: o.type,
      place: o.lieu,
      link: o.lien,
      source,
      score: o.score,
      summary: o.resume,
      angle: o.angle,
      deadline: o.echeance,
      status: 'tri',
    }));
  }
  // Les offres sous le seuil sont mémorisées aussi : elles ne seront pas relues demain.
  markSeen(keys.filter(k => !fresh.some(p => p.key === k)));
  addProspects(fresh);
  return fresh.length;
}

let running = null;

export function runVeille() {
  if (running) return running;
  running = (async () => {
    const report = { at: Date.now(), added: 0, ted: null, mails: null, errors: [] };
    try {
      if (!state.settings.anthropicKey) throw new Error('Ajoutez votre clé API Claude dans Réglages pour lancer la veille.');

      // 1. Marchés publics européens
      setStep('Marchés publics européens…');
      try {
        const file = await tedFile();
        const fresh = (file.notices || []).filter(a => !isKnown(keyOf(a.titre, a.acheteur, a.lien)));
        report.ted = { total: (file.notices || []).length, fresh: fresh.length, generatedAt: file.generatedAt || '' };
        if (fresh.length) {
          setStep(`Lecture de ${fresh.length} avis de marché…`);
          report.added += deposer(await triTed(fresh), 'TED');
        }
      } catch (err) {
        report.errors.push(`Marchés publics : ${err.message}`);
      }

      // 2. Alertes reçues dans Outlook
      if (msAccount()) {
        setStep('Alertes Outlook…');
        try {
          const last = state.settings.lastMailAt ? new Date(new Date(state.settings.lastMailAt).getTime() - 3600000) : new Date(Date.now() - 3 * 86400000);
          const all = await veilleMessages(state.settings.mailFolder || 'Veille', last.toISOString().replace(/\.\d+Z$/, 'Z'));
          const done = readMails();
          const todo = all.filter(m => !done[m.id]);
          report.mails = { total: all.length, fresh: todo.length };
          let latest = state.settings.lastMailAt;
          for (let i = 0; i < todo.length; i++) {
            const m = todo[i];
            setStep(`Lecture des alertes : ${i + 1} sur ${todo.length}…`);
            try {
              if (m.body.length > MAX_MAIL) report.errors.push(`E-mail « ${m.subject} » très long : seuls les ${MAX_MAIL.toLocaleString('fr-BE')} premiers caractères ont été lus.`);
              const opps = await triEmail(m.subject, m.from, m.body.slice(0, MAX_MAIL));
              report.added += deposer(opps, sourceFromSender(m.from));
              markMail(m.id);
              if (!latest || m.receivedAt > latest) latest = m.receivedAt;
            } catch (err) {
              report.errors.push(`E-mail « ${m.subject} » : ${err.message}`);
              if (/clé api|crédit/i.test(err.message)) break;
            }
          }
          if (latest && latest !== state.settings.lastMailAt) saveSettings({ lastMailAt: latest });
        } catch (err) {
          report.errors.push(err.needsLogin ? err.message : `Outlook : ${err.message}`);
        }
      }
    } catch (err) {
      report.errors.push(err.message);
    } finally {
      saveSettings({ lastVeille: report.at, lastReport: report });
      state.veille = { running: false, step: '' };
      emit('veille', { report });
      running = null;
    }
    return report;
  })();
  return running;
}

// À l'ouverture : une veille par demi-journée au plus, si la clé Claude est renseignée.
export function autoVeille() {
  const s = state.settings;
  if (!s.autoVeille || !s.anthropicKey || state.veille.running) return;
  if (Date.now() - (s.lastVeille || 0) < 6 * 3600000) return;
  runVeille();
}
