import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import initSqlJs from 'sql.js';
import { traiter } from '../src/api.js';
import { nettoyer } from '../src/etiquettes.js';
import { codeTemporaire, pasActuel } from '../src/securite.js';
import { adapter } from './d1.mjs';
import { castor, parcours, quiz } from './exemple.mjs';
import { QUESTIONS, plusMois } from '../src/qualite.js';

const SQL = await initSqlJs();
const MIGRATIONS = new URL('../migrations/', import.meta.url), MIGRATION = readdirSync(MIGRATIONS).sort().map((f) => readFileSync(new URL(f, MIGRATIONS), 'utf8')).join('\n');
const MDP = 'un mot de passe long';
const IMAGE = 'data:image/jpeg;base64,' + 'A'.repeat(200);
const EDITH = { email: 'edith@exemple.fr', motdepasse: MDP };
let env, brut, A, B, admin, cleEdith, secours;

const appel = async (methode, chemin, corps, jeton, ip = '1.1.1.1') => traiter({ methode, chemin: '/api/' + chemin, corps, jeton, ip }, env);
const ok = async (...a) => { const r = await appel(...a); assert.equal(r.statut, 200, `${a[0]} ${a[1]} : ${JSON.stringify(r.corps)}`); return r.corps; };
const refus = async (statut, ...a) => { const r = await appel(...a); assert.equal(r.statut, statut, `${a[0]} ${a[1]} : ${JSON.stringify(r.corps)}`); return r.corps; };
const PIN = '2580';
const entrer = async (code, ip) => { const { etape, chiffres } = (await appel('POST', 'entrer', { code }, '', ip)).corps; return (await appel('POST', 'entrer', { code, [etape === 'choisir' ? 'nouveau' : 'pin']: chiffres === 6 ? '258013' : PIN }, '', ip)).jeton; };
const demain = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const produit = (o = {}) => ({ produit: 'Yaourt nature', marque: 'M', fournisseur: 'F', lot: 'L1', type_date: 'DLC', limite: demain(5), quantite: 4, emplacement: 'frigo', ...o });

async function creche(nom) {
  const { id } = await ok('POST', 'admin/creches', { nom, ville: '', mascotte: castor }, admin);
  const lea = await ok('POST', `admin/creches/${id}/membres`, { prenom: 'Léa', role: 'equipe' }, admin);
  const dir = await ok('POST', `admin/creches/${id}/membres`, { prenom: 'Nora', role: 'direction' }, admin);
  await ok('PUT', `admin/creches/${id}/programme`, { parcours: 'test', debut: demain(-8), objectifs: ['Objectif ' + nom] }, admin);
  return { id, code: lea.code, membre: lea.id, equipe: await entrer(lea.code), direction: await entrer(dir.code) };
}

beforeEach(async () => {
  brut = new SQL.Database(); brut.run(MIGRATION);
  env = { DB: adapter(brut), CLE_INSTALLATION: 'cle', lireEtiquettes: async (i) => [{ produit: 'Lait', n: i.length }] };
  cleEdith = (await appel('POST', 'initialiser', { cle: 'cle', prenom: 'Edith', email: 'edith@exemple.fr', motdepasse: MDP })).corps.cle;
  const r = await appel('POST', 'connexion', { ...EDITH, code: await codeTemporaire(cleEdith) }); admin = r.jeton; secours = r.corps.secours;
  await ok('POST', 'admin/contenus', parcours, admin); await ok('POST', 'admin/contenus', quiz, admin);
  A = await creche('A'); B = await creche('B');
});

test('installation : une seule fois, avec la bonne clé', async () => {
  await refus(403, 'POST', 'initialiser', { cle: 'cle', prenom: 'X', email: 'x@x.fr', motdepasse: MDP });
  brut = new SQL.Database(); brut.run(MIGRATION); env.DB = adapter(brut);
  await refus(401, 'POST', 'initialiser', { cle: 'faux', prenom: 'X', email: 'x@x.fr', motdepasse: MDP });
  env.CLE_INSTALLATION = undefined;
  await refus(401, 'POST', 'initialiser', { prenom: 'X', email: 'x@x.fr', motdepasse: MDP });
});

test('sans connexion, aucune donnée', async () => {
  for (const c of ['equipe/accueil', 'equipe/stock', 'equipe/hygiene', 'direction', 'admin/creches', 'admin/admins', 'admin/contenus']) await refus(401, 'GET', c, undefined, '');
  await refus(401, 'GET', 'admin/creches', undefined, 'jeton-invente');
});

test('une équipe et une direction n’accèdent à aucune route d’administration', async () => {
  const routes = [['GET', 'admin/creches'], ['GET', `admin/creches/${A.id}`], ['GET', `admin/creches/${B.id}`], ['GET', 'admin/admins'], ['GET', 'admin/contenus'],
    ['POST', 'admin/creches'], ['PATCH', `admin/creches/${A.id}`], ['DELETE', `admin/creches/${B.id}`], ['POST', `admin/creches/${B.id}/membres`], ['PUT', `admin/creches/${A.id}/observations`],
    ['GET', `admin/creches/${B.id}/stock`], ['POST', 'admin/contenus'], ['POST', 'admin/admins'], ['POST', 'admin/motdepasse']];
  for (const jeton of [A.equipe, A.direction]) for (const [m, c] of routes) await refus(403, m, c, {}, jeton);
  await refus(403, 'GET', 'direction', undefined, A.equipe);
  await refus(403, 'GET', 'equipe/accueil', undefined, admin);
});

test('cloisonnement : les stocks et la désinfection d’une crèche sont invisibles et intouchables pour une autre', async () => {
  await ok('POST', 'equipe/stock', { produits: [produit()], creche_id: B.id, creche: B.id }, A.equipe);
  await ok('POST', 'equipe/hygiene/taches', { taches: [{ zone: 'Repas', nom: 'Tables', frequence: 'jour', fois: 2 }] }, A.direction);
  const s = (await ok('GET', 'equipe/stock', undefined, A.equipe)).produits, t = (await ok('GET', 'equipe/hygiene', undefined, A.equipe)).taches;
  assert.equal(s.length, 1); assert.equal(t.length, 1);
  assert.equal((await ok('GET', 'equipe/stock', undefined, B.equipe)).produits.length, 0);
  assert.equal((await ok('GET', 'equipe/hygiene', undefined, B.equipe)).taches.length, 0);
  await refus(404, 'POST', `equipe/stock/${s[0].id}/sortir`, { motif: 'jete' }, B.equipe);
  await refus(404, 'POST', `equipe/stock/${s[0].id}/ouvrir`, { jours: 2 }, B.direction);
  await refus(404, 'POST', 'equipe/hygiene/passages', { tache: t[0].id }, B.equipe);
  await refus(404, 'DELETE', `equipe/hygiene/taches/${t[0].id}`, {}, B.direction);
  await ok('POST', 'equipe/hygiene/passages', { tache: t[0].id }, A.equipe);
  assert.equal((await ok('GET', `equipe/hygiene/registre/${demain(-2)}/${demain(2)}`, undefined, B.direction)).passages.length, 0);
  // même un admin doit passer par la bonne crèche
  await refus(404, 'POST', `admin/creches/${B.id}/stock/${s[0].id}/sortir`, { motif: 'jete' }, admin);
  await refus(404, 'POST', `admin/creches/${B.id}/membres/${A.membre}/code`, {}, admin);
});

