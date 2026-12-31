// Remplace le serveur par la même API, exécutée ici sur une base en mémoire remplie d'exemples.
import { traiter } from './api/api.js';
import { codeTemporaire } from './api/securite.js';
import { adapter } from './api/d1.js';

const [contenus, [schema]] = await Promise.all(['contenus.json', 'schema.json'].map((f) => fetch(f).then((r) => r.json())));
// Les essais restent dans ce navigateur, d'une visite à l'autre. Une nouvelle version de la base repart des exemples.
const ouvrirMemoire = () => new Promise((ok, non) => { const r = indexedDB.open('demo-creche', 1); r.onupgradeneeded = () => r.result.createObjectStore('demo'); r.onsuccess = () => ok(r.result); r.onerror = () => non(r.error); });
const memoire = async (mode, f) => { const b = await ouvrirMemoire(); return new Promise((ok, non) => { const t = b.transaction('demo', mode), r = f(t.objectStore('demo')); t.oncomplete = () => { b.close(); ok(r.result); }; t.onabort = t.onerror = () => { b.close(); non(t.error); }; }); };
const version = schema + JSON.stringify(contenus), garde = await memoire('readonly', (m) => m.get('etat')).catch(() => null), reprise = garde?.version === version ? garde : null;
const SQL = await window.initSqlJs(), brut = new SQL.Database(reprise?.base); if (!reprise) brut.run(schema);
const jour = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(d); };
const env = { DB: adapter(brut), CLE_INSTALLATION: 'demo', lireEtiquettes: async () => {
  await new Promise((r) => setTimeout(r, 1600));
  return [
    { produit: 'Yaourt nature brassé', marque: 'La Ferme du Pré', fournisseur: 'Frais Services', lot: 'L6358B', type_date: 'DLC', limite: jour(16), quantite: 24, a_verifier: [] },
    { produit: 'Purée de carottes', marque: 'Petits Potagers', fournisseur: 'Frais Services', lot: '', type_date: 'DLC', limite: jour(6), quantite: 8, a_verifier: ['lot'] },
    { produit: 'Compote pomme poire', marque: 'Verger doux', fournisseur: 'Frais Services', lot: 'C-2207', type_date: 'DDM', limite: '', quantite: 12, a_verifier: ['limite'] },
  ];
} };
const ROLES = ['lea', 'nora', 'edith', 'parent'], demande = new URLSearchParams(location.search).get('espace');
const jetons = { ...reprise?.jetons }; let role = 'lea', durable = true;
try { role = ROLES.find((r) => r === demande) ?? ROLES.find((r) => r === localStorage.getItem('demo-role')) ?? 'lea'; } catch { /* cadre sans stockage */ }
const appel = async (jeton, methode, chemin, corps) => { const r = await traiter({ methode, chemin: '/api/' + chemin, corps: corps && JSON.parse(JSON.stringify(corps)), jeton, ip: 'demo' }, env); if (r.statut !== 200) throw new Error(chemin + ' : ' + r.corps.erreur); return r; };

