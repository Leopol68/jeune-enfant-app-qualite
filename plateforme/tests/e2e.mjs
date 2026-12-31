// Parcours complet dans un navigateur, sur `wrangler dev` (port 8787) avec une base locale vide. Lancer : npm run e2e
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { codeTemporaire } from '../src/securite.js';
import { parcours, quiz } from './exemple.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.ADRESSE || 'http://localhost:8787', SORTIE = new URL('./out/', import.meta.url).pathname; mkdirSync(SORTIE, { recursive: true });
const contenu = process.env.PARCOURS ? JSON.parse(readFileSync(process.env.PARCOURS, 'utf8')) : parcours;
const fichier = (nom, j) => ({ name: nom, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(j)) });
const nav = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const erreurs = [];
const ouvrir = async (o) => { const c = await nav.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', reducedMotion: 'reduce', ...o }), p = await c.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => erreurs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/40[0-9]|429/.test(m.text())) erreurs.push(m.text()); }); return p; };
const largeurOk = async (p, nom) => { const d = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(d <= 1, `${nom} déborde de ${d}px`); };
const photo = async (p, nom) => { await p.waitForTimeout(700); await largeurOk(p, nom); await p.screenshot({ path: `${SORTIE}${nom}.png`, fullPage: true }); };
const IPAD = { viewport: { width: 1180, height: 820 } }, TEL = { viewport: { width: 390, height: 844 }, hasTouch: true };

try {
  // ----- Administratrice -----
  const a = await ouvrir(IPAD);
  await a.goto(URL_ + '/#installer');
  await a.fill('#cle', 'cle-de-test-locale'); await a.fill('#prenom', 'Edith'); await a.fill('#email', 'edith@exemple.fr'); await a.fill('#mdp', 'mot de passe de test'); await a.click('text=Créer le compte'); await a.waitForSelector('.qr svg'); await photo(a, 'double'); await a.click('summary'); await a.fill('#otp', await codeTemporaire((await a.textContent('.cle')).replace(/ /g, ''))); await a.click('text="Activer"'); await a.waitForSelector('.secours li:nth-child(8)'); const secours = await a.textContent('.secours li'); await photo(a, 'secours'); await a.check('[type=checkbox]'); await a.click('text=Ouvrir mon espace');
  await a.waitForSelector('text=Bienvenue dans votre espace');
  await a.click('text=Contenus');
  await a.setInputFiles('[data-c=importer]', fichier('p.json', contenu)); await a.waitForSelector(`text=${contenu.parcours.titre}`);
  await a.setInputFiles('[data-c=importer]', fichier('q.json', quiz)); await a.waitForSelector('text=Quiz test');
  await a.click('text=Écrire une fiche'); await a.fill('#ft', 'Ma fiche'); await a.fill('#fh', 'Repas'); await a.fill('#fx', 'Un texte.\n\n- un <b>point</b>'); await a.click('text=Enregistrer et choisir les crèches'); await a.waitForSelector('.membres >> text=Ma fiche');
  await photo(a, 'admin-contenus');
  await a.click('text=Mes crèches'); await a.click('text=Nouvelle crèche'); await a.fill('#nom', 'Les Ptits castors'); await a.click('button:has-text("Casquette")'); await a.click('button:has-text("Foulard")'); await photo(a, 'admin-nouvelle');
  await a.click('text=Créer la crèche'); await a.waitForSelector('text=Ajouter des personnes');
  const codes = async (noms, dir) => { await a.fill('#pre', noms); await a.check(`input[value=${dir ? 'direction' : 'equipe'}]`); await a.click('text=Créer les codes'); await a.waitForSelector('.codes li'); const c = await a.$$eval('.codes strong', (l) => l.map((x) => x.textContent)); if (!dir) await photo(a, 'admin-codes'); await a.click('[aria-label=Fermer]'); return c; };
  const secret = async (p, prenom, nouveau, pin = '2580', commun) => { await p.waitForSelector(`h1:has-text("Bonjour ${prenom}")`); await p.fill('#pin', pin); if (nouveau) await p.fill('#pin2', pin); if (commun) await p.check('[value=creche]'); await p.click('.carte-entree .bouton'); };
  const [cLea] = await codes('Léa\nInès'); const [cNora] = await codes('Nora', true);
  await a.click('.sous-menu >> text=Documents'); await a.check('.choix-fiches input'); await a.click('.envoi .bouton'); await a.waitForSelector('text=1 sur 1 fiche');
  await a.click('.sous-menu >> text=Suivi'); await a.fill('#deb', new Date(Date.now() - 8 * 864e5).toISOString().slice(0, 10)); await a.fill('[name=o0]', 'Un adulte assis à chaque table'); await a.click('text=Lancer le parcours'); await a.waitForSelector('text=Séance par séance');
  await a.click('text=Noter ce que j’observe'); await a.click('.observer li:first-child button:has-text("Parfois")'); await a.waitForSelector('.observer [aria-pressed=true]'); await photo(a, 'admin-observer');
  // l'outil d'audit reste là, réservé aux admins
  await a.goto(URL_ + '/audits/'); await a.waitForSelector('.topbar'); await a.waitForTimeout(500); assert.ok(await a.$('.espace')); await photo(a, 'audits');
  assert.equal(await a.evaluate(() => getComputedStyle(document.body).fontFamily.includes('Nunito')), true);

  // ----- Direction : tâches -----
  const d = await ouvrir(IPAD); await d.goto(URL_); await d.fill('#code', cNora); await d.click('button:has-text("Entrer")'); await secret(d, 'Nora', true, '258013'); await d.waitForSelector('.hero');
  await d.click('.menu >> text=Nettoyage'); await d.click('text=Partir du modèle'); await d.waitForSelector('text=Plan de change');
  await d.click('text=Régler les tâches'); await photo(d, 'direction-reglage'); await d.click('[aria-label=Fermer]');

  // ----- Équipe, téléphone -----
  const e = await ouvrir(TEL); await e.goto(URL_); await e.waitForTimeout(1500); await photo(e, 'entree');
  await e.fill('#code', 'AAAA-AAAA-AAAA'); await e.click('button:has-text("Entrer")'); await e.waitForSelector('#message.erreur');
  await e.fill('#code', ''); await e.locator('#code').pressSequentially(cLea.replace(/-/g, '').toLowerCase()); assert.equal(await e.inputValue('#code'), cLea);
  await e.click('button:has-text("Entrer")'); await e.waitForSelector('#pin2'); await photo(e, 'code-secret'); await secret(e, 'Léa', true); await e.waitForSelector('.hero'); await e.waitForTimeout(2000); await photo(e, 'equipe-accueil');
  for (const f of ['/admin/admin.js', '/audits/']) assert.equal(await e.evaluate((u) => fetch(u, { headers: { Accept: '*/*' } }).then((r) => r.status), f), 403);
  assert.equal(await e.evaluate(() => document.cookie), '', 'le cookie de session est illisible depuis la page');
  await e.click('.hero .bouton'); await photo(e, 'autoeval');
  for (let i = 0; i < contenu.parcours.criteres.length; i++) { await e.waitForSelector(`text=Question ${i + 1} sur`); await e.click('.niveaux button:nth-child(2)'); }
  await e.waitForSelector('text=Merci !'); await e.click('text=Retour à l’accueil');
  await e.click('text=Commencer la séance'); await photo(e, 'seance-1'); await e.click('text=Que feriez-vous ?'); await e.click('.reactions button >> nth=1'); await photo(e, 'seance-2'); await e.click('button:has-text("Continuer")'); await e.click('button:has-text("Continuer")'); await photo(e, 'seance-4'); await e.click('text=J’ai compris'); await e.waitForSelector('text=Bien joué'); await e.waitForTimeout(1500); await photo(e, 'seance-fin'); await e.click('text=Retour à l’accueil');
  await e.click('.choix-geste >> text=En partie'); await e.waitForSelector('text=Vous êtes à jour');
  // stocks
  await e.click('.menu >> text=Stocks'); await e.click('text=Ajouter à la main');
  const j = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const saisir = async (i, nom, jour, n) => { const r = e.locator('.recu').nth(i); await r.locator('[data-c2=produit]').fill(nom); await r.locator('[data-c2=lot]').fill('L' + i); await r.locator('[data-c2=limite]').fill(jour); await r.locator('[data-c2=quantite]').fill(String(n)); };
  await saisir(0, 'Yaourt nature', j(1), 12); await photo(e, 'reception'); await e.click('text=Ajouter un autre produit'); await saisir(1, 'Compote', j(40), 6); await e.click('text=Ajouter un autre produit'); await saisir(2, 'Lait entier', j(-1), 1);
  await e.click('.pied-fen button'); await e.click('dialog >> text="Enregistrer"'); await e.waitForSelector('text=À jeter maintenant'); await photo(e, 'stocks');
  await e.click('.produit.urgent'); assert.equal(await e.locator('dialog >> text="Utilisé"').count(), 0); await e.click('dialog >> text=Jeté'); await e.waitForSelector('text=Noté comme jeté');
  await e.click('text=Compote'); await e.click('text=Je viens de l’ouvrir'); await e.click('text=2 jours'); await e.waitForSelector('text=Ouverture notée'); await e.click('text=Compote'); await photo(e, 'stock-fiche'); await e.click('[aria-label=Fermer]');
  await e.fill('[type=search]', 'yaourt'); assert.equal(await e.locator('.produit').count(), 1);
  // quantité : seul le chiffre change, puis l'historique se lit en PDF
  await e.fill('[type=search]', ''); await e.locator('.produit:has-text("Compote")').last().click(); const plus = await e.$('[data-a=plus]'); await plus.click(); assert.equal(await plus.evaluate((x) => x.isConnected), true); await e.click('[aria-label=Fermer]');
  await e.click('text=Historique et recherche'); await e.waitForSelector('.pdf a[href^="blob:"]'); await e.click('[aria-label=Fermer]');
  // nettoyage
  await e.click('.menu >> text=Nettoyage'); await e.locator('.cocher').first().click(); await e.waitForSelector('.signature'); await e.click('[aria-label*="Température"]'); await e.fill('#rel', '3.5'); await e.click('text="Signer"'); await e.waitForSelector('text=3.5'); await photo(e, 'nettoyage'); await e.click('text=Registre'); await e.waitForSelector('td'); await e.waitForSelector('.pdf a[href^="blob:"]'); await photo(e, 'registre'); await e.click('[aria-label=Fermer]');
  // savoir-faire
  await e.click('.menu >> text=Savoir-faire'); await e.locator('.protocoles li').nth(0).locator('[data-v=non_connu]').click(); await e.locator('.protocoles li').nth(1).locator('[data-v=applique]').click(); await e.waitForSelector('text=2 sur 26'); await photo(e, 'protocoles'); await e.reload(); await e.waitForSelector('.protocoles li:nth-child(1) [data-v=non_connu][aria-pressed=true]');
  await e.click('.sous-menu >> text=Fiches'); await e.click('text=Ma fiche'); await e.waitForSelector('.fiche li'); assert.equal(await e.locator('.fiche b').count(), 0, 'le HTML saisi reste du texte'); await e.click('[aria-label=Fermer]'); await photo(e, 'savoir');
  await e.click('.sous-menu >> text=Quiz'); await e.click('text=Quiz test'); await e.click('text=Oui'); await photo(e, 'quiz'); await e.click('text=Question suivante'); await e.click('.choix button >> nth=0'); await e.click('text=Voir mon résultat'); await e.waitForSelector('text=1 sur 2'); await e.click('text=Autres quiz'); await e.waitForSelector('text=1/2');
  await e.click('text=Demander à Edith'); await e.fill('#q', 'Que faire quand un enfant refuse tout ?'); await e.click('text=Envoyer à Edith'); await e.waitForSelector('text=En attente de réponse');

  // ----- Retour admin et direction -----
  await a.goto(URL_ + '/#creches'); await a.waitForSelector('text=1 question de l’équipe'); await photo(a, 'admin-creches'); await a.click('text=1 question de l’équipe'); await a.fill('textarea', 'On regarde ça ensemble mardi.'); await a.click('text=Répondre à Léa'); await a.waitForSelector('.reponse');
  for (const o of ['Suivi', 'Actions', 'Familles', 'Protocoles', 'Dossier PMI', 'Projet', 'Stocks', 'Nettoyage', 'Réglages']) { await a.click(`.sous-menu >> text=${o}`); await a.waitForTimeout(500); await photo(a, 'admin-' + o.toLowerCase()); }
  await a.click('.sous-menu >> text=Protocoles'); await a.waitForSelector('.pdf a[href^="blob:"]');
  await a.evaluate(() => { const f = URL.createObjectURL; URL.createObjectURL = (b) => { window.dernierPdf = b; return f.call(URL, b); }; }); await a.click('.sous-menu >> text=Stocks'); await a.waitForSelector('text=À racheter'); await a.click('.sous-menu >> text=Protocoles'); await a.waitForSelector('.pdf a[href^="blob:"]');
  assert.ok((await a.evaluate(async () => new TextDecoder('latin1').decode(await window.dernierPdf.arrayBuffer()))).match(/\/Type\s*\/Page\b/g).length <= 2, 'protocoles : deux pages au plus');
  await a.click('.sous-menu >> text=Réglages'); await a.click('.etat-jour:has-text("La mascotte")'); await a.click('text=Panda'); await a.waitForTimeout(1500); await photo(a, 'admin-mascotte'); await a.click('text=Renard'); await a.click('text=Enregistrer la mascotte'); await a.waitForSelector('text=Mascotte enregistrée');
  await d.reload(); await d.click('.menu >> text=Qualité'); await d.click('.sous-menu >> text=Arrivées et départs'); await d.fill('#pre', 'Zoé'); await d.click('text=Créer les codes'); const cZoe = await d.locator('.codes strong').textContent(); await photo(d, 'direction-code'); await d.click('[aria-label=Fermer]');
  const z = await ouvrir(TEL); await z.goto(URL_); await z.fill('#code', cZoe); await z.click('button:has-text("Entrer")'); await secret(z, 'Zoé', true, '2580', true); await z.waitForSelector('.hero');
  await z.click('text=Zoé, quitter mon espace'); await z.waitForSelector('text=Qui êtes-vous'); await photo(z, 'qui'); await z.click('.gens >> text=Zoé'); await secret(z, 'Zoé'); await z.waitForSelector('.hero');
  const zoe = d.locator('.membres li', { hasText: 'Zoé' }); await photo(d, 'direction-personnes'); await zoe.locator('text=Code perdu').click(); await photo(d, 'direction-aide'); await d.click('[aria-label=Fermer]');
  await zoe.locator('text=Départ').click(); await d.click('text="Retirer son accès"'); await d.waitForSelector('text=L’accès de Zoé est coupé'); assert.equal(await zoe.count(), 0); await z.reload(); await z.click('.gens >> text=Zoé'); await z.waitForSelector('#code'); await z.context().close();
  await d.click('.sous-menu >> text=Équipe'); await d.waitForSelector('text=pour rester anonymes'); await photo(d, 'direction-equipe'); await d.click('.menu >> text=Accueil'); await d.waitForSelector('text=Bonjour'); await d.waitForTimeout(2000); await photo(d, 'direction-accueil');
  await d.context().close(); // la 3D sans carte graphique est lente : pas trop de pages à la fois
  // fin de location : l'équipe est coupée aussitôt
  await a.click('.sous-menu >> text=Réglages'); await a.fill('#fin', j(-2)); await a.click('text="Enregistrer"'); await a.waitForSelector('text=Enregistré.'); await e.reload(); await e.waitForSelector('text=Qui êtes-vous');
  await a.click('.menu .sortie'); await a.waitForSelector('#code'); await a.goto(URL_ + '/#creches'); await a.waitForSelector('#code');
  await a.click('text=Espace administrateur'); await a.fill('#email', 'edith@exemple.fr'); await a.fill('#mdp', 'mot de passe de test'); await a.click('text=Se connecter'); await photo(a, 'code-temporaire'); await a.fill('#otp', secours); await a.click('text="Entrer"'); await a.click('.menu >> text=Accès'); await a.waitForSelector('text=Il vous reste 7 codes'); await photo(a, 'admin-acces');
  assert.deepEqual(erreurs, []); console.log('Parcours complet : OK');
} catch (x) { for (const [i, c] of nav.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${SORTIE}echec-${i}.png` }); console.log(erreurs); throw x; } finally { await nav.close(); }