test('cloisonnement : parcours, objectifs et auto-évaluation', async () => {
  const a = await ok('GET', 'equipe/accueil', undefined, A.equipe);
  assert.deepEqual(a.programme.objectifs, ['Objectif A']); assert.equal(a.programme.semaine, 2);
  await ok('PUT', 'equipe/avancement', { cle: 'seance:test:2', etat: { geste: 'oui' } }, A.equipe);
  await ok('POST', 'equipe/autoeval', { moment: 'debut', reponses: { c1: 2, c2: 3 } }, A.equipe);
  assert.equal((await ok('GET', 'direction', undefined, A.direction)).autoeval.debut.nombre, 1);
  const b = await ok('GET', 'direction', undefined, B.direction);
  assert.equal(b.autoeval.debut.nombre, 0); assert.equal(b.collectif.gestes, 0); assert.deepEqual(b.programme.objectifs, ['Objectif B']);
});

test('aucun résultat individuel ne remonte à la direction ni à l’admin', async () => {
  await ok('PUT', 'equipe/avancement', { cle: 'quiz:P01', etat: { score: 1 } }, A.equipe);
  await ok('PUT', 'equipe/avancement', { cle: 'seance:test:2', etat: { geste: 'non' } }, A.equipe);
  await ok('POST', 'equipe/autoeval', { moment: 'debut', reponses: { c1: 1, c2: 1 } }, A.equipe);
  await refus(409, 'POST', 'equipe/autoeval', { moment: 'debut', reponses: { c1: 4, c2: 4 } }, A.equipe);
  const d = await ok('GET', 'direction', undefined, A.direction), f = await ok('GET', `admin/creches/${A.id}`, undefined, admin);
  assert.equal(d.autoeval.debut.moyennes, null, 'moyenne masquée sous 3 réponses');
  assert.ok(!/score/.test(JSON.stringify(d) + JSON.stringify(f)));
  assert.ok(!JSON.stringify(d).includes('Léa'));
  for (const c of [2, 3]) { const m = await ok('POST', `admin/creches/${A.id}/membres`, { prenom: 'P' + c }, admin); await ok('POST', 'equipe/autoeval', { moment: 'debut', reponses: { c1: c, c2: c } }, await entrer(m.code)); }
  assert.equal((await ok('GET', 'direction', undefined, A.direction)).autoeval.debut.moyennes.c1, 2);
  const cols = brut.exec('SELECT * FROM autoeval')[0].columns; assert.deepEqual(cols, ['id', 'creche_id', 'parcours_id', 'moment', 'reponses']);
});

