// Test de bout en bout au format iPad. Usage : npm start, puis npm test dans un autre terminal.
import { chromium } from 'playwright';
import http from 'node:http';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const DIR = dirname(fileURLToPath(import.meta.url)), OUT = join(DIR, 'out'), PHOTO = join(DIR, 'photo-test.jpg');
mkdirSync(OUT, { recursive: true });
const B = process.env.APP_URL || 'http://localhost:8080/';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: +process.env.ECHELLE || 1, hasTouch: true, acceptDownloads: true });
const erreurs = [];
const suivre = (p) => { p.on('pageerror', (e) => erreurs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !m.location().url.endsWith('favicon.ico')) erreurs.push(m.text()); }); p.on('dialog', (d) => { dialogues.push(d.message()); d.accept(); }); p.setDefaultTimeout(10000); return p; };
const dialogues = [], page = suivre(await ctx.newPage());
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const photo = (nom, entiere) => page.screenshot({ path: join(OUT, `${nom}.png`), fullPage: !!entiere });
const base = (fn, ...a) => page.evaluate(`import('./js/db.js').then(({ db }) => (${fn})(db, ...${JSON.stringify(a)}))`);
const audits = () => base((db) => db.listAudits());
const note = (id, v) => page.click(`#c${id} [data-v="${v}"]`);
const moment = async (id) => { await page.click(`.moments [data-m=${id}]`); await page.waitForSelector(`.moments [data-m=${id}][aria-current]`); };
const bilan = async () => { await page.click('.onglets a:has-text("Bilan")'); await page.waitForSelector('.bilan'); };
const accueil = async () => { await page.goto(B + '#/'); await page.waitForSelector('.raccourcis'); };
const commencer = async (nom) => { await page.fill('#nom', nom); await page.click('.nouveau button'); await page.waitForSelector('.critere'); };
const telecharger = async (clic) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), clic()]); return d; };

// ---------- Grille : pas de doublon, tout est classé ----------
const g = JSON.parse(readFileSync(join(DIR, '../web/data/grille-v2.json')));
const libelles = g.criteres.map((c) => c.libelle.toLowerCase());
ok(new Set(libelles).size === libelles.length && new Set(g.criteres.map((c) => c.id)).size === libelles.length, `grille : ${libelles.length} critères tous différents`);
ok(g.criteres.every((c) => c.repere && g.axes.some((a) => a.id === c.axe) && g.moments.some((m) => m.id === c.moment)), 'grille : chaque critère a un moment, un axe et un repère');

// ---------- Ancienne version : réglages gardés, audits d'essai effacés ----------
await page.goto(B + 'manifest.webmanifest');
await page.evaluate(() => new Promise((res, rej) => {
  const r = indexedDB.open('audit-eaje', 2);
  r.onupgradeneeded = () => { r.result.createObjectStore('audits', { keyPath: 'id' }); r.result.createObjectStore('photos', { keyPath: 'id' }).createIndex('auditId', 'auditId'); r.result.createObjectStore('settings', { keyPath: 'key' }); };
  r.onsuccess = () => { const t = r.result.transaction(['audits', 'settings'], 'readwrite'); t.objectStore('audits').put({ id: 'vieux', fiche: {} }); t.objectStore('settings').put({ key: 'consultante', value: 'Edith Collotte' }); t.objectStore('settings').put({ key: 'socle', value: {} }); t.oncomplete = () => { r.result.close(); res(); }; };
  r.onerror = () => rej(r.error);
}));
await page.goto(B); await page.waitForSelector('.raccourcis');
ok((await audits()).length === 0 && await base((db) => db.getSetting('consultante')) === 'Edith Collotte', 'mise à jour depuis l’ancienne version');
await photo('1-accueil');

