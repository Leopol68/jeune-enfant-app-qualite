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
const ROLES = ['lea', 'nora', 'edith'], demande = new URLSearchParams(location.search).get('espace');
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
  await creche('Les Renardeaux', 'Autre ville', { espece: 'renard', nom: 'Rosalie', couleur: '#e0752d', accessoire: 'noeud', teinte: '#2f8f78' }, [['Maya', 'equipe'], ['Jo', 'direction']], jour(-2), ['Mieux se répartir les tâches du matin']);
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

let attente;
window.demoApi = async (methode, chemin, corps) => {
  const r = await traiter({ methode, chemin: '/api/' + chemin, corps: corps && JSON.parse(JSON.stringify(corps)), jeton: jetons[role], ip: 'demo' }, env);
  if (methode !== 'GET' && r.statut === 200 && durable) { clearTimeout(attente); attente = setTimeout(garder, 100); }
  return { statut: r.statut, corps: r.corps };
};
const montrerRole = () => { document.querySelectorAll('#roles [data-r]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.r === role)); try { localStorage.setItem('demo-role', role); } catch { /* idem */ } };
montrerRole();
if (demande) history.replaceState(null, '', location.pathname);
const { aller, confirmer, etat } = await import('./js/outils.js'); await import('./js/app.js');
document.getElementById('roles').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-r]'); if (!b) return;
  role = b.dataset.r; montrerRole();
  etat.moi = (await window.demoApi('GET', 'moi')).corps; aller(role === 'edith' ? 'creches' : 'accueil');
});
remise.addEventListener('click', async () => {
  if (!await confirmer('Remettre la démo à zéro ?', 'Vos essais sur cet appareil sont effacés et les exemples reviennent. L’outil d’audit n’est pas touché.', 'Tout remettre à zéro')) return;
  clearTimeout(attente); await memoire('readwrite', (m) => m.delete('etat')); location.reload();
});