test('codes : jamais stockés en clair, remplaçables, coupés avec l’accès', async () => {
  assert.match(A.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.ok(!JSON.stringify(brut.exec('SELECT * FROM comptes')).includes(A.code.replace(/-/g, '')));
  assert.ok(!JSON.stringify(brut.exec('SELECT * FROM sessions')).includes(A.equipe));
  assert.ok(await entrer(A.code.toLowerCase().replace(/-/g, ' ')));
  const { code } = await ok('POST', `admin/creches/${A.id}/membres/${A.membre}/code`, {}, admin);
  await refus(401, 'GET', 'equipe/accueil', undefined, A.equipe);
  await refus(401, 'POST', 'entrer', { code: A.code }, '');
  const j = await entrer(code); await ok('GET', 'equipe/accueil', undefined, j);
  await ok('DELETE', `admin/creches/${A.id}/membres/${A.membre}`, {}, admin);
  await refus(401, 'GET', 'equipe/accueil', undefined, j);
});

test('la directrice gère son équipe, et seulement elle', async () => {
  const m = await ok('POST', 'direction/membres', { prenom: 'Zoé', creche_id: B.id }, A.direction), zoe = await entrer(m.code);
  await ok('POST', 'equipe/hygiene/taches', { taches: [{ zone: 'Repas', nom: 'Tables', frequence: 'jour', fois: 2 }] }, A.direction);
  await ok('POST', 'equipe/hygiene/passages', { tache: (await ok('GET', 'equipe/hygiene', undefined, zoe)).taches[0].id }, zoe);
  await ok('POST', 'equipe/stock', { produits: [produit()] }, zoe);
  assert.equal((await ok('GET', 'direction/membres', undefined, A.direction)).membres.length, 3);
  assert.equal((await ok('GET', 'direction/membres', undefined, B.direction)).membres.length, 2);
  await refus(400, 'POST', 'direction/membres', { prenom: 'Chef', role: 'direction' }, A.direction);
  await refus(409, 'POST', 'direction/membres', { prenom: 'zoé' }, A.direction);
  const nora = (await ok('GET', 'direction/membres', undefined, A.direction)).membres.find((x) => x.role === 'direction');
  for (const [v, c] of [['POST', '/code'], ['POST', '/secret'], ['DELETE', '']]) {
    await refus(403, v, `direction/membres/${nora.id}${c}`, {}, A.direction);
    await refus(404, v, `direction/membres/${m.id}${c}`, {}, B.direction);
    await refus(403, v, `direction/membres/${m.id}${c}`, {}, A.equipe);
  }
  await refus(403, 'GET', 'direction/membres', undefined, A.equipe);
  await ok('DELETE', `direction/membres/${m.id}`, {}, A.direction);
  await refus(401, 'GET', 'equipe/accueil', undefined, zoe); await refus(401, 'POST', 'entrer', { code: m.code }, '');
  // le départ n'efface pas les registres
  assert.equal((await ok('GET', `equipe/hygiene/registre/${demain(-2)}/${demain(2)}`, undefined, A.direction)).passages[0].par, 'Zoé');
  assert.equal(brut.exec('SELECT recu_par FROM stock')[0].values[0][0], 'Zoé');
});

test('code secret : la directrice ne peut pas entrer à la place de quelqu’un', async () => {
  const e = (c) => ['POST', 'entrer', c, ''], chemin = `direction/membres/${A.membre}`;
  await ok('PUT', 'equipe/protocoles', { protocole: 'P01', statut: 'non_connu' }, A.equipe);
  await ok('POST', 'equipe/questions', { texte: 'Privé' }, A.equipe);
  const r = await appel(...e({ code: A.code })); assert.deepEqual([r.corps.etape, r.jeton], ['secret', undefined]);
  const { code } = await ok('POST', `${chemin}/code`, {}, A.direction);
  const n = await appel(...e({ code, nouveau: '4826' })); assert.equal(n.jeton, undefined, 'un nouveau code ne remplace pas le code secret');
  for (let i = 0; i < 5; i++) await refus(401, ...e({ code, pin: '000' + i }));
  await refus(429, ...e({ code, pin: PIN }));
  assert.ok(!JSON.stringify(brut.exec('SELECT pin FROM comptes')).includes(PIN));
  // repartir à zéro efface les réponses avant de rouvrir l'accès
  const z = await ok('POST', `${chemin}/secret`, {}, A.direction);
  for (const nouveau of ['1111', '1234', '12', 'abcd']) await refus(400, ...e({ code: z.code, nouveau }));
  const j = await entrer(z.code);
  assert.deepEqual((await ok('GET', 'equipe/protocoles', undefined, j)).statuts, {});
  assert.deepEqual((await ok('GET', 'equipe/questions', undefined, j)).questions, []);
  assert.equal((await ok('GET', `admin/creches/${A.id}/questions`, undefined, admin)).questions.length, 1);
});

test('tablette partagée, code de direction plus long, liste des accès à relire', async () => {
  const dir = await ok('POST', `admin/creches/${A.id}/membres`, { prenom: 'Jo', role: 'direction' }, admin);
  await refus(400, 'POST', 'entrer', { code: dir.code, nouveau: '2580' }, ''); await refus(400, 'POST', 'entrer', { code: dir.code, nouveau: '123456' }, '');
  const { jeton } = await appel('POST', 'entrer', { code: A.code, pin: PIN, partage: true }, '');
  const reste = () => brut.exec('SELECT expire FROM sessions WHERE partage = 1')[0].values[0][0] - Date.now();
  assert.ok(reste() <= 30 * 60_000); assert.equal((await ok('GET', 'moi', undefined, jeton)).compte.partage, true);
  brut.run('UPDATE sessions SET expire = ? WHERE partage = 1', [Date.now() + 60_000]); await ok('GET', 'equipe/accueil', undefined, jeton); assert.ok(reste() > 25 * 60_000, 'prolongée par l’usage');
  brut.run('UPDATE sessions SET expire = ? WHERE partage = 1', [Date.now() - 1]); await refus(401, 'GET', 'equipe/accueil', undefined, jeton);
  assert.equal((await ok('GET', 'equipe/accueil', undefined, A.direction)).revue, false);
  brut.run('UPDATE creches SET cree = ?', [demain(-100)]);
  assert.equal((await ok('GET', 'equipe/accueil', undefined, A.direction)).revue, true); assert.equal((await ok('GET', 'equipe/accueil', undefined, A.equipe)).revue, false);
  await refus(403, 'POST', 'direction/revue', {}, A.equipe); await ok('POST', 'direction/revue', {}, A.direction);
  assert.equal((await ok('GET', 'equipe/accueil', undefined, A.direction)).revue, false); assert.equal((await ok('GET', 'equipe/accueil', undefined, B.direction)).revue, true);
});

test('fin de location : l’accès se ferme, les données restent', async () => {
  await ok('PATCH', `admin/creches/${A.id}`, { fin: demain(-2) }, admin);
  await refus(401, 'GET', 'equipe/accueil', undefined, A.equipe); await refus(403, 'POST', 'entrer', { code: A.code }, '');
  await ok('GET', 'equipe/accueil', undefined, B.equipe);
  await ok('PATCH', `admin/creches/${A.id}`, { fin: null }, admin); await ok('GET', 'equipe/accueil', undefined, A.equipe);
});

test('essais limités, par adresse et par e-mail', async () => {
  for (let i = 0; i < 10; i++) await refus(401, 'POST', 'entrer', { code: 'AAAA-AAAA-AAAA' }, '', '9.9.9.9');
  await refus(429, 'POST', 'entrer', { code: A.code }, '', '9.9.9.9');
  assert.ok(await entrer(A.code, '8.8.8.8'));
  for (let i = 0; i < 10; i++) await refus(401, 'POST', 'connexion', { email: 'edith@exemple.fr', motdepasse: 'faux' }, '', '7.7.7.' + i);
  await refus(429, 'POST', 'connexion', { email: 'edith@exemple.fr', motdepasse: MDP }, '', '6.6.6.6');
});

test('mot de passe : connexion, changement, déconnexion', async () => {
  const autre = (await appel('POST', 'connexion', { email: 'Edith@exemple.fr ', motdepasse: MDP, code: secours[0] })).jeton; assert.ok(autre);
  await refus(400, 'POST', 'admin/motdepasse', { ancien: 'faux', nouveau: 'encore plus long' }, admin);
  await ok('POST', 'admin/motdepasse', { ancien: MDP, nouveau: 'encore plus long' }, admin);
  await refus(401, 'GET', 'admin/creches', undefined, autre); await ok('GET', 'admin/creches', undefined, admin);
  await ok('POST', 'sortir', {}, admin); await refus(401, 'GET', 'admin/creches', undefined, admin);
});

test('stocks : ordre par urgence, périmé jamais utilisable, ouverture, seuil', async () => {
  await ok('POST', 'equipe/stock', { produits: [produit({ limite: demain(9), lot: 'loin' }), produit({ limite: demain(1), lot: 'proche' }), produit({ limite: demain(-2), lot: 'perime', quantite: 1 })] }, A.equipe);
  const lire = async () => (await ok('GET', 'equipe/stock', undefined, A.equipe));
  let { produits } = await lire();
  assert.deepEqual(produits.map((p) => p.lot), ['perime', 'proche', 'loin']);
  await refus(409, 'POST', `equipe/stock/${produits[0].id}/sortir`, { motif: 'utilise' }, A.equipe);
  await refus(409, 'POST', `equipe/stock/${produits[0].id}/ouvrir`, { jours: 3 }, A.equipe);
  await ok('POST', `equipe/stock/${produits[0].id}/sortir`, { motif: 'jete' }, A.equipe);
  await refus(409, 'POST', `equipe/stock/${produits[1].id}/sortir`, { motif: 'utilise', quantite: 9 }, A.equipe);
  await ok('POST', `equipe/stock/${produits[2].id}/ouvrir`, { jours: 0 }, A.equipe);
  produits = (await lire()).produits;
  assert.equal(produits[0].lot, 'loin'); assert.equal(produits[0].jours, 0); assert.equal(produits[0].quantite, 1);
  assert.equal(produits.reduce((t, p) => t + p.quantite, 0), 8);
  await refus(403, 'PUT', 'equipe/stock/seuil', { produit: 'yaourt nature', minimum: 10 }, A.equipe);
  await ok('PUT', 'equipe/stock/seuil', { produit: 'yaourt nature', minimum: 10 }, A.direction);
  assert.equal((await lire()).seuils[0].manque, 2);
  assert.deepEqual((await lire()).connus.map((p) => p.produit), ['Yaourt nature'], 'un produit reçu plusieurs fois n’apparaît qu’une fois');
  assert.deepEqual((await ok('GET', 'equipe/stock', undefined, B.equipe)).connus, [], 'une crèche ne voit pas les produits d’une autre');
  const h = (await ok('GET', 'equipe/stock/historique', undefined, A.direction)).sorties;
  assert.equal(h.length, 1); assert.equal(h[0].lot, 'perime'); assert.equal(h[0].par, 'Léa');
  for (const o of [{ limite: '2026-02-31' }, { limite: '' }, { quantite: 0 }, { produit: ' ' }, { emplacement: 'x' }]) await refus(400, 'POST', 'equipe/stock', { produits: [produit(o)] }, A.equipe);
});

test('lecture photo : limites par personne, par crèche, et images vérifiées', async () => {
  await refus(400, 'POST', 'equipe/lecture', { images: ['data:image/svg+xml;base64,AAAA'] }, A.equipe);
  await refus(400, 'POST', 'equipe/lecture', { images: Array(5).fill(IMAGE) }, A.equipe);
  const r = await ok('POST', 'equipe/lecture', { images: [IMAGE, IMAGE] }, A.equipe);
  assert.equal(r.produits[0].n, 2); assert.deepEqual(r.reste, { jour: 9, mois: 99, limite_mois: 100 });
  for (let i = 0; i < 9; i++) await ok('POST', 'equipe/lecture', { images: [IMAGE] }, A.equipe);
  await refus(429, 'POST', 'equipe/lecture', { images: [IMAGE] }, A.equipe);
  await ok('PATCH', `admin/creches/${A.id}`, { lectures_mois: 11 }, admin);
  await ok('POST', 'equipe/lecture', { images: [IMAGE] }, A.direction);
  await refus(429, 'POST', 'equipe/lecture', { images: [IMAGE] }, A.direction);
  assert.equal((await ok('GET', 'equipe/lecture', undefined, B.equipe)).mois, 100);
  assert.equal((await ok('GET', 'equipe/stock', undefined, A.equipe)).produits.length, 0, 'une lecture n’entre rien en stock');
  env.lireEtiquettes = null; await refus(503, 'POST', 'equipe/lecture', { images: [IMAGE] }, B.equipe);
});

test('lecture photo : une date impossible est effacée', () => {
  assert.deepEqual(nettoyer([{ limite: '2026-02-31', quantite: 0 }, { limite: '2026-03-01', quantite: 3 }, { limite: '12/03/2026', quantite: 2 }]).map((p) => [p.limite, p.quantite]), [['', 1], ['2026-03-01', 3], ['', 2]]);
});

test('désinfection : signature, annulation de la sienne seulement, historique conservé', async () => {
  await refus(403, 'POST', 'equipe/hygiene/taches', { taches: [{ zone: 'Z', nom: 'N', frequence: 'jour' }] }, A.equipe);
  await ok('POST', 'equipe/hygiene/taches', { taches: [{ zone: 'Z', nom: 'N', frequence: 'jour' }, { zone: 'Z', nom: 'S', frequence: 'semaine' }] }, A.direction);
  const t = async (j = A.equipe) => (await ok('GET', 'equipe/hygiene', undefined, j)).taches;
  await ok('POST', 'equipe/hygiene/passages', { tache: (await t())[0].id, remarque: 'RAS' }, A.equipe);
  const f = (await t())[0].passages[0]; assert.equal(f.par, 'Léa'); assert.equal(f.amoi, true);
  assert.equal((await t(A.direction))[0].passages[0].amoi, false);
  await refus(403, 'DELETE', `equipe/hygiene/passages/${f.id}`, {}, A.direction);
  await ok('DELETE', `equipe/hygiene/taches/${(await t())[0].id}`, {}, A.direction);
  assert.equal((await t()).length, 1);
  assert.equal((await ok('GET', `equipe/hygiene/registre/${demain(-1)}/${demain(1)}`, undefined, A.direction)).passages.length, 1);
});

test('suppression d’une crèche : confirmation, puis effacement complet', async () => {
  await ok('POST', 'equipe/stock', { produits: [produit()] }, A.equipe);
  await refus(400, 'DELETE', `admin/creches/${A.id}`, { confirmation: 'B' }, admin);
  await ok('DELETE', `admin/creches/${A.id}`, { confirmation: 'A' }, admin);
  await refus(401, 'GET', 'equipe/accueil', undefined, A.equipe);
  for (const table of ['comptes', 'stock', 'programmes']) assert.equal(brut.exec(`SELECT COUNT(*) FROM ${table} WHERE creche_id = '${A.id}'`)[0].values[0][0], 0);
  await ok('GET', 'equipe/accueil', undefined, B.equipe);
});

test('questions à Edith : visibles de leur autrice et des admins, jamais d’une autre personne', async () => {
  await ok('POST', 'equipe/questions', { texte: 'Comment faire ?' }, A.equipe);
  assert.equal((await ok('GET', 'equipe/questions', undefined, A.direction)).questions.length, 0);
  assert.equal((await ok('GET', `admin/creches/${B.id}/questions`, undefined, admin)).questions.length, 0);
  const [q] = (await ok('GET', `admin/creches/${A.id}/questions`, undefined, admin)).questions; assert.equal(q.prenom, 'Léa');
  await refus(404, 'PUT', `admin/creches/${B.id}/questions/${q.id}`, { reponse: 'x' }, admin);
  await refus(403, 'PUT', `admin/creches/${A.id}/questions/${q.id}`, { reponse: 'x' }, A.equipe);
  await ok('PUT', `admin/creches/${A.id}/questions/${q.id}`, { reponse: 'On en parle mardi.' }, admin);
  assert.equal((await ok('GET', 'equipe/questions', undefined, A.equipe)).questions[0].reponse, 'On en parle mardi.');
});

test('protocoles : réponse personnelle modifiable, seuls les totaux remontent, crèche par crèche', async () => {
  await refus(400, 'PUT', 'equipe/protocoles', { protocole: 'X99', statut: 'connu' }, A.equipe);
  await refus(400, 'PUT', 'equipe/protocoles', { protocole: 'P01', statut: 'peut-être' }, A.equipe);
  await ok('PUT', 'equipe/protocoles', { protocole: 'P01', statut: 'connu' }, A.equipe);
  await ok('PUT', 'equipe/protocoles', { protocole: 'P01', statut: 'non_connu' }, A.equipe);
  assert.deepEqual((await ok('GET', 'equipe/protocoles', undefined, A.equipe)).statuts, { P01: 'non_connu' });
  assert.deepEqual((await ok('GET', 'equipe/protocoles', undefined, A.direction)).statuts, {});
  const p01 = async (c, j) => (await ok('GET', c, undefined, j)).groupes[1].protocoles[0];
  assert.deepEqual([(await p01('direction/protocoles', A.direction)).reponses, (await p01('direction/protocoles', A.direction)).totaux], [1, null]);
  await ok('PUT', 'equipe/protocoles', { protocole: 'P01', statut: 'applique' }, A.direction);
  const m = await ok('POST', `admin/creches/${A.id}/membres`, { prenom: 'P' }, admin); await ok('PUT', 'equipe/protocoles', { protocole: 'P01', statut: 'non_connu' }, await entrer(m.code));
  assert.deepEqual((await p01(`admin/creches/${A.id}/protocoles`, admin)).totaux, { applique: 1, connu: 0, non_connu: 2 });
  assert.equal((await p01('direction/protocoles', B.direction)).reponses, 0);
  await refus(403, 'GET', 'direction/protocoles', undefined, A.equipe); await refus(403, 'GET', `admin/creches/${A.id}/protocoles`, undefined, A.direction);
});

test('fiches d’Edith : lisibles par les équipes, modifiables par les admins', async () => {
  const f = { format: 'fiches-eaje', fiches: [{ id: 'f1', titre: 'T', theme: 'Repas', texte: 'Texte' }] };
  await refus(403, 'POST', 'admin/contenus', f, A.direction); await ok('POST', 'admin/contenus', f, admin);
  await ok('PUT', 'admin/fiches/f1/creches', { creches: [A.id] }, admin);
  assert.equal((await ok('GET', 'equipe/fiches', undefined, A.equipe)).fiches[0].titre, 'T');
  await ok('DELETE', 'admin/contenus/fiche/f1', {}, admin);
  assert.equal((await ok('GET', 'equipe/fiches', undefined, A.equipe)).fiches.length, 0);
});

test('contenus : fichiers invalides refusés', async () => {
  for (const c of [{}, { format: 'quiz-eaje', quiz: [{ id: '../x', titre: 't', questions: [] }] }, { format: 'parcours-eaje', parcours: { id: 'x' } }]) await refus(400, 'POST', 'admin/contenus', c, admin);
});

test('double vérification : code temporaire conforme à la norme', async () => {
  // Vecteur du RFC 6238 (clé « 12345678901234567890 »), réduit à 6 chiffres.
  assert.equal(await codeTemporaire('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', Math.floor(59 / 30)), '287082');
  assert.equal(await codeTemporaire('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', Math.floor(1111111109 / 30)), '081804');
});

test('double vérification : le mot de passe seul n’ouvre rien, un code ne sert qu’une fois', async () => {
  const r = await appel('POST', 'connexion', EDITH); assert.deepEqual(r.corps, { etape: 'code' }); assert.equal(r.jeton, undefined);
  await refus(401, 'POST', 'connexion', { ...EDITH, code: await codeTemporaire(cleEdith) }); // déjà utilisé à l'activation
  await ok('POST', 'connexion', { ...EDITH, code: await codeTemporaire(cleEdith, pasActuel() + 1) });
  assert.equal(secours.length, 8); assert.ok(!JSON.stringify(brut.exec('SELECT * FROM comptes')).includes(secours[0].replace(/-/g, '')));
  await ok('POST', 'connexion', { ...EDITH, code: secours[0].toLowerCase() }); await refus(401, 'POST', 'connexion', { ...EDITH, code: secours[0] });
  for (let i = 0; i < 4; i++) await refus(401, 'POST', 'connexion', { ...EDITH, code: 'AAAA' + i });
  await refus(429, 'POST', 'connexion', { ...EDITH, code: secours[1] });
});

test('téléphone perdu : un autre administrateur débloque, avec son propre mot de passe', async () => {
  const lp = { email: 'lp@exemple.fr', motdepasse: 'un autre mot de passe' }; await ok('POST', 'admin/admins', { prenom: 'LP', ...lp }, admin);
  const { cle } = await ok('POST', 'connexion', lp), autre = (await appel('POST', 'connexion', { ...lp, code: await codeTemporaire(cle) })).jeton;
  const { moi } = await ok('GET', 'admin/admins', undefined, admin);
  await refus(403, 'POST', `admin/admins/${moi}/double`, lp, A.direction);
  await refus(400, 'POST', `admin/admins/${moi}/double`, { motdepasse: 'faux' }, autre);
  await refus(404, 'POST', `admin/admins/${A.membre}/double`, lp, autre);
  await ok('POST', `admin/admins/${moi}/double`, lp, autre);
  await refus(401, 'GET', 'admin/creches', undefined, admin);
  const r = await ok('POST', 'connexion', EDITH); assert.equal(r.etape, 'activer'); assert.notEqual(r.cle, cleEdith);
  await refus(401, 'POST', 'connexion', { ...EDITH, code: secours[2] });
  assert.equal((await ok('POST', 'connexion', { ...EDITH, code: await codeTemporaire(r.cle) })).secours.length, 8);
});

// ---------- Démarche qualité ----------
const jourP = (n) => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date(Date.now() + n * 864e5));
const action = (o = {}) => ({ titre: 'Rester assise', responsable: 'Léa', echeance: jourP(10), ressource: 'quiz:P01', ...o });
const audit = (o = {}) => ({ audit: 'a1', le: jourP(-1), moyenne: 2.5, criteres: 12, axes: [{ titre: 'Axe 1', moyenne: 2.5 }], forts: ['Bien'], actions: [action({ critere: '4', source: 'Audit', constat: 'Constat' }), action({ critere: '9', responsable: '' })], ...o });
const plan = async (c = 'equipe', j = A.direction) => (await ok('GET', `${c}/actions`, undefined, j)).actions;
const tout = (v) => Object.fromEntries(QUESTIONS.map((q) => [q.id, v]));