async function remplir() {
  const compte = { email: 'edith@exemple.fr', motdepasse: 'mot de passe demo' }, { cle } = (await appel('', 'POST', 'initialiser', { cle: 'demo', prenom: 'Edith', ...compte })).corps;
  const A = jetons.edith = (await appel('', 'POST', 'connexion', { ...compte, code: await codeTemporaire(cle) })).jeton;
  const adm = (m, c, x) => appel(A, m, 'admin/' + c, x).then((r) => r.corps);
  for (const c of contenus) await adm('POST', 'contenus', c);
  const parcours = contenus[0].parcours;
  const creche = async (nom, ville, mascotte, noms, debut, objectifs) => {
    const { id } = await adm('POST', 'creches', { nom, ville, mascotte }), acces = {};
    for (const [prenom, r] of noms) acces[prenom] = (await appel('', 'POST', 'entrer', { nouveau: r === 'direction' ? '258013' : '2580', code: (await adm('POST', `creches/${id}/membres`, { prenom, role: r })).code })).jeton;
    await adm('PUT', `creches/${id}/programme`, { parcours: parcours.id, debut, objectifs }); return { id, acces };
  };
  const k = await creche('Les Ptits castors', 'Ville exemple', { espece: 'castor', nom: 'Gaston', couleur: '#9a5b34', accessoire: 'foulard', teinte: '#ec7f37' },
    [['Léa', 'equipe'], ['Inès', 'equipe'], ['Sofia', 'equipe'], ['Camille', 'equipe'], ['Nora', 'direction']], jour(-16), parcours.id === 'repas' ? ['Un adulte assis à chaque table', 'Aucun enfant forcé à goûter'] : ['Une personne accueille, sans ranger', 'Chaque au revoir est dit']);
  jetons.lea = k.acces['Léa']; jetons.nora = k.acces.Nora;
  const reps = { 'Léa': [2, 3, 3, 2, 2, 2], 'Inès': [2, 2, 3, 3, 2, 1], Sofia: [3, 3, 2, 2, 3, 2], Camille: [2, 4, 3, 2, 2, 3] };
  for (const [p, r] of Object.entries(reps)) await appel(k.acces[p], 'POST', 'equipe/autoeval', { moment: 'debut', reponses: Object.fromEntries(parcours.criteres.map((c, i) => [c.id, r[i]])) });
  for (const [i, n] of [1, 2, 3, 2, 1, 2].slice(0, parcours.criteres.length).entries()) await adm('PUT', `creches/${k.id}/observations`, { moment: 'debut', critere: parcours.criteres[i].id, niveau: n });
  for (const [p, s, geste] of [['Léa', 2, 'oui'], ['Inès', 2, 'oui'], ['Sofia', 2, 'partie'], ['Camille', 2, 'non'], ['Inès', 3, 'oui'], ['Sofia', 3]]) await appel(k.acces[p], 'PUT', 'equipe/avancement', { cle: `seance:${parcours.id}:${s}`, etat: { geste } });
  const { groupes } = (await appel(jetons.lea, 'GET', 'equipe/protocoles')).corps, prot = groupes.flatMap((g) => g.protocoles);
  for (const [n, qui] of ['Inès', 'Sofia', 'Camille', 'Léa'].entries()) for (const [i, x] of prot.slice(0, qui === 'Léa' ? 4 : 26).entries()) await appel(k.acces[qui], 'PUT', 'equipe/protocoles', { protocole: x.id, statut: ['applique', 'connu', 'applique', 'non_connu', 'connu'][(i * 3 + n * (i % 4 + 1)) % 5] });
  const p = (produit, marque, lot, type_date, limite, quantite, emplacement) => ({ produit, marque, fournisseur: 'Frais Services', lot, type_date, limite, quantite, emplacement, temperature: emplacement === 'frigo' ? 3.2 : null });
  const s = [p('Crème fraîche', 'La Ferme du Pré', 'L6340', 'DLC', jour(5), 1, 'frigo'), p('Fromage blanc', 'La Ferme du Pré', 'L6351A', 'DLC', jour(1), 6, 'frigo'), p('Jambon blanc', 'Maison Lune', 'J118', 'DLC', jour(2), 3, 'frigo'), p('Yaourt nature', 'La Ferme du Pré', 'L6349C', 'DLC', jour(8), 18, 'frigo'), p('Haricots verts surgelés', 'Petits Potagers', 'HV-09', 'DDM', jour(210), 5, 'congelateur'), p('Pâtes coquillettes', 'Moulin clair', 'P2231', 'DDM', jour(320), 9, 'reserve'), p('Compote de pommes', 'Verger doux', 'C-2101', 'DDM', jour(95), 4, 'reserve')];
  await appel(k.acces['Inès'], 'POST', 'equipe/stock', { produits: s });
  brut.run("UPDATE stock SET limite = ? WHERE produit = 'Crème fraîche'", [jour(-1)]);
  await appel(jetons.nora, 'PUT', 'equipe/stock/seuil', { produit: 'Compote de pommes', minimum: 12 });
  const { MODELE } = await import('./js/hygiene.js'); await appel(jetons.nora, 'POST', 'equipe/hygiene/taches', { taches: MODELE });
  const t = (await appel(jetons.lea, 'GET', 'equipe/hygiene')).corps.taches, qui = ['Inès', 'Sofia', 'Camille'];
  for (let n = 1; n <= 12; n++) for (const [i, x] of t.filter((y) => y.frequence === 'jour').entries()) { const d = jour(-n); if ([0, 6].includes(new Date(d).getUTCDay())) continue; for (let f = 0; f < x.fois; f++) brut.run('INSERT INTO passages VALUES (?, ?, ?, ?, ?, ?, NULL, ?)', [crypto.randomUUID(), k.id, x.id, d, `${d}T${f ? 16 : 10}:${10 + i * 3}:00Z`, qui[(i + n) % 3], x.releve ? '3.4' : '']); }
  for (const i of [0, 1, 3]) await appel(k.acces['Inès'], 'POST', 'equipe/hygiene/passages', { tache: t[i].id });
  await appel(k.acces['Inès'], 'POST', 'equipe/questions', { texte: 'Un enfant refuse de s’asseoir à table depuis une semaine. On insiste ou on le laisse partir ?' });
  // Edith a transmis une partie de sa bibliothèque.
  await adm('PUT', `creches/${k.id}/fiches`, { ajouter: ['ex-fiche-1', 'ex-fiche-2', 'ex-fiche-5'] });
  await remplirStocks(k, jour);
  await remplirQualite({ k, adm, jour });
  await creche('Les Renardeaux', 'Autre ville', { espece: 'renard', nom: 'Rosalie', couleur: '#e0752d', accessoire: 'noeud', teinte: '#2f8f78' }, [['Maya', 'equipe'], ['Jo', 'direction']], jour(-2), ['Mieux se répartir les tâches du matin']);
}
// Pharmacie, couches et responsables. Les couches n'en ont pas encore : c'est à Nora de nommer quelqu'un pendant l'essai.
async function remplirStocks(k, jour) {
  const nora = (m, c, x) => appel(jetons.nora, m, 'equipe/stock/' + c, x).then((r) => r.corps), { personnes } = await nora('GET', 'responsables');
  for (const [rayon, qui] of [['repas', 'Inès'], ['pharmacie', 'Léa']]) await nora('PUT', 'responsables', { rayon, compte: personnes.find((p) => p.prenom === qui).id });
  const { referentiel } = await nora('GET', 'rayon/pharmacie'), { depart } = await nora('GET', 'rayon/couches');
  await nora('POST', 'rayon/pharmacie/articles', { articles: referentiel.articles }); await nora('POST', 'rayon/couches/articles', { articles: depart });
  const remplir = async (rayon, f) => { for (const [i, a] of (await nora('GET', `rayon/${rayon}`)).articles.entries()) for (const [quantite, limite] of f(a, i)) if (quantite) await appel(k.acces['Inès'], 'POST', `equipe/stock/rayon/${rayon}/articles/${a.id}/entree`, { quantite, limite }); };
  await remplir('pharmacie', (a) => (a.nom.startsWith('Sérum') ? [[8, jour(3)], [20, jour(400)]] : a.nom.startsWith('Compresses') ? [[25, jour(500)]] : a.nom.startsWith('Gel') ? [[2, jour(20)]] : a.nom.startsWith('Bande') ? [] : [[a.minimum]]));
  await remplir('couches', (a, i) => [[[6, 9, 20, 16, 3, 4, 3][i]]]);
  const { articles } = await nora('GET', 'rayon/couches');
  brut.run("UPDATE articles_mouvements SET le = ? WHERE article_id IN (SELECT id FROM articles WHERE rayon = 'couches')", [`${jour(-28)}T09:00:00.000Z`]);
  for (const [i, n] of [[1, 4], [2, 14], [3, 9], [4, 2]]) await appel(k.acces.Sofia, 'POST', `equipe/stock/rayon/couches/articles/${articles[i].id}/sortie`, { quantite: n });
  brut.run("UPDATE articles_lots SET limite = ? WHERE limite = ?", [jour(-2), jour(3)]);
  await appel(jetons.lea, 'POST', 'equipe/stock/rayon/pharmacie/controles', { regles: [0, 1, 2, 3, 4], note: '' });
  brut.run("UPDATE pharmacie_controles SET le = ?, constat = json_set(constat, '$.manques', json('[]'))", [jour(-38)]);
}
// Actions, avis des familles, dossier PMI et projet : tout passe par la vraie API, puis les dates sont reculées pour montrer une histoire.
async function remplirQualite({ k, adm, jour }) {
  const nora = (m, c, x) => appel(jetons.nora, m, 'equipe/' + c, x).then((r) => r.corps), date = (n) => jour(n).split('-').reverse().join('/');
  const axes = (v) => ['Accueil et bien-être de l’enfant', 'Environnement et aménagement des espaces', 'Partenariat avec les familles', 'Travail d’équipe et dynamique professionnelle', 'Projet éducatif et amélioration continue', 'Sécurité, santé et bientraitance'].map((titre, i) => ({ titre, moyenne: v[i] }));
  await adm('POST', `creches/${k.id}/evaluations`, { audit: 'ex-1', le: jour(-190), moyenne: 2.4, criteres: 44, axes: axes([2.6, 2.3, 2.2, 2.4, 2, 2.7]), forts: [], actions: [] });
  const a = (critere, note, constat, titre, responsable, n, ressource = '') => ({ critere, source: `Audit du ${date(-24)}, noté ${note} sur 4`, constat, titre, responsable, echeance: jour(n), ressource });
  await adm('POST', `creches/${k.id}/evaluations`, { audit: 'ex-2', le: jour(-24), moyenne: 2.9, criteres: 47, axes: axes([3.1, 2.8, 2.5, 2.9, 2.6, 3.2]), forts: ['Aucun écran ni téléphone n’est utilisé auprès des enfants', 'Le jeu libre occupe une vraie place dans la journée', 'Le sommeil de chaque enfant est respecté', 'Les enfants sortent tous les jours'], actions: [
    a('27', 2, 'Les mains sont lavées aux moments clés. Oubli après le mouchage, deux fois dans la matinée.', 'Poser un rappel près de chaque lavabo et relire ensemble les moments du lavage des mains', 'Léa', 5, 'quiz:ex-mains'),
    a('4', 2, 'Les transmissions racontent un moment vécu par l’enfant. Le soir, on entend surtout les repas et la sieste.', 'Noter chaque jour un moment vécu par enfant, à raconter au départ', '*', 12, 'fiche:ex-fiche-2'),
    a('2', 2, 'La séparation est accompagnée. Un parent est reparti sans que son enfant l’ait vu.', 'Dire chaque au revoir avec l’enfant, même quand le parent est pressé', 'Inès', -3, 'fiche:ex-fiche-2'),
    a('29', 1, 'Le repas se déroule au rythme de chaque enfant. Les adultes se lèvent sans cesse.', 'Préparer une desserte complète avant le repas pour rester assis avec les enfants', 'Sofia', -5, 'fiche:ex-fiche-1'),
    a('60', 2, 'L’équipe se réunit régulièrement hors présence des enfants. Pas de compte rendu.', 'Écrire un compte rendu court après chaque réunion et le faire lire aux absentes', 'Nora', -8),
    a('70', 2, 'Chaque enfant a un projet d’accueil personnalisé à jour. Trois projets sans date de révision.', 'Relire les projets d’accueil avec les parents et noter la date de révision', '', 25)] });
  const plan = async () => (await nora('GET', 'actions')).actions, par = async (t) => (await plan()).find((x) => x.titre.startsWith(t)).id;
  await appel(k.acces.Sofia, 'POST', `equipe/actions/${await par('Préparer')}/faite`, { note: 'La desserte est prête chaque midi, on ne se lève presque plus.' });
  const cr = await par('Écrire'); await nora('POST', `actions/${cr}/faite`, { note: 'Deux réunions, deux comptes rendus, lus par toutes.' }); await adm('POST', `creches/${k.id}/actions/${cr}/point`, { constat: 'acquis', note: 'Les absentes se sentent mieux informées, on garde ce rythme.' });
  brut.run("UPDATE actions_journal SET le = ? WHERE quoi = 'creee'", [`${jour(-23)}T09:00:00.000Z`]); brut.run("UPDATE actions_journal SET le = ? WHERE quoi = 'faite'", [`${jour(-4)}T12:30:00.000Z`]); brut.run("UPDATE actions_journal SET le = ? WHERE quoi = 'verifiee'", [`${jour(-1)}T10:00:00.000Z`]);

  // Une consultation close il y a six mois, une autre en cours.
  const repondre = async (profils, mots) => { const { jeton } = await nora('GET', 'consultations'), ids = ['accueil', 'separation', 'recit', 'habitudes', 'reperes', 'parler', 'information', 'place']; for (const [i, p] of profils.entries()) await appel('', 'POST', `avis/${jeton}`, { reponses: Object.fromEntries(ids.map((x, n) => [x, Number(p[n])])), aime: mots[i]?.[0] ?? '', change: mots[i]?.[1] ?? '' }); };
  await nora('POST', 'consultations', { familles: 24, fin: jour(10) });
  await repondre(['33233222', '43233321', '32224212', '33133322', '44243332', '32222221', '33233312'], []);
  await nora('POST', `consultations/${(await nora('GET', 'consultations')).consultations[0].id}/fermer`);
  brut.run('UPDATE consultations SET debut = ?, fin = ?, cree = ?', [jour(-200), jour(-180), `${jour(-200)}T08:00:00.000Z`]);
  await nora('POST', 'consultations', { familles: 26, fin: jour(12) }); brut.run('UPDATE consultations SET debut = ? WHERE fermee = 0', [jour(-9)]);
  await repondre(['44344332', '43243432', '34234322', '44343421', '33132322', '44444443', '43233322', '34243432', '44340432', '33233321', '44344432'], [['On sent que notre fille est attendue le matin.', 'Avoir plus de nouvelles de ses jeux, pas seulement de sa sieste.'], ['L’équipe prend le temps.', ''], ['', 'Un café des parents, le samedi ou en fin de journée.'], ['Les sorties tous les jours !', 'Savoir à l’avance les dates de fermeture.'], ['', 'Le soir c’est rapide, on n’ose pas poser de questions.']]);

  // Dossier pour la PMI.
  const V = 'attestations', lieu = 'Classeur vert, bureau de direction', texte = 'Texte d’exemple, à remplacer par le protocole de la crèche.\n\n# Quand\n\n- En arrivant et avant de partir\n- Avant le repas et la préparation des biberons\n- Après un change, un mouchage, un passage aux toilettes ou au jardin\n\n# Comment\n\nEau et savon, sans oublier les pouces et entre les doigts. Séchage avec un essuie-mains à usage unique.';
  await nora('PUT', V, { protocoles: ['R01', 'R02', 'R03', 'R04', 'R05'], version: jour(-120), revoir: jour(245), lieu }); await nora('PUT', V, { protocoles: ['P02', 'P04', 'P11', 'P12', 'P14'], version: jour(-400), revoir: jour(-35), lieu: 'Classeur bleu, cuisine' }); await nora('PUT', V, { protocoles: ['P01'], version: jour(-20), revoir: jour(345), lieu, texte });
  const { versions } = await nora('GET', V); for (const [n, qui] of ['Nora', 'Inès', 'Sofia', 'Camille', 'Léa'].entries()) for (const [i, v] of versions.entries()) if (v.protocole !== 'P01' ? (i + n) % 5 < (n < 2 ? 5 : 3) || (qui === 'Léa' && v.protocole[0] === 'P') : n < 2) await appel(k.acces[qui], 'POST', `equipe/${V}`, { protocole: v.protocole, version: v.version });
  brut.run('UPDATE attestations SET le = ? WHERE protocole <> ?', [`${jour(-60)}T13:00:00.000Z`, 'P01']); brut.run('UPDATE attestations SET le = ? WHERE protocole = ?', [`${jour(-12)}T13:00:00.000Z`, 'P01']);
  const e = (nom, mois, n) => ({ nom, mois, prochaine: jour(n) }); await nora('POST', 'echeances', { echeances: [e('Vérification des extincteurs', 12, 200), e('Exercice d’évacuation', 6, 18), e('Contrôle de l’eau chaude (légionelles)', 12, -6), e('Document unique des risques professionnels', 12, 130)] });
  brut.run("INSERT INTO echeances_faites SELECT 'ex-' || id, id, creche_id, ?, 'Nora', 'Rapport n° 2214, société d’exemple' FROM echeances WHERE nom LIKE 'Vérif%'", [jour(-165)]);
  await nora('PUT', 'projet', { gestionnaire: 'Association d’exemple', adresse: '1 rue de l’Exemple, Ville exemple', places: '30', salaries: '11', direction: 'Nora', rythme: 'trimestre', prochaine: jour(340), ...(({ objectifs, participants }) => ({ objectifs, participants }))((await nora('GET', 'projet')).saisi) });
  // Un audit tout juste terminé, en attente chez Edith : à transformer en actions pendant l'essai.
  try { localStorage.setItem('audits-a-suivre', JSON.stringify([...JSON.parse(localStorage.getItem('audits-a-suivre') ?? '[]').filter((x) => x.audit !== 'ex-3'), { audit: 'ex-3', crecheId: k.id, creche: 'Les Ptits castors', date: jour(-1), moyenne: 3, criteres: 47, axes: axes([3.2, 2.9, 2.6, 3, 2.8, 3.3]), forts: ['Une réponse est apportée à chaque pleur', 'Le jeu libre occupe une vraie place dans la journée', 'Les enfants sortent tous les jours', 'Aucun enfant n’est forcé à goûter ou à finir'], points: [
    { critere: '67', libelle: 'Les protocoles obligatoires sont écrits, à jour et accessibles', moment: 'Documents', niveau: 1, commentaire: 'Le protocole de préparation des biberons n’a pas été relu depuis plus d’un an.' },
    { critere: '5', libelle: 'Les échanges s’adressent autant au père qu’à la mère', moment: 'Arrivée et départ', niveau: 2, commentaire: 'Deux fois « vous direz à la maman ».' },
    { critere: '4', libelle: 'Les transmissions racontent un moment vécu par l’enfant', moment: 'Arrivée et départ', niveau: 2, commentaire: '' }] }])); } catch { /* cadre sans stockage */ }
}
async function garder() {
  const base = brut.export(); brut.run('PRAGMA foreign_keys = ON'); // l'export rouvre la base avec ses réglages d'origine
  try { await memoire('readwrite', (m) => m.put({ version, base, jetons }, 'etat')); } catch { durable = false; }
}
if (!reprise) await remplir();
brut.run('UPDATE sessions SET expire = ?', [Date.now() + 3650 * 864e5]); // pas de comptes dans la démo : rien n'expire
await garder();
document.getElementById('note-demo').textContent = durable ? 'Démo : données inventées, gardées sur cet appareil seulement.' : 'Démo : données inventées, tout s’efface en rechargeant.';
const remise = document.getElementById('remise'); remise.hidden = !durable;

