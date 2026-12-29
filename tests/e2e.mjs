// Test de bout en bout au format iPad. Usage : npx http-server web -p 8080 -c-1 & node tests/e2e.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const DIR = dirname(fileURLToPath(import.meta.url));
const OUT = join(DIR, 'out'); mkdirSync(OUT, { recursive: true });
const PHOTO = join(DIR, 'photo-test.jpg');
const B = process.env.APP_URL || 'http://localhost:8080/';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('dialog', d => d.accept());
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const accueil = async () => { while (await page.locator('#btn-back').isVisible()) { const u = page.url(); await page.click('#btn-back'); await page.waitForURL((x) => x.href !== u); await page.waitForTimeout(150); } await page.waitForSelector('#new-name'); };
const section = async (nom) => { await page.click(`.menu-tile:has-text("${nom}")`); };
const ouvrir = async (nom) => { await page.click(`.audit-link:has-text("${nom}")`); await section('Évaluation globale'); };

await page.goto(B); await page.waitForSelector('#new-name');
await page.screenshot({ path: join(OUT, 's1-home-vide.png') });
await page.fill('#new-name', 'Crèche Les Petits Pas'); await page.click('button[type=submit]');
await page.waitForSelector('.menu-tile');
ok(await page.locator('.menu-tile').count() === 4, 'sous-menu : 4 entrées');
await page.screenshot({ path: join(OUT, 's1b-menu.png') });
await section('Infos générales');
await page.fill('label:has-text("Gestionnaire") input', 'Ville de Nancy');
await page.fill('label:has-text("Adresse") textarea', '12 rue des Lilas\n54000 Nancy');
await page.fill('label:has-text("places") input', '40');
await page.waitForTimeout(600);
await page.screenshot({ path: join(OUT, 's2-fiche.png') });
await page.click('#btn-back');
ok((await page.textContent('.menu-tile:has-text("Infos")')).includes('4/5'), 'menu : avancement de la fiche');
// protocoles
await section('Protocoles'); await page.waitForSelector('#P01');
ok(await page.locator('.proto-row').count() === 26, '26 protocoles');
await page.click('#P01 .proto-applique'); await page.click('#P02 .proto-connu'); await page.click('#P03 .proto-non_connu');
await page.click('#P04 .proto-connu'); await page.click('#P04 .proto-connu');
await page.click('#P03 .proto-connu'); await page.click('#P03 .proto-non_connu');
await page.waitForTimeout(200); await page.reload(); await page.waitForSelector('#P01');
ok(await page.locator('.proto-btn.on').count() === 3 && await page.locator('#P03 .proto-non_connu.on').count() === 1, 'statuts exclusifs, effaçables et persistés');
await page.screenshot({ path: join(OUT, 's1c-protocoles.png') });
await page.click('#btn-back');
// quiz (contenu fictif : les vrais quiz ne sont pas dans le dépôt)
await section('Quiz'); await page.waitForSelector('#quiz-P01');
ok(await page.locator('a:has-text("Ouvrir le quiz")').count() === 0, 'pas de quiz avant import');
const fichierQuiz = (quiz, format = 'quiz-eaje') => ({ name: 'quiz.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format, version: 1, quiz })) });
await page.setInputFiles('input[type=file]', fichierQuiz([], 'autre')); await page.waitForTimeout(200);
ok(await page.locator('a:has-text("Ouvrir le quiz")').count() === 0, 'fichier invalide refusé');
await page.setInputFiles('input[type=file]', fichierQuiz([{ id: 'P01', titre: 'Test', questions: [{ question: 'Un ?', choix: ['Oui', 'Non'], reponse: 0, precision: 'Exemple' }, { question: 'Deux ?', choix: ['A', 'B', 'C'], reponse: 2, precision: '' }] }]));
await page.waitForSelector('#quiz-P01 a:has-text("Ouvrir le quiz")');
await page.click('#quiz-P01 button'); await page.fill('#quiz-P01 input', 'https://evil.example/kahoot.it'); await page.click('#quiz-P01 button[type=submit]');
await page.waitForFunction(() => document.querySelector('#quiz-P01 .error').textContent !== '');
ok(await page.locator('#quiz-P01 a.kahoot').count() === 0, 'lien hors Kahoot refusé');
await page.fill('#quiz-P01 input', 'https://create.kahoot.it/share/test/123'); await page.click('#quiz-P01 button[type=submit]');
await page.waitForSelector('#quiz-P01 a.kahoot');
ok(await page.getAttribute('#quiz-P01 a.kahoot', 'href') === 'https://create.kahoot.it/share/test/123', 'lien Kahoot enregistré');
await page.screenshot({ path: join(OUT, 's1d-quiz.png') });
await page.click('#quiz-P01 a:has-text("Ouvrir le quiz")'); await page.waitForSelector('.quiz-q');
await page.click('.quiz-q >> nth=0 >> text=Oui'); await page.click('.quiz-q >> nth=1 >> text=B'); await page.click('button:has-text("Corriger")');
ok((await page.textContent('.quiz-score')) === 'Score : 1 / 2' && await page.locator('.quiz-q.faux').count() === 1, 'quiz corrigé avec score');
await page.screenshot({ path: join(OUT, 's1e-quiz-corrige.png') });
await page.click('#btn-back'); await page.waitForSelector('#quiz-P01'); await page.click('#btn-back');
await section('Évaluation globale');
await page.waitForSelector('#A1\\.1');
await page.click('#A1\\.1 .lvl-3'); await page.click('#A1\\.2 .lvl-4'); await page.click('#A1\\.3 .lvl-2'); await page.click('#A1\\.4 .lvl-NE');
await page.fill('#A1\\.1 textarea', 'Accueil personnalisé observé à 8h.');
await page.setInputFiles('#A1\\.1 input[type=file]', [PHOTO, PHOTO]);
await page.waitForFunction(() => document.querySelectorAll('#A1\\.1 .thumb').length === 2);
await page.waitForTimeout(600);
ok(await page.textContent('a.tab.active .badge') === '4/4', 'badge axe 1 = 4/4');
await page.screenshot({ path: join(OUT, 's3-axe1-paysage.png'), fullPage: true });
// taille de la photo compressée
const sz = await page.evaluate(async () => { const { db } = await import('./js/db.js'); const a = (await db.listAudits())[0]; const p = await db.photosOf(a.id); return p.map(x => [x.blob.size, x.width, x.height]); });
console.log('photos', JSON.stringify(sz)); ok(sz[0][1] === 1600 && sz[0][0] < 600000, 'photo compressée 1600px');
// toggle off & on
await page.click("#A1\\.2 .lvl-4"); await page.waitForTimeout(300); ok(await page.textContent('a.tab.active .badge') === '3/4', 'second appui efface la note');
await page.click('#A1\\.2 .lvl-4');
// viewer + légende
await page.click('#A1\\.1 .thumb >> nth=0'); await page.fill('.viewer input', 'Coin calme'); await page.click('.viewer button.primary'); await page.waitForTimeout(200);
// rechargement : persistance
await page.reload(); await page.waitForSelector('#A1\\.1');
ok(await page.locator('#A1\\.3 .lvl-2.on').count() === 1, 'note persistée après rechargement');
ok(await page.inputValue('#A1\\.1 textarea') === 'Accueil personnalisé observé à 8h.', 'commentaire persisté');
ok(await page.locator('#A1\\.1 .thumb').count() === 2, 'photos persistées');
const leg = await page.evaluate(async () => { const { db } = await import('./js/db.js'); const a = (await db.listAudits())[0]; return (await db.photosOf(a.id)).map(p => p.legende); });
ok(leg.includes('Coin calme'), 'légende persistée');
for (const [ax, sel] of [['2. Environnement', ['#A2\\.1 .lvl-1', '#A2\\.2 .lvl-2', '#A2\\.3 .lvl-2']], ['6. Sécurité', ['#A6\\.1 .lvl-4', '#A6\\.2 .lvl-3']]]) {
  await page.click(`a.tab:has-text("${ax}")`); for (const x of sel) await page.click(x);
}
await page.click('a.tab:has-text("Synthèse")'); await page.waitForSelector('.axe-synth');
ok((await page.textContent('.axe-synth >> nth=0')).includes('3,0 /4'), 'moyenne axe 1 = 3,0 /4 (NE exclu)');
ok(await page.locator('.axe-synth.c-2').count() === 1 && await page.locator('.axe-synth.c-4').count() === 1, 'couleurs par axe');
await page.screenshot({ path: join(OUT, 's4-synthese.png'), fullPage: true });
// export
await accueil();
await page.screenshot({ path: join(OUT, 's5-liste.png') });
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.audit-row button:has-text("Exporter")')]);
await dl.saveAs(join(OUT, 'export.json')); console.log('export', dl.suggestedFilename());
// suppression puis import
await page.click('.audit-row button:has-text("Supprimer")'); await page.waitForSelector('text=Aucun audit');
ok(true, 'suppression');
await page.setInputFiles('input[type=file][accept*=json]', join(OUT, 'export.json'));
await page.waitForSelector('.audit-row');
const n = await page.evaluate(async () => { const { db } = await import('./js/db.js'); const a = (await db.listAudits())[0]; return [(await db.photosOf(a.id)).length, Object.keys(a.reponses).length, a.protocoles?.P01]; });
ok(n[0] === 2 && n[1] >= 4 && n[2] === 'applique', 'import restaure audit, photos et protocoles ' + n);
// hors ligne
await page.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready);
await page.reload(); await page.waitForTimeout(500);
await ctx.setOffline(true);
await page.reload(); await page.waitForSelector('.audit-row');
ok((await page.textContent('#net')) === 'Hors ligne', 'app chargée hors ligne');
await page.click('.audit-link'); await section('Évaluation globale'); await page.click('a.tab:has-text("2. Environnement")'); await page.click('#A2\\.1 .lvl-1');
await page.click('a.tab:has-text("1. Accueil")'); await page.waitForSelector('#A1\\.1 .thumb');
ok(await page.locator('#A1\\.1 .thumb').count() === 2, 'photos visibles hors ligne');
// création hors ligne (fetch grille via cache)
await accueil(); await page.fill('#new-name', 'Micro-crèche Test'); await page.click('button[type=submit]');
await page.waitForSelector('.menu-tile'); ok(true, 'création audit hors ligne');
// rapport PDF, généré hors ligne
await accueil();
await page.click('.settings summary');
await page.fill('.settings input[placeholder="Prénom Nom"]', 'Edith Collotte');
await page.setInputFiles('.settings input[type=file]', join(DIR, '..', 'web', 'icons', 'icon-512.png'));
await page.waitForSelector('.logo-box img'); await page.waitForTimeout(800);
await ouvrir('Petits Pas'); await page.click('a.tab:has-text("Rapport PDF")');
await page.fill('label:has-text("Synthèse générale") textarea', "Visite réalisée sur une matinée complète. L'équipe est accueillante et disponible.\n\nLes espaces demandent à être réorganisés.");
await page.fill('label:has-text("Recommandations") textarea', "1. Réaménager l'espace motricité.\n2. Formaliser le protocole d'hygiène.");
const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('button:has-text("Générer le rapport PDF")')]);
await pdf.saveAs(join(OUT, 'rapport.pdf'));
ok((await import('node:fs')).statSync(join(OUT, 'rapport.pdf')).size > 20000, 'rapport PDF généré hors ligne');
// PDF des protocoles, généré hors ligne
await accueil(); await page.click('.audit-link:has-text("Petits Pas")'); await section('Protocoles'); await page.waitForSelector('#P01');
await page.screenshot({ path: join(OUT, 's11-protocoles-pdf.png') });
const [pdfP] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('button:has-text("Générer le PDF des protocoles")')]);
await pdfP.saveAs(join(OUT, 'protocoles.pdf'));
ok((await import('node:fs')).statSync(join(OUT, 'protocoles.pdf')).size > 10000, 'PDF des protocoles généré hors ligne');
await ctx.setOffline(false);
// rédaction IA (service simulé par un petit serveur local avec CORS)
let iaBody;
const http = await import('node:http');
const iaServer = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Access-Code');
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    iaBody = { code: req.headers['x-access-code'], ...JSON.parse(b) };
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ synthese: 'Synthèse proposée par IA.', recommandations: '1. Action test (A2.1)' }));
  });
}).listen(8099);
await page.goto(B); await page.waitForSelector('.settings'); await page.click('.settings summary');
await page.fill('.settings input[type=url]', 'http://localhost:8099'); await page.fill('.settings input[type=password]', 'code-test'); await page.waitForTimeout(800);
await ouvrir('Petits Pas'); await page.click('a.tab:has-text("Rapport PDF")');
await page.click('button.ia-btn');
await page.waitForFunction(() => document.querySelector('label textarea')?.value === 'Synthèse proposée par IA.');
ok(true, 'texte IA inséré');
ok(iaBody && !JSON.stringify(iaBody).includes('Petits Pas') && !JSON.stringify(iaBody).includes('Lilas') && iaBody.axes.length === 6 && iaBody.code === 'code-test', 'aucune donnée d\'identification envoyée');
await page.screenshot({ path: join(OUT, 's7-rapport.png') });
iaServer.close();