test('plan d’actions : de l’audit au point fait ensemble, chacune à sa place', async () => {
  const adm = `admin/creches/${A.id}`;
  for (const j of [A.equipe, A.direction]) await refus(403, 'POST', 'equipe/evaluations', audit(), j);
  assert.equal((await ok('POST', `${adm}/evaluations`, audit(), admin)).ajoutees, 2);
  assert.equal((await ok('POST', `${adm}/evaluations`, audit(), admin)).ajoutees, 0, 'le même audit envoyé deux fois ne double rien');
  assert.equal((await plan()).length, 2); assert.equal((await plan('equipe', B.direction)).length, 0);
  const [a, b] = await plan(); assert.deepEqual([a.ressource.titre, a.journal[0].par, a.origine], ['Quiz test', 'Edith', 'audit']);
  const u = (x) => `equipe/actions/${x.id}`;
  await refus(404, 'POST', `${u(a)}/faite`, {}, B.direction); await refus(404, 'PATCH', u(a), {}, B.direction); await refus(404, 'POST', `admin/creches/${B.id}/actions/${a.id}/point`, { constat: 'acquis' }, admin);
  await refus(403, 'POST', `${u(b)}/faite`, {}, A.equipe); await refus(403, 'PATCH', u(a), { echeance: jourP(3) }, A.equipe); await refus(403, 'DELETE', u(a), {}, A.equipe); await refus(403, 'POST', 'equipe/actions', action(), A.equipe);
  // la direction confie et change la date, sans réécrire le constat d'Edith ni effacer son action
  await ok('PATCH', u(b), { responsable: '*', echeance: jourP(20), titre: 'Autre chose' }, A.direction); await refus(403, 'DELETE', u(b), {}, A.direction);
  const b2 = (await plan()).find((x) => x.id === b.id); assert.deepEqual([b2.titre, b2.responsable, b2.echeance], ['Rester assise', '*', jourP(20)]);
  await refus(400, 'PATCH', u(b), { responsable: 'Inconnue' }, A.direction); await refus(400, 'PATCH', u(b), { ressource: 'quiz:absent' }, A.direction);
  await refus(409, 'POST', `${adm}/actions/${a.id}/point`, { constat: 'acquis' }, admin);
  await ok('POST', `${u(a)}/faite`, { note: 'Fait' }, A.equipe); await refus(409, 'POST', `${u(a)}/faite`, {}, A.equipe);
  await refus(403, 'POST', `${u(a)}/point`, { constat: 'acquis' }, A.equipe); await refus(404, 'POST', `${u(a)}/point`, { constat: 'acquis' }, B.direction);
  assert.equal((await ok('GET', 'admin/creches', undefined, admin)).creches.find((k) => k.id === A.id).plan.a_verifier, 1);
  await refus(400, 'POST', `${adm}/actions/${a.id}/point`, { constat: 'a_reprendre', echeance: '' }, admin);
  assert.equal((await plan()).find((x) => x.id === a.id).statut, 'faite', 'une date oubliée ne change rien');
  await ok('POST', `${adm}/actions/${a.id}/point`, { constat: 'a_reprendre', echeance: jourP(15), note: 'Encore un effort' }, admin);
  await ok('POST', `${u(a)}/faite`, {}, A.equipe); await ok('POST', `${u(a)}/rouvrir`, {}, A.equipe); await ok('POST', `${u(a)}/faite`, {}, A.equipe);
  await ok('POST', `${u(a)}/point`, { constat: 'acquis' }, A.direction); // la direction conclut sans attendre Edith
  const f = (await plan()).find((x) => x.id === a.id); assert.equal(f.statut, 'verifiee'); assert.deepEqual(f.journal.map((j) => j.quoi), ['creee', 'faite', 'a_reprendre', 'faite', 'rouverte', 'faite', 'verifiee']);
  await refus(409, 'PATCH', u(a), { echeance: jourP(3) }, A.direction); await refus(409, 'POST', `${u(a)}/rouvrir`, {}, A.equipe);
});

