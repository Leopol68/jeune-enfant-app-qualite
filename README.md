# Audit qualité EAJE

Application web (PWA) pour auditer la qualité d'accueil des crèches sur iPad, hors ligne, et produire un rapport d'audit.

## Contenu

- `web/` : l'application, sans étape de build (HTML, CSS, JavaScript natif).
- `grille/` : la grille d'audit (trame CNAF, 6 axes, 19 critères) en JSON et en version lisible. La copie utilisée par l'application est `web/data/grille-cnaf-v1.json`.
- `tests/e2e.mjs` : test de bout en bout au format iPad (Playwright).
- `worker/` : petit serveur (Cloudflare Worker) qui rédige la synthèse avec l'IA. Mise en service : `worker/README.md`.

## Fonctionnement

- Les audits et les photos sont stockés **sur l'appareil uniquement** (IndexedDB). Rien n'est envoyé sur Internet.
- L'application fonctionne sans réseau une fois ouverte une première fois (service worker).
- Socle commun de critères : modifiable sur l'accueil (enregistré sur l'iPad, exportable). Sans modification, c'est la grille CNAF fournie.
- « Ma liste de critères » (accueil) : liste composée par la consultante, exportable. Au départ, 132 critères reformulés d'après le référentiel national 2025 (`web/data/liste-criteres-v1.json`, fiche d'origine dans `source`). Ajouter un critère au socle ou à un audit, c'est le choisir dans cette liste ; il y est copié.
- Chaque audit part d'une copie du socle, ou des critères d'un audit précédent, puis s'adapte à la crèche (« Adapter les critères » dans l'évaluation). Modifier le socle ne change pas les audits existants. Un critère retiré garde sa note, qui ne compte plus.
- Chaque audit s'ouvre sur un sous-menu : Protocoles, Évaluation globale (grille, synthèse, rapport), Infos générales, Quiz.
- Liste des protocoles (également celle des quiz) : `web/js/protocoles.js`.
- Le contenu des quiz n'est **pas** dans ce dépôt public : il s'importe une fois sur l'iPad (écran « Quiz », fichier JSON au format `quiz-eaje`). Les liens Kahoot se saisissent sur le même écran ou viennent du fichier (champ `kahoot`).
- Les photos sont réduites à 1600 px (JPEG) dès la prise de vue.
- Rapport PDF généré sur l'iPad, hors ligne (onglet « Rapport PDF » d'un audit), avec [pdfmake](https://github.com/bpampuch/pdfmake) 0.2.23 (licence MIT, copié dans `web/vendor/pdfmake/`). Logo et nom de la consultante : « Paramètres du rapport » sur l'accueil.
- PDF des protocoles : bouton sur l'écran « Protocoles » d'un audit. Liste des protocoles avec leur statut, générée hors ligne.
- Sauvegarde : bouton « Exporter » (fichier `.json` avec photos), à ranger dans Fichiers ou iCloud Drive. « Importer » le restaure.

## Développement

```sh
npm install
npm start          # http://localhost:8080
npm test           # dans un autre terminal, serveur lancé
```

À chaque modification des fichiers de `web/`, incrémenter `CACHE` dans `web/sw.js` pour que les iPad récupèrent la nouvelle version.

## Mise en ligne

Le workflow `.github/workflows/pages.yml` publie `web/` sur GitHub Pages à chaque push sur `main`.
Prérequis : dans *Settings > Pages*, choisir la source « GitHub Actions ». GitHub Pages sur un dépôt privé demande un compte GitHub payant.

## Installation sur iPad

Ouvrir l'adresse dans Safari, puis Partager > « Sur l'écran d'accueil ». Utiliser ensuite l'icône installée : les données y sont mieux protégées contre l'effacement automatique de Safari.
