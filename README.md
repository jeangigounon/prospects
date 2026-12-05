# Prospects

Veille commerciale et suivi des prospects, dans le navigateur. Même principe que l'application des notes de frais : un site statique sur GitHub Pages, sans serveur. Les données restent sur l'appareil et, si la synchronisation est activée, dans un Gist secret du compte GitHub.

## Ce que fait l'application

- **Veille** : elle lit les nouveaux marchés publics européens (fichier `data/ted.json`, mis à jour chaque matin par GitHub) et les e-mails d'alerte du dossier Outlook « Veille ». Claude note chaque opportunité de 1 à 5 par rapport à l'offre décrite dans Réglages, la résume et propose un angle d'approche.
- **À trier** : les nouveautés, de la plus pertinente à la moins pertinente. « Garder » envoie la piste dans le pipeline, « Écarter » la fait disparaître pour de bon.
- **Pipeline** : Piste → Contact pris → Proposition envoyée → Gagné (ou Sans suite). Chaque piste a une prochaine action, une date de relance et un historique.
- **Accueil** : les relances en retard, celles des sept prochains jours, les dates limites de remise d'offre, les pistes sans prochaine action.
- **Rédaction** : Claude prépare un premier message, une réponse à une annonce ou une relance, à copier ou à ouvrir dans la messagerie.
- **Export** : un fichier CSV aux colonnes de la base Notion des clients.

## Mise en ligne

1. Créer un dépôt public sur GitHub (par exemple `prospects`) et y déposer tout le contenu de ce dossier, y compris le dossier caché `.github`.
2. Dans le dépôt : **Settings → Pages → Deploy from a branch → `main` / `(root)`**. L'application est alors à l'adresse `https://<compte>.github.io/prospects/`.
3. **Settings → Actions → General → Workflow permissions → Read and write permissions**, pour que la veille puisse enregistrer `data/ted.json`.
4. Onglet **Actions → Veille des marchés publics → Run workflow** pour un premier relevé. Il tourne ensuite seul, tous les matins.

## Réglages, une fois l'application ouverte

1. **Mon offre** : importer le fichier de pistes de départ (Réglages → Importer une sauvegarde ou des pistes), ou décrire l'offre à la main.
2. **Claude** : coller une clé API (console.anthropic.com → API Keys).
3. **Outlook** : suivre « Comment connecter Outlook ? ». Il faut ajouter l'adresse de l'application comme URI de redirection de type *Application monopage (SPA)* et l'autorisation déléguée `Mail.Read`.
4. **Synchronisation** : coller un jeton GitHub limité à l'autorisation `gist`.
5. **Téléphone** : afficher le QR code de configuration et le scanner, puis « Sur l'écran d'accueil ».

## Alertes à faire arriver dans le dossier « Veille »

L'application ne lit que ce dossier. Créer les alertes sur l'adresse de veille, avec une règle Outlook qui les y range :

- LinkedIn Emplois : recherches enregistrées avec alerte quotidienne.
- Malt, Comet, Upwork : notifications de missions.
- EuroBrussels, Euractiv Jobs : alertes par mots-clés.
- e-Procurement (marchés publics belges) : profil de recherche avec envoi par e-mail.
- Lettres d'information utiles.

Un texte isolé (annonce, e-mail, liste de structures) s'ajoute par **Nouvelle piste → Coller un texte**.

## Régler la veille des marchés publics

`veille/ted_config.json` : codes CPV surveillés, pays des acheteurs (codes ISO à trois lettres) et nombre de jours couverts. Seuls les avis de marché et les avis de préinformation sont gardés ; les avis d'attribution sont ignorés. Pour tester sur un ordinateur : `bash veille/ted.sh` (il faut `curl` et `jq`).

## Organisation du code

- `index.html`, `css/`, `js/` : l'application (modules JavaScript, sans étape de compilation).
- `js/views/` : les écrans. `js/store.js` : les données. `js/ai.js` : les appels à Claude. `js/outlook.js` : la lecture des e-mails. `js/sync.js` : la synchronisation par Gist.
- `veille/`, `.github/workflows/veille.yml`, `data/ted.json` : le relevé quotidien des marchés publics.
- `sw.js` : cache hors ligne. Changer `VERSION` après une modification pour forcer la mise à jour.

Aucune clé, aucune piste et aucune description d'offre ne figurent dans ce dépôt.