test('plan d’actions : actions de la direction, retard, départ d’une personne', async () => {
  await ok('POST', 'equipe/actions', action({ origine: 'audit', echeance: jourP(-1) }), A.direction);
  let [x] = await plan(); assert.deepEqual([x.origine, x.retard, x.parti], ['direction', true, false]);
  await ok('DELETE', `direction/membres/${A.membre}`, {}, A.direction); [x] = await plan(); assert.deepEqual([x.responsable, x.parti], ['Léa', true]);
  await ok('PATCH', `equipe/actions/${x.id}`, { titre: 'Nouveau texte', responsable: 'Léa', echeance: x.echeance }, A.direction); // on peut garder l'ancien nom
  for (const o of [{ titre: ' ' }, { echeance: 'demain' }, { ressource: 'parcours:test' }]) await refus(400, 'POST', 'equipe/actions', action(o), A.direction);
  await ok('DELETE', `equipe/actions/${x.id}`, {}, A.direction); assert.equal((await plan()).length, 0);
});

test('avis des familles : anonymes, masqués sous cinq réponses, fermés à la date', async () => {
  await refus(403, 'GET', 'equipe/consultations', undefined, A.equipe); await refus(403, 'POST', 'equipe/consultations', { fin: jourP(5) }, A.equipe);
  await refus(400, 'POST', 'equipe/consultations', { fin: jourP(-1) }, A.direction); await ok('POST', 'equipe/consultations', { fin: jourP(5), familles: 20 }, A.direction); await refus(409, 'POST', 'equipe/consultations', { fin: jourP(5) }, A.direction);
  const { jeton } = await ok('GET', 'equipe/consultations', undefined, A.direction), lien = `avis/${jeton}`;
  assert.equal((await ok('GET', lien, undefined, '')).questions.length, QUESTIONS.length); await refus(404, 'GET', 'avis/inconnu', undefined, '');
  await refus(400, 'POST', lien, { reponses: { ...tout(3), accueil: 5 } }, ''); await refus(400, 'POST', lien, { reponses: {} }, '');
  for (let i = 0; i < 4; i++) await ok('POST', lien, { reponses: tout(4), aime: 'Les sorties' }, '');
  let [k] = (await ok('GET', 'equipe/consultations', undefined, A.direction)).consultations; assert.deepEqual([k.nombre, k.questions, k.aime.length], [4, null, 0]);
  await ok('POST', lien, { reponses: { ...tout(2), place: 0 } }, '');
  [k] = (await ok('GET', `admin/creches/${A.id}/consultations`, undefined, admin)).consultations; assert.equal(k.questions[0].moyenne, 3.6); assert.deepEqual([k.questions.at(-1).nombre, k.questions.at(-1).moyenne], [4, 4], '« je ne sais pas » ne compte pas');
  assert.deepEqual(brut.exec('SELECT * FROM avis')[0].columns, ['id', 'consultation_id', 'reponses', 'aime', 'change']);
  assert.equal((await ok('GET', 'equipe/consultations', undefined, B.direction)).consultations.length, 0); await refus(404, 'POST', `equipe/consultations/${k.id}/fermer`, {}, B.direction);
  for (let i = 0; i < 40; i++) await appel('POST', lien, { reponses: tout(1) }, '', '5.5.5.5'); await refus(429, 'POST', lien, { reponses: tout(1) }, '', '5.5.5.5'); await ok('POST', lien, { reponses: tout(4) }, '', '6.6.6.6');
  await ok('POST', `equipe/consultations/${k.id}/fermer`, {}, A.direction); assert.equal((await ok('GET', lien, undefined, '')).ouverte, false); await refus(409, 'POST', lien, { reponses: tout(4) }, '');
  await ok('POST', 'equipe/actions', action({ origine: 'familles', ref: `familles:${k.id}:place` }), A.direction); await refus(409, 'POST', 'equipe/actions', action({ origine: 'familles', ref: `familles:${k.id}:place` }), A.direction);
});

