// Un seul volet : node tests/demo.mjs tel, ipad, divers, stocks-tel ou stocks-ipad (documents, responsables, pharmacie, couches).
// Parcours des quatre fonctions qualité sur la démo publique construite. Avant : npm run build && node demo/construire.mjs demo/parcours-exemple.json --site
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const RACINE = new URL('../demo/sortie/', import.meta.url).pathname, SORTIE = new URL('./out/', import.meta.url).pathname; mkdirSync(SORTIE, { recursive: true });
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
const serveur = createServer((q, r) => { try { let c = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/jeune\//, '/'); if (c.endsWith('/')) c += 'index.html'; const f = readFileSync(RACINE + c); r.writeHead(200, { 'Content-Type': TYPES[c.split('.').pop()] ?? 'application/octet-stream' }); r.end(f); } catch { r.writeHead(404); r.end(); } });
const SITE = process.env.ADRESSE ?? await new Promise((ok) => serveur.listen(0, () => ok(`http://localhost:${serveur.address().port}/jeune/`))); // sous-dossier, comme GitHub Pages
const nav = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), erreurs = [];
const IPAD = { viewport: { width: 1180, height: 820 }, hasTouch: true }, TEL = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const ouvrir = async (o) => { const c = await nav.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', reducedMotion: 'reduce', serviceWorkers: 'block', ...o }), p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', (e) => erreurs.push(e.message)); p.on('dialog', (d) => d.accept()); p.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()); }); return p; };
const photo = async (p, nom) => { await p.waitForTimeout(500); const d = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); assert.ok(d <= 1, `${nom} déborde de ${d}px`); await p.screenshot({ path: `${SORTIE}q-${nom}.png`, fullPage: true }); };
const role = (p, r) => p.click(`#roles [data-r=${r}]`), pdf = async (p, zone, nom) => {
  const a = p.locator(`${zone} a[href^="blob:"]`); await a.waitFor(); const b = Buffer.from(await p.evaluate(async (h) => { const o = new Uint8Array(await (await fetch(h)).arrayBuffer()); let s = ''; for (const x of o) s += String.fromCharCode(x); return btoa(s); }, await a.getAttribute('href')), 'base64');
  assert.equal(b.subarray(0, 5).toString(), '%PDF-'); (await import('node:fs')).writeFileSync(`${SORTIE}${nom}.pdf`, b); };
const pret = async (p) => { await p.goto(SITE); await p.waitForSelector('.hero'); };

