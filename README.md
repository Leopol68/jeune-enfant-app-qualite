# Audit qualité EAJE

Application web (PWA) pour auditer la qualité d'accueil des crèches sur iPad, hors ligne, et produire un rapport d'audit.

## Contenu

- `web/` : l'application, sans étape de build (HTML, CSS, JavaScript natif).
- `web/data/grille-v2.json` : la grille de départ, 74 critères. `grille/grille-v2.md` en donne la version lisible, avec les critères d'origine que chacun remplace.
- `tests/e2e.mjs` : test de bout en bout au format iPad (Playwright).
- `worker/` : petit serveur (Cloudflare Worker) qui rédige la synthèse avec l'IA. Mise en service : `worker/README.md`.
- `plateforme/` : l'appli des équipes et l'espace d'Edith, qui intègre l'outil d'audit dans `/audits/`.

## Fonctionnement

- Un audit a deux écrans. **Visite** : les critères, rangés par moment (arrivée, repas, sommeil…), notés de 1 à 4 ou « Non vu », avec commentaire et photos si besoin. **Bilan et rapport** : notes par axe, points à travailler, points forts, textes et PDF.
- « Ma grille » est la bibliothèque complète, prévue pour plusieurs centaines de critères. Chacun a un moment, un axe du rapport et un rang (essentiel ou complémentaire). Edith y cherche, reclasse par lot, colle des listes et repère les doublons possibles. Un critère sans moment ou sans axe reste « à classer » et n'est pas proposé dans les audits.
- Au départ d'un audit, on choisit les moments à auditer. Les critères essentiels sont cochés d'avance, les autres se cochent au besoin. L'audit garde une copie de ses critères : modifier la grille ne le change pas. Un critère noté puis décoché garde sa note, qui revient s'il est recoché.
- Un nouvel audit d'une crèche déjà auditée propose de reprendre ses critères.
- L'appli refuse un critère identique et signale les critères proches pendant la saisie.
- Les protocoles, les quiz et la fiche des crèches sont dans `plateforme/`, pas ici. L'onglet « Audits » d'une crèche ouvre `#/creche/<id>/<nom>/<ville>`.
- Les audits et les photos sont stockés **sur l'appareil uniquement** (IndexedDB). Seule la rédaction par l'IA, à la demande, envoie les notes et commentaires.
- Dans `plateforme/`, le bilan propose « Créer les actions à suivre » : les points à travailler passent dans le plan d'actions de la crèche (`web/js/plan.js`).
- L'application fonctionne sans réseau une fois ouverte une première fois (service worker).
- Les photos sont réduites à 1600 px (JPEG) dès la prise de vue.
- Rapport PDF généré sur l'appareil, hors ligne, avec [pdfmake](https://github.com/bpampuch/pdfmake) 0.2.23 (licence MIT, copié dans `web/vendor/pdfmake/`).
- « Sauvegarder tout » crée un seul fichier (audits, photos, grille, identité du rapport, sans le code d'accès IA). « Restaurer » le relit.

## Développement

```sh
npm install
npm start          # http://localhost:8080
npm test           # dans un autre terminal, serveur lancé
```

À chaque modification des fichiers de `web/`, incrémenter `CACHE` dans `web/sw.js` pour que les iPad récupèrent la nouvelle version.

## Mise en ligne

Le workflow `.github/workflows/pages.yml` publie la version de démonstration de `plateforme/`, outil d'audit compris, sur GitHub Pages à chaque push sur `main`.
Prérequis : dans *Settings > Pages*, choisir la source « GitHub Actions ». GitHub Pages sur un dépôt privé demande un compte GitHub payant.

## Installation sur iPad

Ouvrir l'adresse dans Safari, puis Partager > « Sur l'écran d'accueil ». Utiliser ensuite l'icône installée : les données y sont mieux protégées contre l'effacement automatique de Safari.