test('attestations : nominatives, liées à une version, gardées après un départ', async () => {
  const v = (o) => ({ protocoles: ['P01', 'R03'], version: jourP(-30), revoir: jourP(300), lieu: 'Classeur', ...o }), lire = { protocole: 'P01', version: jourP(-30) };
  await refus(403, 'PUT', 'equipe/attestations', v(), A.equipe); await refus(404, 'POST', 'equipe/attestations', lire, A.equipe);
  for (const o of [{ protocoles: [] }, { protocoles: ['X'] }, { version: jourP(2) }, { revoir: jourP(-40) }, { lieu: '' }]) await refus(400, 'PUT', 'equipe/attestations', v(o), A.direction);
  await ok('PUT', 'equipe/attestations', v(), A.direction); await ok('POST', 'equipe/attestations', lire, A.equipe); await ok('POST', 'equipe/attestations', lire, A.equipe); await refus(404, 'POST', 'equipe/attestations', lire, B.equipe); await refus(403, 'POST', `admin/creches/${A.id}/attestations`, lire, admin);
  const p01 = async () => (await ok('GET', 'equipe/attestations', undefined, A.direction)).versions.find((x) => x.protocole === 'P01');
  assert.deepEqual([(await p01()).lus.map((x) => x.prenom), (await p01()).manquent], [['Léa'], ['Nora']]);
  assert.ok(!JSON.stringify(await ok('GET', 'equipe/attestations', undefined, A.equipe)).includes('Nora'));
  await ok('PUT', 'equipe/attestations', v({ protocoles: ['P01'], version: jourP(-1) }), A.direction); assert.deepEqual((await p01()).lus, [], 'une nouvelle version est à relire'); await refus(409, 'POST', 'equipe/attestations', lire, A.equipe);
  await ok('POST', 'equipe/attestations', { ...lire, version: jourP(-1) }, A.equipe); await ok('DELETE', `direction/membres/${A.membre}`, {}, A.direction);
  assert.deepEqual([(await p01()).lus.length, (await p01()).partis], [0, 1]); assert.equal(brut.exec('SELECT COUNT(*) FROM attestations')[0].values[0][0], 2);
});