const parcours = async (o, n) => {
  const p = await ouvrir(o); await pret(p);
  // ----- Léa : ses actions et ses lectures -----
  await p.click('.etat-jour:has-text("action")'); await p.waitForSelector('h1:has-text("Nos actions")'); await photo(p, `${n}-lea-actions`);
  await p.click('.action:has-text("Poser un rappel") >> text=C’est fait'); await p.fill('#fn', 'Rappels posés'); await p.click('text=Oui, c’est fait'); await p.waitForSelector('.groupe:has-text("on en parle ensemble") >> text=Poser un rappel');
  await p.click('.action:has-text("Noter chaque jour") a.texte'); await p.waitForSelector('dialog .fiche'); await p.click('[aria-label=Fermer]');
  await p.click('.menu >> text=Savoir-faire'); await p.waitForSelector('.conseil:has-text("à lire")'); await p.click('#prot-P01 >> text=Lire et attester'); await photo(p, `${n}-lea-lecture`); await p.check('dialog [type=checkbox]'); await p.click('text=J’atteste l’avoir lue'); await p.waitForSelector('#prot-P01 .lu'); await photo(p, `${n}-lea-protocoles`);
  // ----- Un parent -----
  await role(p, 'parent'); await p.waitForSelector('text=Commencer'); await photo(p, `${n}-parent-accueil`); await p.click('text=Commencer'); await photo(p, `${n}-parent-question`);
  await p.click('text=Plutôt oui'); await p.waitForSelector('text=Question 2 sur 8'); await p.click('text="Retour"'); assert.equal(await p.locator('[aria-pressed=true][data-v="3"]').count(), 1); for (let i = 0; i < 8; i++) { await p.waitForSelector(`text=Question ${i + 1} sur 8`); await p.click(i === 3 ? '.nsp' : 'text=Tout à fait'); }
  await p.fill('#ac', 'Un <b>banc</b> dans l’entrée'); await photo(p, `${n}-parent-fin`); await p.click('text=Envoyer mon avis'); await p.waitForSelector('h1:has-text("Merci")');
  await p.reload(); await p.waitForSelector('text=Commencer');
  // ----- Nora : la démarche qualité -----
  await role(p, 'nora'); await p.waitForSelector('.hero'); await photo(p, `${n}-nora-accueil`); await p.click('.menu >> text=Qualité'); await p.waitForSelector('.action'); await pdf(p, '.pdf', 'plan'); await photo(p, `${n}-nora-actions`);
  await p.click('.action:has-text("Relire les projets") >> button:text("Confier")'); await p.selectOption('#mr', 'Camille'); await p.click('text="Enregistrer"'); await p.waitForSelector('.action:has-text("Relire les projets") .qui:has-text("Camille")');
  await p.click('text=Ajouter une action'); await p.fill('#at', 'Installer un banc dans l’entrée'); await p.selectOption('#ar', '*'); await p.click('text=Ajouter au plan'); await p.waitForSelector('.action:has-text("Installer un banc")'); await p.click('.action:has-text("Installer un banc") >> text=Détail'); await photo(p, `${n}-nora-detail`); await p.click('[aria-label=Fermer]');
  await p.click('.sous-menu >> text=Familles'); await p.waitForSelector('text=12 sur 26 familles'); await p.waitForSelector('.paroles >> text=Un <b>banc</b>'); await pdf(p, '.affiche', 'affiche'); await pdf(p, '.resultats', 'retour-familles'); await photo(p, `${n}-nora-familles`);
  await p.click('.avis li:has-text("Les parents ont leur place") >> text=En faire une action'); await p.fill('#at', 'Ouvrir un café des parents'); await p.click('text=Ajouter au plan'); await p.waitForSelector('text=Action ajoutée');
  await p.click('.sous-menu >> text=Protocoles'); await p.waitForSelector('text=Versions en vigueur'); await pdf(p, '#vue > .pdf', 'protocoles'); await photo(p, `${n}-nora-protocoles`);
  await p.click('.totaux li:has-text("Hygiène des professionnels") >> text=Détail'); await p.waitForSelector('.lectures >> text=Léa'); await p.click('[aria-label=Fermer]');
  await p.click('text=Dater plusieurs protocoles'); await p.fill('#vv', '2026-09-01'); await p.fill('#vl', 'Classeur bleu'); await photo(p, `${n}-nora-dater`); await p.click('dialog .bouton'); await p.waitForSelector('text=26 sur 26 datées');
  await p.click('.sous-menu >> text=Dossier PMI'); await p.waitForSelector('.points'); await pdf(p, '.pdf', 'controle'); await photo(p, `${n}-nora-controle`);
  await p.click('.echeances li:has-text("eau chaude") >> text=C’est fait'); await p.fill('#fp', 'Rapport n° 88'); await p.click('dialog >> text="Enregistrer"'); await p.waitForSelector('.echeances li:has-text("eau chaude") >> text=Rapport n° 88');
  await p.click('.sous-menu >> text=Projet'); await p.waitForSelector('.chemin'); await photo(p, `${n}-nora-projet`); await p.waitForSelector('text=Avant d’adopter', { state: 'detached' });
  await p.click('.sous-menu >> text=Actions'); await p.click('.action:has-text("Ouvrir un café") >> button:text("Confier")'); await p.selectOption('#mr', '*'); await p.click('text="Enregistrer"'); await p.waitForSelector('text=Enregistré.');
  await p.click('.sous-menu >> text=Projet'); await p.click('text=Adopter cette version'); await p.click('dialog .bouton'); await p.waitForSelector('text=Versions adoptées'); await pdf(p, '.pdf', 'projet'); await p.click('text="Ouvrir"'); await pdf(p, 'dialog .pdf', 'projet-adopte'); await p.click('[aria-label=Fermer]'); await p.click('.sous-menu >> text=Équipe'); await p.waitForSelector('text=Séance par séance');
  // ----- Edith : faire le point avec l'équipe, puis un audit devient des actions -----
  await role(p, 'edith'); await p.waitForSelector('.creches'); await photo(p, `${n}-edith-creches`);
  await p.click('.creches li:has-text("Les Ptits castors") h2'); await p.click('.sous-menu >> text=Actions'); await p.waitForSelector('text=Préparer les actions'); await photo(p, `${n}-edith-actions`);
  await p.click('.action:has-text("Préparer une desserte") >> text=Faire le point'); await p.check('[value=a_reprendre]'); await p.fill('#vn', 'Il manque les verres'); await photo(p, `${n}-edith-point`); await p.click('dialog .bouton'); await p.waitForSelector('.mot >> text=Il manque les verres');
  await p.click('.action:has-text("Poser un rappel") >> text=Faire le point'); await p.check('[value=acquis]'); await p.click('dialog .bouton'); await p.waitForSelector('.groupe:has(h2:has-text("En place")) >> text=Poser un rappel');
  await p.click('text=Préparer les actions'); await p.waitForSelector('.point'); assert.equal(await p.locator('.point.ecarte').count(), 1, 'un critère déjà suivi est décoché'); await photo(p, `${n}-edith-preparer`); await p.screenshot({ path: `${SORTIE}q-${n}-edith-preparer-vue.png` });
  await p.fill('#p0t', 'Relire le protocole des biberons'); await p.selectOption('#p0r', 'Nora'); await p.click('text=Enregistrer dans le plan'); await p.waitForSelector('.action:has-text("Relire le protocole des biberons")'); assert.equal(await p.locator('.recu-audit').count(), 0);
  for (const o2 of ['Familles', 'Protocoles', 'Dossier PMI', 'Projet', 'Réglages', 'Suivi']) { await p.click(`.sous-menu >> text=${o2}`); await photo(p, `${n}-edith-${o2.toLowerCase()}`); }
  await p.click('text=Noter ce que j’observe'); await p.waitForSelector('.observer');
  // ----- Le vrai outil d'audit, relié à la crèche -----
  await p.click('.sous-menu >> text=Audits'); await p.waitForSelector('text=Nouvel audit'); await p.click('text=Choisir les critères'); await p.waitForURL(/criteres/); const id = p.url().match(/audit\/([^/]+)/)[1]; await p.goto(`${SITE}audits/#/audit/${id}`); await p.waitForSelector('.critere');
  await p.locator('.critere').nth(0).locator('.n-1').click(); await p.locator('.critere').nth(0).locator('textarea').fill('Vu "deux" fois <i>'); await p.locator('.critere').nth(2).locator('.n-4').click();
  await p.click('.onglets >> text=Bilan'); await p.waitForSelector('text=Et après la visite'); await photo(p, `${n}-audit-bilan`); await p.click('text=Créer les actions à suivre');
  await p.waitForSelector('text=Préparer les actions'); assert.match(p.url(), /#creche\..*\.actions/); await p.click('text=Préparer les actions'); await p.waitForSelector('dialog >> text=Vu "deux" fois <i>'); await p.fill('#p0t', 'Action venue du vrai audit'); await p.click('text=Enregistrer dans le plan'); await p.waitForSelector('.action:has-text("Action venue du vrai audit")');
  // tout est gardé au rechargement, et Nora le voit
  await p.waitForTimeout(600); await p.reload(); await p.waitForSelector('.action:has-text("Action venue du vrai audit")'); await role(p, 'nora'); await p.click('.menu >> text=Qualité'); await p.waitForSelector('.action:has-text("Action venue du vrai audit")');
  await p.context().close();
};
// Edith choisit les fiches, Nora nomme, Léa tient la pharmacie.
const documentsEtStocks = async (o, n) => {
  const p = await ouvrir(o); await pret(p); const onglet = (t) => p.click(`.menu >> text=${t}`), rayon = (t) => p.click(`.rayons >> text=${t}`), fermer = () => p.click('[aria-label=Fermer]');
  // ----- Léa : responsable de la pharmacie -----
  await photo(p, `${n}-s-lea-accueil`); await p.click('.etat-jour:has-text("Vous en êtes responsable")'); await p.waitForSelector('text=Vous êtes responsable de ce stock'); await photo(p, `${n}-s-lea-pharmacie`);
  await p.click('.produit:has-text("Sérum")'); await photo(p, `${n}-s-article`); await p.click('dialog >> text="Jeté"'); await p.waitForSelector('.produit:not(.urgent):has-text("Sérum")');
  await p.click('.produit:has-text("Bande de gaze")'); await p.click('dialog [data-f=entree] [data-v="1"]'); await p.click('text=Ajouter au stock'); await p.waitForSelector('.produit:has-text("Bande de gaze") .qte:text("2")');
  await p.click('text="Faire le point"'); await p.check('[name=r][value="0"]'); await photo(p, `${n}-s-verifier`); await p.click('text=Signer le point'); await p.waitForSelector('text=Prochain point');
  await p.click('text=Points signés'); await pdf(p, 'dialog .pdf', 'pharmacie'); await p.waitForSelector('.journal li:nth-child(2)'); await fermer(); await p.click('text="Historique"'); await pdf(p, 'dialog .pdf', 'mouvements'); await fermer();
  await rayon('Couches'); await p.waitForSelector('text=C’est la direction qui la nomme'); assert.equal(await p.locator('text=Ajouter un article').count(), 0); await photo(p, `${n}-s-couches`);
  await p.click('text=Compter le stock'); const c = p.locator('.comptage input').nth(2); await c.fill('5'); await photo(p, `${n}-s-comptage`); await p.click('text=Enregistrer le comptage'); await p.waitForSelector('.produit:has-text("taille 4") .qte:text("5")'); await p.click('.produit:has-text("taille 4")'); await p.click('text=Sortir du stock'); await p.waitForSelector('.produit:has-text("taille 4") .qte:text("4")');
  await rayon('Repas'); await p.waitForSelector('text=Responsable : Inès'); assert.equal(await p.locator('text=Fixer un minimum').count(), 0); await photo(p, `${n}-s-repas`);
  await onglet('Savoir-faire'); await p.click('.sous-menu >> text=Fiches'); await p.waitForSelector('#fiches'); assert.equal(await p.locator('#fiches li').count(), 3);
  // ----- Nora : nommer -----
  await role(p, 'nora'); await p.click('.etat-jour:has-text("sans responsable")'); await p.waitForSelector('text=Pas encore de responsable'); await p.click('text="Nommer"'); await p.selectOption('#rq', { label: 'Sofia' }); await photo(p, `${n}-s-nommer`); await p.click('dialog .bouton'); await p.waitForSelector('text=Responsable : Sofia');
  await onglet('Accueil'); await p.waitForSelector('.hero'); assert.equal(await p.locator('text=sans responsable').count(), 0); await onglet('Qualité'); await p.click('.sous-menu >> text=Dossier PMI'); await p.waitForSelector('.points >> text=Pharmacie'); await photo(p, `${n}-s-controle`);
  // ----- Edith : choisir les documents -----
  await role(p, 'edith'); await p.click('.creches li:has-text("Les Ptits castors") h2'); await p.click('.sous-menu >> text=Documents'); await p.waitForSelector('text=3 sur 10 fiches'); await photo(p, `${n}-s-documents`);
  await p.click('.groupe:has(h2:has-text("Émotions")) >> text=Tout cocher'); await p.click('text="Transmises"'); assert.equal(await p.locator('.choix-fiches li').count(), 3); await p.uncheck('.choix-fiches li:has-text("desserte") input'); await p.waitForSelector('text=2 à transmettre, 1 à retirer'); await p.click('text="Toutes"'); await photo(p, `${n}-s-documents-choix`);
  await p.click('.envoi .bouton'); await p.click('text=Transmettre et retirer'); await p.waitForSelector('text=4 sur 10 fiches'); await p.fill('[type=search]', 'chagrin'); assert.equal(await p.locator('.choix-fiches li').count(), 1);
  await p.click('.sous-menu:not(.rayons) >> text=Stocks'); await rayon('Pharmacie'); await p.waitForSelector('text=Référentiel utilisé'); await photo(p, `${n}-s-edith-pharmacie`);
  await onglet('Contenus'); await p.waitForSelector('text=Référentiel de la pharmacie'); await photo(p, `${n}-s-contenus`); await p.click('.membres li:has-text("chagrin") >> text=Transmettre'); await p.click('dialog >> text=Toutes les crèches'); await p.click('dialog .bouton'); await p.waitForSelector('.membres li:has-text("chagrin"):has-text("toutes vos crèches")');
  await p.click('text=Modifier ou remplacer'); await p.fill('#pt', 'Référentiel de la PMI'); await p.fill('#pa', 'Gants <b> : 3\nAttelle'); await p.check('[name=valide]'); await photo(p, `${n}-s-referentiel`); await p.click('dialog .bouton'); await p.waitForSelector('text=2 articles');
  await role(p, 'lea'); await onglet('Stocks'); await rayon('Pharmacie'); await p.click('text=Ajouter ce qui manque'); await p.click('text=Créer la liste'); await p.waitForSelector('.produit:has-text("Gants <b>")');
  await onglet('Savoir-faire'); await p.click('.sous-menu >> text=Fiches'); await p.waitForSelector('#fiches li:has-text("chagrin") .nouveau'); assert.equal(await p.locator('#fiches li:has-text("desserte")').count(), 0); await photo(p, `${n}-s-lea-fiches`);
  await p.context().close();
};
try {
  const volet = process.argv[2];
  if (!volet || volet === 'stocks-tel') await documentsEtStocks(TEL, 'tel');
  if (!volet || volet === 'stocks-ipad') await documentsEtStocks(IPAD, 'ipad');
  if (!volet || volet === 'tel') await parcours(TEL, 'tel');
  if (!volet || volet === 'ipad') await parcours(IPAD, 'ipad');
  if (!volet || volet === 'divers') {
  // Un audit sans crèche connue : Edith choisit à quelle crèche le relier.
  const p = await ouvrir(TEL); await pret(p); await p.evaluate(() => localStorage.setItem('audits-a-suivre', JSON.stringify([{ audit: 'z', crecheId: null, creche: 'Autre nom', date: '2026-12-01', moyenne: 4, criteres: 1, axes: [], forts: [], points: [] }])));
  await role(p, 'edith'); await p.selectOption('.recu-audit select', { label: 'Les Renardeaux' }); await p.click('text=Continuer'); await p.click('text=Enregistrer les résultats'); await p.waitForSelector('text=Résultats de l’audit enregistrés'); await p.click('.sous-menu >> text=Familles'); await p.waitForSelector('text=Demander l’avis'); await photo(p, 'tel-vide-familles'); await p.click('.sous-menu >> text=Dossier PMI'); await p.click('text=Partir d’une liste courante'); await photo(p, 'tel-vide-modele'); await p.click('text=Créer la liste'); await p.waitForSelector('.echeances li:nth-child(12)');
  // Le QR code de la démo ouvre le questionnaire ; un lien périmé ne bloque pas les autres espaces.
  const q = await ouvrir(TEL); await q.goto(SITE + '?espace=parent'); await q.waitForSelector('text=Commencer'); await q.goto(SITE + '?espace=parent#avis.vieux'); await q.waitForSelector('text=Commencer');
  // Remise à zéro : les exemples reviennent
  await role(q, 'nora'); await q.click('.menu >> text=Qualité'); await q.click('text=Ajouter une action'); await q.fill('#at', 'Éphémère'); await q.click('text=Ajouter au plan'); await q.waitForSelector('.action:has-text("Éphémère")'); await q.waitForTimeout(500); await q.click('#remise'); await q.click('text=Tout remettre à zéro'); await q.waitForSelector('.action:has-text("Éphémère")', { state: 'detached' }); await q.waitForSelector('.action:has-text("Relire les projets")'); assert.equal(await q.locator('text=Éphémère').count(), 0);
  }
  assert.deepEqual(erreurs, []); console.log('Démo : OK');
} catch (x) { console.log((await nav.contexts().at(-1).pages()[0].innerText('body')).slice(0, 1500)); for (const [i, c] of nav.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${SORTIE}echec-demo-${process.argv[2] ?? ''}-${i}.png` }); console.log(erreurs); throw x; } finally { await nav.close(); serveur.close(); }