window.demoApi = async (methode, chemin, corps) => {
  const r = await traiter({ methode, chemin: '/api/' + chemin, corps: corps && JSON.parse(JSON.stringify(corps)), jeton: jetons[role], ip: 'demo' }, env);
  if (methode !== 'GET' && r.statut === 200 && durable) await garder(); // gardé avant de répondre : fermer la page aussitôt ne perd rien
  return { statut: r.statut, corps: r.corps };
};
const montrerRole = () => { document.querySelectorAll('#roles [data-r]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.r === role)); try { localStorage.setItem('demo-role', role); } catch { /* idem */ } };
montrerRole();
if (demande) history.replaceState(null, '', location.pathname + (role === 'parent' ? '' : location.hash)); // le # vient de l'outil d'audit
// Le parent n'a pas de compte : il ouvre le lien de la consultation en cours.
const lienParent = () => `avis.${brut.exec("SELECT c.jeton FROM consultations c JOIN comptes n ON n.creche_id = c.creche_id WHERE n.prenom = 'Nora' ORDER BY c.cree DESC LIMIT 1")[0]?.values[0][0] ?? 'aucun'}`;
if (role === 'parent') { if (window.demoSite) history.replaceState(null, '', '#' + lienParent()); } else if (location.hash.startsWith('#avis')) history.replaceState(null, '', location.pathname);
const { aller, confirmer, etat } = await import('./js/outils.js'); await import('./js/app.js');
document.getElementById('roles').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-r]'); if (!b) return;
  role = b.dataset.r; montrerRole(); document.getElementById('message')?.classList.remove('vu');
  etat.moi = (await window.demoApi('GET', 'moi')).corps; aller(role === 'edith' ? 'creches' : role === 'parent' ? lienParent() : 'accueil');
});
window.demoParent = () => document.querySelector('#roles [data-r=parent]').click();
remise.addEventListener('click', async () => {
  if (!await confirmer('Remettre la démo à zéro ?', 'Vos essais sur cet appareil sont effacés et les exemples reviennent. L’outil d’audit n’est pas touché.', 'Tout remettre à zéro')) return;
  await memoire('readwrite', (m) => m.delete('etat')); location.reload();
});