test('échéances et contrôle : prochaine date calculée, crèche par crèche', async () => {
  assert.deepEqual([plusMois('2026-01-31', 1), plusMois('2028-02-29', 12), plusMois('2026-12-31', 6), plusMois('2026-11-15', 2)], ['2026-02-28', '2029-02-28', '2027-06-30', '2027-01-15']);
  for (const c of ['echeances', 'controle', 'projet']) await refus(403, 'GET', `equipe/${c}`, undefined, A.equipe);
  await ok('POST', 'equipe/echeances', { echeances: [{ nom: 'Extincteurs', mois: 12, prochaine: jourP(-2) }] }, A.direction); const [e] = (await ok('GET', 'equipe/echeances', undefined, A.direction)).echeances; assert.equal(e.jours, -2);
  await refus(404, 'POST', `equipe/echeances/${e.id}/faite`, { le: jourP(0) }, B.direction); await refus(400, 'POST', `equipe/echeances/${e.id}/faite`, { le: jourP(1) }, A.direction);
  await ok('POST', `equipe/echeances/${e.id}/faite`, { le: jourP(0), preuve: 'Rapport 12' }, A.direction);
  const c = await ok('GET', 'equipe/controle', undefined, A.direction); assert.deepEqual([c.echeances[0].prochaine, c.echeances[0].faites[0].preuve, c.attendues, c.projet], [plusMois(jourP(0), 12), 'Rapport 12', 0, null]);
  assert.equal((await ok('GET', 'equipe/controle', undefined, B.direction)).echeances.length, 0);
});

test('projet d’évaluation : rempli par les données, adopté complet, puis figé', async () => {
  const p = async (j = A.direction) => ok('GET', 'equipe/projet', undefined, j), adopter = [{ le: jourP(0) }, A.direction];
  await refus(409, 'POST', 'equipe/projet/adopter', ...adopter);
  const { saisi } = await p(); await refus(400, 'PUT', 'equipe/projet', { ...saisi, places: 'trente' }, A.direction);
  await ok('PUT', 'equipe/projet', { ...saisi, gestionnaire: 'G', adresse: 'Rue', places: '30' }, A.direction); await refus(409, 'POST', 'equipe/projet/adopter', ...adopter);
  await ok('POST', `admin/creches/${A.id}/evaluations`, audit(), admin); await refus(409, 'POST', 'equipe/projet/adopter', ...adopter); // une action reste à confier
  for (const x of await plan()) await ok('PATCH', `equipe/actions/${x.id}`, { responsable: 'Léa' }, A.direction);
  await refus(400, 'POST', 'equipe/projet/adopter', { le: jourP(1) }, A.direction); await ok('POST', 'equipe/projet/adopter', ...adopter);
  await ok('PUT', 'equipe/projet', { ...(await p()).saisi, gestionnaire: 'Changé' }, A.direction);
  const { versions } = await p(), v = await ok('GET', `equipe/projet/versions/${versions[0].id}`, undefined, A.direction); assert.deepEqual([v.saisi.gestionnaire, v.plan.length, v.evaluation.moyenne, v.adopte_le], ['G', 2, 2.5, jourP(0)]);
  await refus(404, 'GET', `equipe/projet/versions/${versions[0].id}`, undefined, B.direction); assert.equal((await p(B.direction)).versions.length, 0);
  await ok('DELETE', `admin/creches/${A.id}`, { confirmation: 'A' }, admin); for (const t of ['actions', 'actions_journal', 'evaluations', 'projets', 'projets_versions']) assert.equal(brut.exec(`SELECT COUNT(*) FROM ${t}`)[0].values[0][0], 0, t);
});

test('documents : une crèche ne lit que les fiches qu’Edith lui transmet', async () => {
  const fiche = (id) => ({ id, titre: 'T ' + id, theme: 'Repas', texte: 'Texte' }), lues = async (j) => (await ok('GET', 'equipe/fiches', undefined, j)).fiches.map((f) => f.id);
  await ok('POST', 'admin/contenus', { format: 'fiches-eaje', fiches: ['f1', 'f2', 'f3'].map(fiche) }, admin);
  assert.deepEqual(await lues(A.equipe), [], 'rien ne part sans choix d’Edith');
  await ok('PUT', `admin/creches/${A.id}/fiches`, { ajouter: ['f1', 'f2', 'inconnue'] }, admin); await ok('PUT', 'admin/fiches/f3/creches', { creches: [A.id, B.id, 'inconnue'] }, admin);
  assert.deepEqual(await lues(A.equipe), ['f1', 'f2', 'f3']); assert.deepEqual(await lues(B.direction), ['f3']);
  await ok('PUT', `admin/creches/${A.id}/fiches`, { retirer: ['f1'] }, admin); await ok('PUT', 'admin/fiches/f3/creches', { creches: [B.id] }, admin);
  assert.deepEqual(await lues(A.equipe), ['f2']); assert.deepEqual(await lues(B.equipe), ['f3']);
  await refus(403, 'PUT', `admin/creches/${A.id}/fiches`, { ajouter: ['f1'] }, A.direction); await refus(403, 'PUT', 'admin/fiches/f1/creches', { creches: [A.id] }, A.direction); await refus(403, 'GET', 'admin/fiches', undefined, A.direction);
  // modifier une fiche garde ses destinataires ; la relier à une action la transmet
  await ok('POST', 'admin/contenus', { format: 'fiches-eaje', fiches: [fiche('f2')] }, admin); assert.deepEqual(await lues(A.equipe), ['f2']);
  const action = { titre: 'Agir', responsable: '', echeance: demain(9), ressource: 'fiche:f1' };
  await refus(400, 'POST', 'equipe/actions', action, A.direction);
  assert.equal((await ok('GET', 'equipe/actions', undefined, A.direction)).formations.some((f) => f.cle === 'fiche:f1'), false);
  await ok('POST', `admin/creches/${A.id}/actions`, action, admin); assert.deepEqual(await lues(A.equipe), ['f1', 'f2']);
  await ok('PUT', `admin/creches/${A.id}/fiches`, { retirer: ['f1'] }, admin); assert.equal((await ok('GET', 'equipe/actions', undefined, A.equipe)).actions[0].ressource, null, 'pas de lien mort');
  await ok('DELETE', 'admin/contenus/fiche/f3', {}, admin); assert.equal(brut.exec("SELECT COUNT(*) FROM fiches_creches WHERE fiche_id = 'f3'")[0].values[0][0], 0);
});

test('mise à jour : les fiches déjà publiées restent lisibles partout', () => {
  const b = new SQL.Database(), f = readdirSync(MIGRATIONS).sort().map((x) => readFileSync(new URL(x, MIGRATIONS), 'utf8'));
  b.run(f[0]); b.run(f[1]); b.run("INSERT INTO creches (id, nom, mascotte, cree) VALUES ('k', 'K', '{}', '2026'); INSERT INTO contenus VALUES ('fiche', 'f', 0, 'T', '{}', '2026-12-01T10:00:00Z'), ('quiz', 'q', 0, 'Q', '{}', '2026')"); b.run(f[2]);
  assert.deepEqual(b.exec('SELECT * FROM fiches_creches')[0].values, [['k', 'f', '2026-12-01']]);
});