// ---------- Visite ----------
await commencer('Crèche Les Petits Pas');
ok(await page.locator('.moments a').count() === 9 && await page.locator('.critere').count() === 6, 'visite : 9 moments, 6 critères à l’arrivée');
await note(1, 3); await note(2, 4); await note(3, 2); await note(4, 'NE');
ok(await page.textContent('.moments [data-m=arrivee] em') === '4/6', 'compteur du moment');
ok(await page.isVisible('#c3 textarea') && !await page.isVisible('#c1 textarea'), 'commentaire ouvert d’office pour une note 1 ou 2');
await page.fill('#c3 textarea', 'Transmissions faites sur le pas de la porte.');
await page.click('#c1 button:has-text("+ Commentaire")'); await page.fill('#c1 textarea', 'Accueil personnalisé observé à 8 h.');
await page.setInputFiles('#c3 input[type=file]', [PHOTO, PHOTO]); await page.waitForFunction(() => document.querySelectorAll('#c3 .vignette').length === 2);
const tailles = await base((db) => db.listAudits().then(([a]) => db.photosOf(a.id)).then((l) => l.map((p) => [p.width, p.blob.size])));
ok(tailles.every(([w, t]) => w === 1600 && t < 600000), 'photos réduites');
await note(2, 4); ok(await page.textContent('.moments [data-m=arrivee] em') === '3/6', 'second appui efface la note'); await note(2, 4);
await page.click('#c3 .vignette >> nth=0'); await page.fill('.fenetre input', 'Entrée'); await page.click('.fenetre-tete button');
await page.fill('#c1 textarea', 'Dernière frappe'); await moment('jeu'); // sans attendre l'enregistrement
await page.reload(); await page.waitForSelector('.critere'); await moment('arrivee');
ok(await page.inputValue('#c1 textarea') === 'Dernière frappe' && await page.locator('#c3 [data-v="2"][aria-pressed=true]').count() === 1, 'notes et dernière frappe conservées');
ok((await base((db) => db.listAudits().then(([a]) => db.photosOf(a.id)))).some((p) => p.legende === 'Entrée'), 'légende conservée');
await photo('2-visite');

// ---------- Adapter les critères à la crèche ----------
await page.click('.ajout'); await page.fill('.fenetre textarea >> nth=0', 'La séparation du matin est accompagnée');
ok((await page.textContent('.fenetre .alerte')).includes('La séparation est accompagnée'), 'critère proche signalé pendant la saisie');
await photo('3-ajout');
await page.fill('.fenetre textarea >> nth=0', 'La séparation est accompagnée'); await page.selectOption('.fenetre select >> nth=1', 'A3'); await page.click('.fenetre button[type=submit]');
ok((await page.textContent('.fenetre .erreur')).includes('déjà dans la liste'), 'doublon refusé');
await page.fill('.fenetre textarea >> nth=0', 'Un vestiaire est prévu pour les poussettes'); await page.click('.fenetre .coche'); await page.click('.fenetre button[type=submit]');
await page.waitForSelector('#c75'); await note(75, 1);
await page.click('#c4 button:has-text("Modifier")'); await page.click('.fenetre .danger'); await page.waitForSelector('#c4', { state: 'detached' });
ok(await page.textContent('.retires summary') === '1 critère retiré', 'critère retiré de cet audit');
await page.click('#c5 button:has-text("Modifier")'); await page.fill('.fenetre textarea >> nth=0', 'Père et mère reçoivent les mêmes informations'); await page.click('.fenetre button[type=submit]');
await page.waitForSelector('#c5 h3:has-text("Père et mère")');
await moment('sommeil'); await note(g.criteres.find((c) => c.moment === 'sommeil').id, 1);

