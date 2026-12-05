// Listes de référence : types d'opportunité, statuts du pipeline, sources.

export const TYPES = [
  { id: 'Besoin exprimé', short: 'Besoin', color: '#248a3d', hint: 'Une structure cherche explicitement quelqu\'un' },
  { id: 'Marché public', short: 'Marché', color: '#0a6cc4', hint: 'Appel d\'offres' },
  { id: 'Partenaire', short: 'Partenaire', color: '#8944ab', hint: 'Institut ou agence qui peut sous-traiter' },
  { id: 'Cible', short: 'Cible', color: '#c45100', hint: 'Structure dans la cible, sans besoin déclaré' },
  { id: 'Autre', short: 'Autre', color: '#8e8e93', hint: '' },
];
export const TYPE_IDS = TYPES.map(t => t.id);
export const typeOf = id => TYPES.find(t => t.id === id) || TYPES[TYPES.length - 1];

// Mêmes valeurs que la colonne « Type » de la base Notion « Clients et prospects ».
export const NATURES = ['Parti politique', 'Institution', 'Entreprise', 'Agence', 'Association', 'Autre'];

// « tri » = arrivé par la veille, pas encore gardé ni écarté. `notion` : statut équivalent dans Notion.
export const STATUTS = [
  { id: 'piste', label: 'Piste', notion: 'Piste' },
  { id: 'contact', label: 'Contact pris', notion: 'Contact pris' },
  { id: 'proposition', label: 'Proposition envoyée', notion: 'Proposition envoyée' },
  { id: 'gagne', label: 'Gagné', notion: 'En cours' },
  { id: 'sans-suite', label: 'Sans suite', notion: 'Sans suite' },
];
export const OPEN_STATUTS = ['piste', 'contact', 'proposition'];
export const statutOf = id => STATUTS.find(s => s.id === id) || null;

export const SOURCES = ['LinkedIn', 'Malt', 'TED', 'e-Procurement', 'EuroBrussels', 'Euractiv', 'Newsletter', 'Réseau', 'Recherche', 'Autre e-mail', 'Autre'];
export const LANGS = ['FR', 'EN', 'NL'];

export const HISTORY_KINDS = [
  { id: 'note', label: 'Note', icon: 'pencil' },
  { id: 'email', label: 'E-mail', icon: 'mail' },
  { id: 'appel', label: 'Appel', icon: 'call' },
  { id: 'rdv', label: 'Rendez-vous', icon: 'calendar' },
];

export const RELANCES = [
  { label: 'Dans 3 jours', days: 3 },
  { label: 'Dans 1 semaine', days: 7 },
  { label: 'Dans 2 semaines', days: 14 },
  { label: 'Dans 1 mois', days: 30 },
  { label: 'Dans 3 mois', days: 90 },
];

export const PROFIL_EXEMPLE = `Décrivez votre offre en quelques lignes : c'est sur ce texte que Claude note chaque opportunité.
- Qui vous êtes et ce que vous vendez (méthodes, livrables).
- Vos cibles (types de structures, secteurs).
- Vos zones et langues de travail.
- Ce qui ne vous intéresse pas.`;
