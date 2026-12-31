# Plateforme : espace d'Edith et espaces des équipes

Une seule adresse, trois rôles.

| Rôle | Entrée | Voit |
|---|---|---|
| Administrateur (Edith, Léo-Paul) | e-mail, mot de passe et code temporaire du téléphone | toutes les crèches, les contenus, les accès de direction, l'outil d'audit |
| Direction | code personnel et code secret | sa crèche, les arrivées et départs de son équipe, les résultats d'équipe, les réglages des stocks et du nettoyage |
| Équipe | code personnel et code secret | sa crèche, son propre avancement |

Edith crée la crèche et l'accès de la directrice. La directrice ajoute et retire ensuite son équipe. Le code personnel, remis par la directrice, ne suffit pas pour entrer : chaque personne choisit un code secret (4 chiffres, 6 pour la direction), bloqué une heure après 5 erreurs. Sur un appareil personnel, la session dure 30 jours pour l'équipe et 12 heures pour la direction. Sur la tablette de la crèche, elle se ferme après 10 minutes sans usage, et chacune revient en touchant son prénom. La directrice relit la liste des accès tous les trois mois. S'il est oublié, le réinitialiser efface les réponses personnelles, pour que la directrice ne puisse pas les lire. Limite connue : dans une très petite équipe, comparer les totaux avant et après un départ peut laisser deviner une réponse.

La crèche d'une équipe vient de sa session, jamais de la requête : une équipe ne peut pas en demander une autre. Le code de l'espace d'administration et l'outil d'audit (`/admin/`, `/audits/`) ne sont servis qu'aux administrateurs.

L'outil d'audit (`web/`) est copié dans `/audits/` au moment de l'assemblage. L'onglet « Audits » d'une crèche l'ouvre sur cette crèche.

## Documents transmis

Une fiche écrite ou importée reste dans la bibliothèque d'Edith. Elle choisit les crèches qui la reçoivent, soit depuis une crèche (« Documents », plusieurs fiches à la fois), soit depuis la fiche (« Contenus »). Le serveur n'envoie à une équipe que ses fiches. Relier une fiche à une action de la crèche la transmet aussi. Les quiz restent communs à toutes les crèches.

## Stocks, pharmacie et couches

Trois stocks (`src/registres.js` pour les repas, `src/fournitures.js` pour la pharmacie et les couches). La direction nomme une personne responsable pour chacun. Toute l'équipe note les entrées et les sorties ; la responsable, la direction et Edith règlent la liste et les minimums. La vérification de la pharmacie est signée par la crèche, jamais par Edith. Un départ libère la place.

La pharmacie ne contient que le matériel de la crèche : aucun nom d'enfant, aucun traitement.

Le référentiel de départ (`src/pharmacie.js`) ne vient pas d'un document de la PMI du Haut-Rhin écrit pour les crèches : aucun n'a été trouvé en ligne le 31/12/2026. Il résume un guide publié sur alsace.eu pour les assistants maternels, et l'appli le dit. Edith le remplace dans « Contenus », pour toutes les crèches.

## Démarche qualité

Quatre fonctions, dans `src/qualite.js` et le menu « Qualité » de la direction (« Actions » pour l'équipe, onglets d'une crèche pour Edith) :

- **Actions** : une observation (audit, avis des familles, réunion) devient une action avec une responsable, une date et de quoi se former. L'équipe indique « C'est fait », puis la direction ou Edith en font le point avec elle : « C'est en place » ou « On continue ». Edith accompagne, elle ne contrôle pas : aucun texte affiché ne doit la présenter comme vérificatrice. Depuis le bilan d'un audit, « Créer les actions à suivre » transmet les points à travailler par `localStorage` (même adresse).
- **Familles** : huit questions sans nom, par un lien ou un QR code (`#avis.<jeton>`). Résultats à partir de cinq réponses.
- **Dossier PMI** : versions datées des protocoles, lectures attestées (nominatives), échéances, dossier PDF.
- **Projet** : le projet d'évaluation se remplit avec ces données ; chaque version adoptée est figée.

Les questions, la liste des échéances et les textes réglementaires affichés sont à relire par Edith et à vérifier sur Légifrance avant un usage réel.

## Version de démonstration publique

En phase de test, GitHub Pages publie la même appli sans comptes : une base dans le navigateur, trois boutons pour changer d'espace, et l'outil d'audit dans `audits/`. Les écrans de comptes sont masqués par `sansComptes()` et restent actifs dans la version hébergée. Chaque appareil garde ses propres essais. N'y mettre que des contenus d'exemple : l'adresse est publique.

```bash
npm run build && node demo/construire.mjs demo/parcours-exemple.json --site   # résultat : demo/sortie/
```

## Dossiers

- `src/` : serveur (`index.js` cookies et accès, `api.js` routes, `registres.js` stocks et nettoyage, `qualite.js` actions, avis, dossier PMI et projet, `etiquettes.js` lecture photo)
- `migrations/` : base de données
- la liste des protocoles est dans `src/protocoles.js`
- `public/` : écrans ; `mascotte/` : mascotte 3D ; `demo/` : la même appli sur une base en mémoire
- `tests/` : API, parcours complet (`e2e.mjs`), qualité, documents et stocks sur la démo construite (`demo.mjs`)

## Essayer sur son ordinateur

```bash
npm install
npx wrangler d1 migrations apply DB --local
echo "CLE_INSTALLATION=cle-de-test-locale" > .dev.vars
npm run dev            # http://localhost:8787, puis /#installer
npm test               # tests de l'API
npm run e2e            # parcours complet, base locale vide et `npm run dev` lancé dans un autre terminal
```

## Mettre en ligne (une fois)

1. `npx wrangler login`
2. `npx wrangler d1 create plateforme-eaje --jurisdiction eu`, puis recopier `database_id` dans `wrangler.toml`. La juridiction ne peut plus être changée ensuite.
3. `npx wrangler d1 migrations apply DB --remote`
4. `npx wrangler secret put CLE_INSTALLATION` : une longue phrase au hasard
5. `npm run deploy`, ouvrir l'adresse affichée suivie de `/#installer`, créer le premier compte.
6. Dans l'espace d'Edith : Contenus, importer les parcours et les quiz. Ils ne sont pas dans ce dépôt public.

Téléphone perdu : un des 8 codes de secours remplace le code temporaire, une fois chacun. À défaut, un autre administrateur débloque le compte dans Accès. Sinon, la personne qui gère l'hébergement lance la commande suivante, et le téléphone se réenregistre à la connexion suivante :

```bash
npx wrangler d1 execute DB --remote --command "UPDATE comptes SET totp = NULL, totp_actif = 0, totp_pas = 0, secours = NULL WHERE email = 'adresse'"
```

Facultatif, lecture photo des étiquettes : `npx wrangler secret put ANTHROPIC_API_KEY`. Facturée à l'usage. Limites : 10 lectures par personne et par jour, 100 par crèche et par mois (réglable par crèche). Les photos ne sont pas enregistrées par l'appli. Le modèle utilisé demande une conservation des données de 30 jours chez Anthropic.

L'outil d'audit garde ses audits dans l'iPad, adresse par adresse. **Avant de changer d'adresse, utiliser « Sauvegarder tout »** à l'ancienne, puis « Restaurer » à la nouvelle. Pour la synthèse par l'IA, ajouter aussi la nouvelle adresse à `ALLOWED_ORIGIN` du dossier `worker/`.
