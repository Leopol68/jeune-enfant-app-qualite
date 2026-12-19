# Service IA (Cloudflare Worker)

Petit serveur qui rédige la synthèse et les recommandations du rapport avec Claude (`claude-opus-5-5`).
Il garde la clé API Anthropic hors de l'application publique et n'enregistre aucune donnée.

L'application lui envoie seulement les notes et commentaires de la grille : ni nom de crèche, ni adresse, ni gestionnaire, ni photos.
Le texte proposé est inséré dans l'onglet « Rapport PDF », où la consultante le relit et le corrige.

## Protections

- Seule l'origine `https://leopol68.github.io` peut l'appeler depuis un navigateur (`ALLOWED_ORIGIN` dans `wrangler.toml`).
- Chaque appel doit porter le code d'accès (`ACCESS_CODE`), saisi une fois dans l'application.
- Taille des données limitée, aucune photo acceptée.
- En cas de refus du modèle, l'API réessaie automatiquement sur le modèle de repli recommandé (`fallbacks: "default"`).

## Mise en service (une seule fois, environ 15 minutes)

Prérequis : Node.js 20 ou plus sur l'ordinateur.

1. **Clé API Anthropic.** Créer un compte sur https://platform.claude.com, ajouter du crédit (Billing), puis créer une clé (API keys). Fixer une limite de dépense mensuelle dans les paramètres de l'organisation.
2. **Compte Cloudflare** gratuit sur https://dash.cloudflare.com/sign-up.
3. Dans un terminal, depuis ce dossier `worker/` :

```sh
npm install
npx wrangler login                          # ouvre le navigateur pour autoriser Cloudflare
npx wrangler secret put ANTHROPIC_API_KEY   # coller la clé API
npx wrangler secret put ACCESS_CODE         # choisir un code long, ex. 20 caractères aléatoires
npx wrangler deploy                         # affiche l'adresse : https://audit-eaje-ia.<compte>.workers.dev
```

4. Ouvrir l'adresse affichée dans un navigateur : la page doit afficher `{"ok":true,...}`.
5. Dans l'application, sur l'accueil > « Paramètres du rapport », saisir l'adresse du service et le code d'accès.

## Coût

Cloudflare Workers est gratuit jusqu'à 100 000 appels par jour.
Côté Anthropic, une rédaction consomme de l'ordre de quelques milliers de jetons : compter environ 0,05 à 0,15 $ par rapport (estimation, à vérifier sur la page Usage de la console après les premiers essais).

## Tests

```sh
node test/worker.test.mjs   # simule l'API Anthropic, aucun appel payant
```