// critères adaptables : par crèche, puis socle commun
const audits = () => page.evaluate(async () => { const { db } = await import('./js/db.js'); return db.listAudits(); });
const choisir = async (axe, texte) => { await page.click(`#edit-${axe} .edit-ajout`); await page.selectOption('.choix-fenetre select', ''); await page.click(`.choix:has-text("${texte}")`); await page.click('.choix-fenetre button.primary'); };
await page.goto(B); await page.click('a:has-text("Ma liste de critères")'); await page.waitForSelector('#liste-ajout');
ok((await page.textContent('.liste-compte')).startsWith('132 '), 'liste de départ préremplie');
await page.screenshot({ path: join(OUT, 's9a-liste-depart.png') });
await page.click('.proto-row >> nth=0 >> button.danger'); await page.waitForFunction(() => document.querySelector('.liste-compte').textContent.startsWith('131 '));
await page.reload(); await page.waitForSelector('.proto-row'); ok((await page.textContent('.liste-compte')).startsWith('131 '), 'suppression conservée');
await page.click('button:has-text("critères de départ manquants")'); await page.waitForFunction(() => document.querySelector('.liste-compte').textContent.startsWith('132 ')); ok(true, 'critères de départ remis');
await page.evaluate(async () => { const { db } = await import('./js/db.js'); await db.setSetting('listeCriteres', []); }); await page.reload(); await page.waitForSelector('text=La liste est vide');
await page.fill('#liste-ajout textarea >> nth=0', 'Transmissions du soir individualisées'); await page.fill('#liste-ajout textarea >> nth=1', 'Une anecdote par enfant'); await page.click('#liste-ajout button.primary');
await page.waitForSelector('.proto-row');
await page.click('#liste-plusieurs summary'); await page.selectOption('#liste-lot select', 'A6');
await page.fill('#liste-lot textarea', 'Critère du socle | visible\n\nAccueil inclusif\nÀ supprimer\ntransmissions du soir individualisees'); await page.click('#liste-lot button');
await page.waitForFunction(() => document.querySelectorAll('.proto-row').length === 4);
ok(true, 'liste : ajout un par un et en lot, doublon ignoré');
await page.click('.proto-row:has-text("À supprimer") button.danger'); await page.waitForFunction(() => document.querySelectorAll('.proto-row').length === 3);
await page.click('.proto-row:has-text("Accueil inclusif") button:has-text("Modifier")'); await page.fill('.proto-row textarea >> nth=0', 'Accueil inclusif des enfants'); await page.click('.proto-row button:has-text("Enregistrer")');
await page.waitForSelector('.proto-row strong:has-text("Accueil inclusif des enfants")');
await page.fill('input[type=search]', 'ANECDOTE'); ok(await page.locator('.proto-row').count() === 1, 'liste : recherche'); await page.fill('input[type=search]', '');
await page.screenshot({ path: join(OUT, 's9-liste.png'), fullPage: true });
const [lx] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Exporter la liste")')]); await lx.saveAs(join(OUT, 'liste.json'));
await page.evaluate(async () => { const { db } = await import('./js/db.js'); await db.setSetting('listeCriteres', []); });
await page.reload(); await page.waitForSelector('text=La liste est vide'); await page.setInputFiles('input[type=file]', join(OUT, 'liste.json'));
await page.waitForFunction(() => document.querySelectorAll('.proto-row').length === 3); ok(true, 'liste : export puis import');
await accueil(); await ouvrir('Petits Pas');
await page.click('a:has-text("Adapter les critères")'); await page.waitForSelector('#edit-A1');
await page.click('#edit-A1 .edit-ajout'); await page.screenshot({ path: join(OUT, 's10-choix.png') });
await page.click('.choix-fenetre a:has-text("Gérer ma liste")'); await page.waitForSelector('#liste-ajout'); await page.click('#btn-back'); await page.waitForSelector('#edit-A1');
ok(await page.locator('.overlay').count() === 0, 'retour de la liste vers la crèche');
await choisir('A1', 'Transmissions du soir');
await page.waitForSelector('#edit-A1\\.5');
await page.click('#edit-A1 .edit-ajout'); await page.selectOption('.choix-fenetre select', ''); ok(await page.locator('.choix').count() === 2, 'critère déjà utilisé non reproposé'); await page.click('.choix-fenetre button:has-text("Annuler")');
await page.fill('#edit-A1\\.1 textarea >> nth=0', 'Accueil individualisé du matin');
await page.click('#edit-A1\\.3 button:has-text("Retirer")'); // noté 2
await page.screenshot({ path: join(OUT, 's8-criteres.png') });
ok((await page.textContent('.ecarts')).includes('1 ajouté(s), 1 modifié(s), 1 retiré(s)'), 'écarts au socle affichés');
await page.fill('#edit-A1\\.2 textarea >> nth=1', 'Frappe de dernière seconde'); await page.click('#btn-back'); // sans attendre l'enregistrement
await page.waitForSelector('#A1\\.5');
ok((await page.textContent('#A1\\.2')).includes('Frappe de dernière seconde'), 'modification non perdue en changeant d’écran');
ok(await page.locator('#A1\\.3').count() === 0 && (await page.textContent('#A1\\.1 h3')) === 'Accueil individualisé du matin', 'évaluation suit les critères adaptés');
await page.click('#A1\\.5 .lvl-4'); await page.waitForTimeout(200);
await page.click('a.tab:has-text("Synthèse")'); await page.waitForSelector('.axe-synth');
ok((await page.textContent('.axe-synth >> nth=0')).includes('3,7 /4'), 'critère retiré exclu de la moyenne, ajouté inclus'); // 3, 4, 4
ok((await page.textContent('.synth-head .score')).includes('3,1'), 'note globale sans le critère retiré'); // 3 4 4 2 2 4 3 → 22/7 (3,0 si le critère retiré comptait)
await page.click('a.tab:has-text("Rapport PDF")');
const [pdf2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('button:has-text("Générer le rapport PDF")')]);
await pdf2.saveAs(join(OUT, 'rapport-adapte.pdf'));
await accueil(); await page.click('.socle-link'); await page.waitForSelector('#edit-A1');
ok(!(await page.inputValue('#edit-A1\\.1 textarea')).includes('du matin') && await page.locator('#edit-A1\\.5').count() === 0, 'socle non touché par la crèche');
await choisir('A1', 'Critère du socle');
await page.fill('#ajout-axe input', 'Handicap et inclusion'); await page.click('#ajout-axe button'); await page.waitForSelector('#edit-A7');
await choisir('A7', 'Accueil inclusif');
const [sx] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Exporter le socle")')]);
await sx.saveAs(join(OUT, 'socle.json'));
await accueil(); await page.fill('#new-name', 'Crèche du socle'); await page.click('button[type=submit]'); await page.waitForSelector('.menu-tile');
await accueil();
await page.fill('#new-name', 'Petits Pas suivi'); const val = await page.locator('#new-depart option:has-text("Petits Pas")').getAttribute('value');
await page.selectOption('#new-depart', val); await page.click('button[type=submit]'); await page.waitForSelector('.menu-tile');
const as = Object.fromEntries((await audits()).map((a) => [a.fiche.nom_eaje, a]));
const lib = (n) => as[n].grille.axes[0].criteres.map((c) => c.id + (c.ajoute ? '+' : '') + (c.origine ? '~' : '')).join(' ');
ok(as['Crèche du socle'].grille.axes.length === 7 && lib('Crèche du socle') === 'A1.1 A1.2 A1.3 A1.4 A1.5', 'nouvel audit part du socle modifié');
ok(lib('Petits Pas suivi') === 'A1.1~ A1.2~ A1.4 A1.5+' && !Object.keys(as['Petits Pas suivi'].reponses).length, 'nouvel audit part des critères d’un autre, sans ses notes');
ok(as['Crèche Les Petits Pas'].grille.axes.length === 6, 'audit existant inchangé par le socle');
await accueil(); await ouvrir('Petits Pas suivi'); await page.click('a:has-text("Adapter les critères")'); await page.waitForSelector('#edit-A1');
await page.click('#edit-A1 button:has-text("Remettre")'); ok(await page.locator('#edit-A1 .edit-critere >> nth=2').getAttribute('id') === 'edit-A1.3', 'critère remis à sa place');
await accueil(); await page.click('.socle-link'); await page.waitForSelector('#edit-A7');
await page.click('button:has-text("Revenir à la grille")'); await page.waitForFunction(() => !document.querySelector('#edit-A7'));
await page.setInputFiles('.section-page input[type=file]', join(OUT, 'export.json')); await page.waitForTimeout(300);
ok(await page.locator('#edit-A7').count() === 0, 'mauvais fichier de socle refusé');
await page.setInputFiles('.section-page input[type=file]', join(OUT, 'socle.json')); await page.waitForSelector('#edit-A7');
ok(true, 'socle réimporté');

// portrait
await page.setViewportSize({ width: 820, height: 1180 });
await page.goto(B); await page.waitForSelector('.audit-row');
await ouvrir('Crèche Les Petits Pas'); await page.click('a.tab:has-text("1. Accueil")'); await page.waitForSelector('#A1\\.1 .thumb');
await page.screenshot({ path: join(OUT, 's6-axe1-portrait.png') });
console.log('errors', JSON.stringify(errors));
await browser.close();
