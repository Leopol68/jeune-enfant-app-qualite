// Construit la démo : la vraie appli et la vraie API, avec une base en mémoire dans le navigateur.
// node demo/construire.mjs <parcours.json> puis publier demo/sortie/
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ICI = dirname(fileURLToPath(import.meta.url)), R = join(ICI, '..'), S = join(ICI, 'sortie');
rmSync(S, { recursive: true, force: true }); mkdirSync(join(S, 'api'), { recursive: true });
for (const d of ['js', 'admin', 'gen', 'style.css', 'icone.svg']) cpSync(join(R, 'public', d), join(S, d), { recursive: true });
for (const f of ['api', 'outils', 'registres', 'securite']) cpSync(join(R, `src/${f}.js`), join(S, `api/${f}.js`));
cpSync(join(R, '../web/js/protocoles.js'), join(S, 'api/protocoles.js'));
writeFileSync(join(S, 'api/api.js'), readFileSync(join(S, 'api/api.js'), 'utf8').replace('../../web/js/protocoles.js', './protocoles.js'));
cpSync(join(R, 'tests/d1.mjs'), join(S, 'api/d1.js')); cpSync(join(ICI, 'demo.js'), join(S, 'demo.js')); cpSync(join(ICI, 'demo.css'), join(S, 'demo.css'));
cpSync(join(R, 'node_modules/sql.js/dist/sql-asm.js'), join(S, 'api/sql-asm.js'));
writeFileSync(join(S, 'contenus.json'), JSON.stringify([JSON.parse(readFileSync(process.argv[2], 'utf8')), ...JSON.parse(readFileSync(join(ICI, 'exemples.json'), 'utf8'))]));
writeFileSync(join(S, 'schema.json'), JSON.stringify([readFileSync(join(R, 'migrations/0001_initial.sql'), 'utf8')]));
writeFileSync(join(S, 'index.html'), `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>Démo de l’espace crèche</title>
<meta name="claude:search" content="Démo interactive d’une application pour équipes de crèche. On change de rôle (équipe, direction, administratrice) pour essayer le parcours de six semaines, les stocks avec dates limites, le nettoyage signé, les fiches et la mascotte castor en 3D. Fond vert clair, boutons orange. Données inventées.">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="icone.svg"><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="demo.css"></head>
<body><div id="roles" role="group" aria-label="Choisir un rôle"><span>Essayer comme</span><button data-r="lea" aria-pressed="true">Léa, équipe</button><button data-r="nora">Nora, directrice</button><button data-r="edith">Edith</button><small>Démo : données inventées, lecture photo simulée, tout s’efface en rechargeant.</small></div>
<div id="appli"><p class="chargement">La mascotte se prépare…</p></div><div id="message" role="status" aria-live="polite"></div>
<script src="api/sql-asm.js"></script><script type="module" src="demo.js"></script></body></html>`);
console.log('Démo construite dans demo/sortie/');