// ---------- Bilan ----------
await bilan();
const [prem, sec] = await page.locator('#priorites .ligne').allTextContents();
ok(prem.includes('mort inattendue') && sec.includes('vestiaire'), 'priorités : note 1 d’abord, sécurité en tête');
ok((await page.textContent('#forts')).includes('La séparation est accompagnée'), 'points forts : notes 4');
ok((await page.textContent('.note.grande')).startsWith('2,2'), 'note globale, « non vu » exclu'); // 3 4 2 1 1
await page.click('#priorites .ligne >> nth=1'); await page.waitForSelector('#c75'); ok(true, 'une priorité ramène à son critère'); await bilan();
await page.fill('label:has-text("Gestionnaire") input', 'Ville exemple'); await page.fill('label:has-text("Adresse") input', '12 rue des Lilas'); await page.fill('label:has-text("Places") input', '40');
await page.fill('label:has-text("Synthèse") textarea', 'L’équipe est accueillante et disponible.\n\nLes transmissions demandent un vrai espace.');
await page.fill('label:has-text("Plan d’actions") textarea', '1. Installer un siège dans l’entrée, direction, fin janvier.\n2. Revoir les consignes de couchage, toute l’équipe, cette semaine.');
await page.waitForTimeout(600);
await photo('4-bilan', true);

// ---------- Hors ligne ----------
await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForSelector('.bilan'); await page.waitForFunction(() => navigator.serviceWorker.controller);
await ctx.setOffline(true); await page.reload(); await page.waitForSelector('.bilan');
ok(await page.isVisible('#net'), 'l’appli s’ouvre hors ligne');
const pdf = await telecharger(() => page.click('button:has-text("Créer le rapport PDF")')); await pdf.saveAs(join(OUT, 'rapport.pdf'));
ok(statSync(join(OUT, 'rapport.pdf')).size > 20000 && pdf.suggestedFilename().startsWith('Rapport-audit-Creche-Les-Petits-Pas'), 'rapport PDF créé hors ligne');
await accueil(); await commencer('Micro-crèche Test'); ok(true, 'nouvel audit hors ligne');
ok(await page.locator('#c75').count() === 1 && await page.locator('#c4').count() === 1 && (await page.textContent('#c5 h3')).includes('autant au père'), 'la grille reçoit l’ajout partagé, pas les autres changements');
await ctx.setOffline(false);

// ---------- Même crèche : reprise des critères et de la fiche ----------
await accueil(); await page.fill('#nom', 'crèche les petits pas'); ok((await page.textContent('.nouveau .coche')).includes('Reprendre les critères'), 'reprise proposée pour une crèche déjà auditée');
await page.click('.nouveau button'); await page.waitForSelector('.critere');
ok(await page.locator('#c4').count() === 0 && await page.locator('[aria-pressed=true]').count() === 0, 'critères repris, sans les notes');
await page.click('.retires summary'); await page.click('.retires button'); await page.waitForSelector('#c4'); ok(await page.locator('.critere >> nth=3').getAttribute('id') === 'c4', 'critère remis à sa place');
await bilan(); ok(await page.inputValue('label:has-text("Adresse") input') === '12 rue des Lilas', 'fiche reprise');
// Depuis la fiche d'une crèche de la plateforme
await page.goto(B + '#/creche/k1/' + encodeURIComponent('Les Ptits / castors') + '/Nancy'); await page.waitForSelector('h1:has-text("Les Ptits / castors")');
ok(await page.locator('#nom').count() === 0 && await page.locator('.audits li').count() === 0, 'écran d’une crèche : nom déjà connu, ses audits seulement');
await page.click('.nouveau button'); await page.waitForSelector('.critere'); await page.click('#btn-back'); await page.waitForSelector('.audits li');
ok((await audits()).some((a) => a.crecheId === 'k1' && a.fiche.adresse === 'Nancy'), 'audit rattaché à la crèche');

// ---------- Ma grille ----------
await accueil(); await page.click('.raccourcis a >> nth=0'); await page.waitForSelector('#m-arrivee');
await photo('5-grille');
await page.click('#m-repas .ligne >> nth=0 >> button'); await page.click('.fenetre .danger'); await page.waitForFunction(() => document.querySelectorAll('#m-repas .ligne').length === 4);
await page.click('#m-repas > button'); await page.fill('.fenetre textarea >> nth=0', 'Un menu est affiché'); await page.selectOption('.fenetre select >> nth=1', 'A3'); await page.click('.fenetre button[type=submit]');
await page.waitForFunction(() => document.querySelectorAll('#m-repas .ligne').length === 5);
ok((await base((db) => db.getSetting('grille'))).at(-1).id === '76', 'un numéro n’est jamais réattribué');

