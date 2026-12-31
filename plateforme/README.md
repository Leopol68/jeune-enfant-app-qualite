# Plateforme : espace d'Edith et espaces des équipes

Une seule adresse, trois rôles.

| Rôle | Entrée | Voit |
|---|---|---|
| Administrateur (Edith, Léo-Paul) | e-mail et mot de passe | toutes les crèches, les contenus, les codes, l'outil d'audit |
| Direction | code personnel | sa crèche, les résultats d'équipe, les réglages des stocks et du nettoyage |
| Équipe | code personnel | sa crèche, son propre avancement |

La crèche d'une équipe vient de sa session, jamais de la requête : une équipe ne peut pas en demander une autre. Le code de l'espace d'administration et l'outil d'audit (`/admin/`, `/audits/`) ne sont servis qu'aux administrateurs.

L'outil d'audit actuel (`web/`) n'est pas modifié. Il est copié dans `/audits/` au moment de l'assemblage.

## Dossiers

- `src/` : serveur (`index.js` cookies et accès, `api.js` routes, `registres.js` stocks et nettoyage, `etiquettes.js` lecture photo)
- `migrations/` : base de données
- la liste des protocoles vient de `web/js/protocoles.js`, commune avec l'outil d'audit
- `public/` : écrans ; `mascotte/` : mascotte 3D ; `demo/` : la même appli sur une base en mémoire
- `tests/` : API et parcours complet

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

Facultatif, lecture photo des étiquettes : `npx wrangler secret put ANTHROPIC_API_KEY`. Facturée à l'usage. Limites : 10 lectures par personne et par jour, 100 par crèche et par mois (réglable par crèche). Les photos ne sont pas enregistrées par l'appli. Le modèle utilisé demande une conservation des données de 30 jours chez Anthropic.

L'outil d'audit garde ses audits dans l'iPad, adresse par adresse. **Avant de changer d'adresse, exporter chaque audit** depuis l'ancienne, puis l'importer dans `/audits/`. Pour la synthèse par l'IA, ajouter aussi la nouvelle adresse à `ALLOWED_ORIGIN` du dossier `worker/`.