test('responsables de stock : nommées par la direction seulement, libérées au départ', async () => {
  const R = 'equipe/stock/responsables', lire = async (j) => (await ok('GET', R, undefined, j)), b = (await ok('GET', R, undefined, B.direction)).personnes[0];
  assert.deepEqual((await lire(A.equipe)).personnes, []);
  await refus(403, 'PUT', R, { rayon: 'repas', compte: A.membre }, A.equipe); await refus(403, 'PUT', `admin/creches/${A.id}/stock/responsables`, { rayon: 'repas', compte: A.membre }, admin);
  await refus(400, 'PUT', R, { rayon: 'repas', compte: b.id }, A.direction); await refus(400, 'PUT', R, { rayon: 'x', compte: A.membre }, A.direction);
  await ok('PUT', R, { rayon: 'repas', compte: A.membre }, A.direction); await ok('PUT', R, { rayon: 'pharmacie', compte: A.membre }, A.direction);
  assert.deepEqual((await lire(A.equipe)).rayons.map((x) => x.moi), [true, true, false]);
  // la responsable règle son stock, pas celui des autres
  await ok('PUT', 'equipe/stock/seuil', { produit: 'Lait', minimum: 2 }, A.equipe);
  await ok('POST', 'equipe/stock/rayon/pharmacie/articles', { articles: [{ nom: 'Compresses', minimum: 2 }] }, A.equipe); await refus(403, 'POST', 'equipe/stock/rayon/couches/articles', { articles: [{ nom: 'Taille 4', minimum: 2 }] }, A.equipe);
  assert.equal((await ok('GET', `admin/creches/${A.id}/stock/responsables`, undefined, admin)).rayons[0].responsable.prenom, 'Léa');
  await ok('DELETE', `direction/membres/${A.membre}`, {}, A.direction); assert.equal((await lire(A.direction)).rayons.filter((x) => x.responsable).length, 0);
});

test('pharmacie : périmé jamais compté, sortie par date, vérification signée', async () => {
  const P = 'equipe/stock/rayon/pharmacie', d = async () => ok('GET', P, undefined, A.equipe);
  assert.equal((await d()).referentiel.valide, false);
  await refus(403, 'POST', `${P}/articles`, { articles: [{ nom: 'Compresses', minimum: 5 }] }, A.equipe); await refus(409, 'POST', `${P}/controles`, { regles: [] }, A.direction);
  await ok('POST', `${P}/articles`, { articles: [{ nom: 'Compresses', minimum: 5 }] }, A.direction); await refus(409, 'POST', `${P}/articles`, { articles: [{ nom: 'compresses ', minimum: 5 }] }, A.direction);
  const id = (await d()).articles[0].id, a = `${P}/articles/${id}`;
  await refus(400, 'POST', `${a}/entree`, { quantite: 2, limite: demain(-3) }, A.equipe); await refus(400, 'POST', `${a}/entree`, { quantite: 0 }, A.equipe); await refus(404, 'POST', `${a}/entree`, { quantite: 1 }, B.equipe);
  await ok('POST', `${a}/entree`, { quantite: 4, limite: demain(90) }, A.equipe); await ok('POST', `${a}/entree`, { quantite: 3, limite: demain(10) }, A.equipe); await ok('POST', `${a}/entree`, { quantite: 2, limite: demain(5) }, A.equipe);
  brut.run('UPDATE articles_lots SET limite = ? WHERE quantite = 2', [demain(-2)]);
  let x = (await d()).articles[0]; assert.deepEqual([x.total, x.perimes, x.manque, x.proche], [7, 1, 0, true]);
  await refus(409, 'POST', `${a}/sortie`, { quantite: 8 }, A.equipe); await ok('POST', `${a}/sortie`, { quantite: 4 }, A.equipe);
  x = (await d()).articles[0]; assert.deepEqual(x.lots.map((l) => l.quantite), [2, 3], 'la date la plus proche part d’abord, le périmé reste à jeter'); assert.equal(x.manque, 2);
  await refus(403, 'POST', `${P}/controles`, { regles: [0] }, A.equipe); await refus(403, 'POST', `admin/creches/${A.id}/stock/rayon/pharmacie/controles`, { regles: [0] }, admin); await ok('POST', `${P}/controles`, { regles: [0], note: 'x' }, A.direction);
  await ok('POST', `${a}/jeter`, { lot: x.lots[0].id }, A.equipe);
  const f = await d(); assert.deepEqual([f.controle.a_faire, f.controles[0].constat.perimes, f.controles[0].constat.regles[1].ok, f.articles[0].perimes], [false, ['Compresses'], false, 0]);
  assert.equal((await ok('GET', `${P}/historique`, undefined, A.equipe)).mouvements.length, 5);
  const c = (await ok('GET', 'equipe/controle', undefined, A.direction)).stocks.find((s) => s.id === 'pharmacie'); assert.deepEqual([c.manques, c.controle.a_faire], [1, false]);
  assert.deepEqual((await ok('GET', P, undefined, B.equipe)).articles, []);
});

test('pharmacie : Edith remplace le référentiel pour toutes les crèches', async () => {
  const r = { titre: 'PMI', source: 'Document X', valide: true, mois: 2, regles: ['Rangée'], articles: [{ nom: 'Gants', minimum: 1 }] };
  await refus(403, 'PUT', 'admin/pharmacie', r, A.direction); await refus(400, 'PUT', 'admin/pharmacie', { ...r, articles: [...r.articles, { nom: 'gants', minimum: 1 }] }, admin); await refus(400, 'PUT', 'admin/pharmacie', { ...r, source: '' }, admin);
  await ok('PUT', 'admin/pharmacie', r, admin); const d = await ok('GET', 'equipe/stock/rayon/pharmacie', undefined, A.equipe); assert.deepEqual([d.referentiel.titre, d.absents.length, d.referentiel.mois], ['PMI', 1, 2]);
  await ok('DELETE', 'admin/pharmacie', {}, admin); assert.equal((await ok('GET', 'admin/pharmacie', undefined, admin)).referentiel.valide, false);
});

test('couches : comptage et jours d’avance', async () => {
  const P = 'equipe/stock/rayon/couches'; await ok('POST', `${P}/articles`, { articles: [{ nom: 'Taille 4', minimum: 3 }] }, A.direction);
  const lire = async () => (await ok('GET', P, undefined, A.equipe)).articles[0], a = `${P}/articles/${(await lire()).id}`;
  await ok('POST', `${a}/entree`, { quantite: 20 }, A.equipe); assert.equal((await lire()).autonomie, null, 'pas de prévision sans recul');
  brut.run('UPDATE articles_mouvements SET le = ?', [new Date(Date.now() - 14 * 864e5).toISOString()]);
  assert.equal((await ok('POST', `${a}/compter`, { quantite: 6 }, A.equipe)).ecart, -14); assert.deepEqual([(await lire()).total, (await lire()).autonomie], [6, 6]);
  await ok('POST', `${a}/compter`, { quantite: 8 }, A.equipe); assert.equal((await lire()).total, 8); await refus(400, 'POST', `${a}/compter`, { quantite: -1 }, A.equipe);
});