// ---------- Réglages ----------
await accueil(); await page.click('.raccourcis a >> nth=1'); await page.waitForSelector('.logo');
await page.setInputFiles('.page input[type=file]', join(DIR, '../web/icons/icon-512.png')); await page.waitForSelector('.logo img');
await page.fill('input[type=url]', 'http://localhost:8099'); await page.fill('input[type=password]', 'code-test'); await page.fill('label:has-text("activité") input', 'Conseil petite enfance');

// ---------- Sauvegarde et restauration ----------
await accueil(); const avant = JSON.stringify(await audits());
const sv = await telecharger(() => page.click('button:has-text("Sauvegarder tout")')); await sv.saveAs(join(OUT, 'sauvegarde.json'));
await page.waitForSelector('text=Dernière sauvegarde'); ok(!readFileSync(join(OUT, 'sauvegarde.json'), 'utf8').includes('code-test'), 'le code d’accès IA n’est pas dans la sauvegarde');
await page.click('.audits li:has-text("Micro-crèche") a'); await page.waitForSelector('.critere'); await bilan(); await page.click('button:has-text("Supprimer cet audit")'); await page.waitForSelector('.audits'); ok((await audits()).length === 3, 'suppression');
await base((db) => db.setSetting('grille', undefined));
await page.setInputFiles('.sauvegarde input', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"autre"}') }); await page.waitForTimeout(300);
ok(dialogues.at(-1).includes('n’est pas une sauvegarde'), 'mauvais fichier refusé');
await page.setInputFiles('.sauvegarde input', join(OUT, 'sauvegarde.json')); await page.waitForFunction(() => document.querySelectorAll('.audits li').length === 4);
const photosApres = await base((db) => db.listAudits().then((l) => Promise.all(l.map((a) => db.photosOf(a.id)))).then((l) => l.flat().map((p) => p.blob.size > 1000 && p.legende)));
ok(JSON.stringify(await audits()) === avant && photosApres.length === 2 && photosApres.includes('Entrée') && (await base((db) => db.getSetting('grille'))).length === 75, 'restauration complète : audits, photos, grille ');

// ---------- Service IA (simulé) ----------
let recu;
const ia = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Access-Code');
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { recu = { code: req.headers['x-access-code'], b }; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ synthese: 'Texte proposé.', recommandations: '1. Action (n° 3)' })); });
}).listen(8099);
await page.click('.audits li:has-text("Petits Pas"):has-text("5 critères") a, .audits li:has-text("Petits Pas") >> nth=1'); await page.waitForSelector('.critere'); await bilan();
await page.click('button:has-text("avec l’IA")'); await page.waitForFunction(() => document.querySelector('.bilan textarea').value === 'Texte proposé.');
ok(recu.code === 'code-test' && !/Petits Pas|Lilas|Ville exemple/i.test(recu.b) && JSON.parse(recu.b).axes.length === 6, 'IA : texte inséré, rien d’identifiant envoyé');
ia.close();

// ---------- Portrait et téléphone ----------
for (const [nom, width, height] of [['6-portrait', 820, 1180], ['7-telephone', 390, 844]]) {
  await page.setViewportSize({ width, height });
  for (const [e, h] of [['', null], ['-bilan', 'bilan'], ['-grille', 'grille']]) {
    if (h === 'grille') { await page.goto(B + '#/grille'); await page.waitForSelector('#m-arrivee'); } else { await page.goto(`${B}#/audit/${(await audits()).find((a) => a.reponses[3]?.niveau).id}/${h ?? 'arrivee'}`); await page.waitForSelector(h ? '.bilan' : '#c3 .vignette'); }
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${nom}${e} : rien ne déborde`); await photo(nom + e, h === 'bilan');
  }
}
ok(!erreurs.length, 'aucune erreur dans la console ' + JSON.stringify(erreurs));
await browser.close();
