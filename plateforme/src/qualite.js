// Démarche qualité d'une crèche : plan d'actions, avis des familles, dossier pour la PMI, projet d'évaluation.
// « creche » est toujours fourni par l'appelant, après contrôle. role : 'equipe', 'direction' ou 'admin'.
import { aleatoire, empreinte } from './securite.js';
import { aujourdhui, date, introuvable, lire, maintenant, parmi, refuser, texte, uid } from './outils.js';
import { resume } from './fournitures.js';
import { GROUPES } from './protocoles.js';

const JOUR = 86_400_000;
export const SEUIL_FAMILLES = 5; // en dessous, une famille pourrait se reconnaître
const ACTIONS_MAX = 300, AVIS_MAX = 500;
const PROTOCOLES = GROUPES.flatMap((g) => g.protocoles);
const TOUS = '*'; // responsable : toute l'équipe
const facultatif = (v, max) => String(v ?? '').trim().slice(0, max);
const plusJours = (j, n) => new Date(Date.parse(j) + n * JOUR).toISOString().slice(0, 10);
/** Même jour, n mois plus tard. Le 31 devient le dernier jour du mois s'il n'existe pas. */
export const plusMois = (j, n) => {
  const [a, m, d] = j.split('-').map(Number), dernier = new Date(Date.UTC(a, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 + n, Math.min(d, dernier))).toISOString().slice(0, 10);
};
const passe = (v, nom) => (date(v, nom) > aujourdhui() ? refuser(400, `${nom} : choisissez aujourd’hui ou un jour passé`) : v);
const entier = (v, min, max, nom) => (Number.isInteger(v) && v >= min && v <= max ? v : refuser(400, `${nom} invalide`));
const prenoms = async (db, creche) => (await db.prepare('SELECT prenom FROM comptes WHERE creche_id = ? AND actif = 1 ORDER BY prenom').bind(creche).all()).results.map((x) => x.prenom);

export const RUBRIQUES = ['actions', 'evaluations', 'consultations', 'attestations', 'echeances', 'controle', 'projet'];
export async function qualite(rubrique, methode, p, corps, db, creche, moi, role, vues) {
  const ouvert = rubrique === 'attestations' || (rubrique === 'actions' && (methode === 'GET' || (methode === 'POST' && p[1])));
  if (role === 'equipe' && !ouvert) refuser(403, 'Réservé à la direction.');
  return { actions, evaluations, consultations, attestations, echeances, controle, projet }[rubrique](methode, p, corps, db, creche, moi, role, vues);
}

// ---------- Plan d'actions ----------
async function lireActions(db, creche) {
  const [a, j, c, gens] = await Promise.all([
    db.prepare('SELECT * FROM actions WHERE creche_id = ? ORDER BY echeance, cree').bind(creche).all(),
    db.prepare('SELECT j.action_id, j.le, j.par, j.quoi, j.note FROM actions_journal j JOIN actions a ON a.id = j.action_id WHERE a.creche_id = ? ORDER BY j.le, j.rowid').bind(creche).all(),
    db.prepare("SELECT type, id, titre FROM contenus WHERE type = 'quiz' OR (type = 'fiche' AND id IN (SELECT fiche_id FROM fiches_creches WHERE creche_id = ?))").bind(creche).all(),
    prenoms(db, creche),
  ]);
  const titres = Object.fromEntries([...c.results.map((x) => [`${x.type}:${x.id}`, x.titre]), ...PROTOCOLES.map((x) => [`protocole:${x.id}`, x.titre])]), jour = aujourdhui();
  return a.results.map(({ creche_id, ...x }) => ({
    ...x, jours: Math.round((Date.parse(x.echeance) - Date.parse(jour)) / JOUR), retard: x.statut === 'a_faire' && x.echeance < jour,
    parti: Boolean(x.responsable) && x.responsable !== TOUS && !gens.includes(x.responsable),
    ressource: titres[x.ressource] ? { cle: x.ressource, titre: titres[x.ressource] } : null, // une fiche supprimée ou reprise ne laisse pas de lien mort
    journal: j.results.filter((y) => y.action_id === x.id).map(({ action_id, ...y }) => y),
  }));
}
export async function compterActions(db, creche) {
  const r = await db.prepare("SELECT COUNT(*) AS total, COALESCE(SUM(statut = 'faite'), 0) AS a_verifier, COALESCE(SUM(statut = 'a_faire' AND echeance < ?), 0) AS retard FROM actions WHERE creche_id = ?").bind(aujourdhui(), creche).first();
  return r;
}
async function verifierRessource(db, cle, creche, role) {
  if (!cle) return '';
  const [type, id] = String(cle).split(':');
  const bon = type === 'protocole' ? PROTOCOLES.some((x) => x.id === id) : ['quiz', 'fiche'].includes(type) && await db.prepare('SELECT 1 FROM contenus WHERE type = ? AND id = ?').bind(type, id ?? '').first();
  // Edith peut relier n'importe quelle fiche : elle est alors transmise à la crèche. La direction choisit parmi celles qu'elle a reçues.
  if (bon && type === 'fiche') {
    if (role === 'admin') await db.prepare('INSERT INTO fiches_creches VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(creche, id, aujourdhui()).run();
    else if (!await db.prepare('SELECT 1 FROM fiches_creches WHERE creche_id = ? AND fiche_id = ?').bind(creche, id).first()) refuser(400, 'Edith n’a pas transmis cette fiche à votre crèche.');
  }
  return bon ? `${type}:${id}` : refuser(400, 'Cette formation n’existe plus. Choisissez-en une autre.');
}
const verifierResponsable = (v, gens, actuel) => { const r = facultatif(v, 40); return !r || r === TOUS || r === actuel || gens.includes(r) ? r : refuser(400, `${r} n’est pas dans l’équipe.`); };
const noter = (db, id, moi, quoi, note = '') => db.prepare('INSERT INTO actions_journal VALUES (?, ?, ?, ?, ?, ?)').bind(uid(), id, maintenant(), moi.prenom, quoi, note);

async function preparerActions(db, creche, moi, liste, origineImposee) {
  if (!Array.isArray(liste) || !liste.length || liste.length > 60) refuser(400, 'Aucune action à enregistrer');
  const [gens, { n }] = await Promise.all([prenoms(db, creche), db.prepare('SELECT COUNT(*) AS n FROM actions WHERE creche_id = ?').bind(creche).first()]);
  if (n + liste.length > ACTIONS_MAX) refuser(409, 'Le plan est plein. Supprimez d’abord les actions devenues inutiles.');
  const requetes = [];
  for (const x of liste) {
    const id = uid();
    requetes.push(db.prepare('INSERT INTO actions (id, creche_id, ref, origine, source, constat, titre, responsable, echeance, ressource, cree) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, creche, facultatif(x.ref, 120) || null, origineImposee ?? parmi(x.origine, ['familles', 'edith', 'direction'], 'Origine'), facultatif(x.source, 160), facultatif(x.constat, 1000),
        texte(x.titre, 300, 'Action'), verifierResponsable(x.responsable, gens), date(x.echeance, 'Date'), await verifierRessource(db, x.ressource, creche, moi.role), maintenant()), noter(db, id, moi, 'creee'));
  }
  return requetes;
}
const dejaLa = async (db, creche, refs) => {
  const { results } = await db.prepare('SELECT ref FROM actions WHERE creche_id = ? AND ref IS NOT NULL').bind(creche).all(), connus = new Set(results.map((x) => x.ref));
  return refs.filter((r) => r && connus.has(r));
};

async function actions(methode, p, corps, db, creche, moi, role) {
  const gere = role !== 'equipe';
  if (methode === 'GET' && !p[0]) {
    const [liste, gens] = await Promise.all([lireActions(db, creche), prenoms(db, creche)]);
    const c = gere ? (await db.prepare("SELECT c.type, c.id, c.titre, c.json, c.type = 'quiz' OR t.fiche_id IS NOT NULL AS transmise FROM contenus c LEFT JOIN fiches_creches t ON t.fiche_id = c.id AND c.type = 'fiche' AND t.creche_id = ? WHERE c.type IN ('quiz', 'fiche') ORDER BY c.type, c.titre").bind(creche).all()).results.filter((x) => x.transmise || role === 'admin') : [];
    return { jour: aujourdhui(), role, moi: moi.prenom, actions: liste, personnes: gere ? gens : [],
      formations: gere ? [...c.map((x) => ({ cle: `${x.type}:${x.id}`, type: x.type, titre: x.titre, theme: lire(x.json, {}).theme ?? '', transmise: Boolean(x.transmise) })), ...PROTOCOLES.map((x) => ({ cle: `protocole:${x.id}`, type: 'protocole', titre: x.titre, theme: '' }))] : [] };
  }
  if (methode === 'POST' && !p[0]) {
    // La direction ajoute ses propres actions ; elle ne peut pas les signer du nom d'Edith.
    const x = { ...corps, origine: corps.origine === 'familles' ? 'familles' : role === 'admin' ? 'edith' : 'direction' };
    if ((await dejaLa(db, creche, [facultatif(x.ref, 120)])).length) refuser(409, 'Cette action est déjà dans le plan.');
    await db.batch(await preparerActions(db, creche, moi, [x])); return { ok: true };
  }
  const a = p[0] && await db.prepare('SELECT * FROM actions WHERE id = ? AND creche_id = ?').bind(p[0], creche).first();
  if (!a) introuvable();
  const mien = role === 'admin' || a.origine !== 'audit' && a.origine !== 'edith'; // la direction ne réécrit pas ce qu'Edith a constaté
  if (methode === 'PATCH') {
    if (a.statut === 'verifiee') refuser(409, 'Cette action est en place. Elle ne change plus.');
    const titre = mien && 'titre' in corps ? texte(corps.titre, 300, 'Action') : a.titre;
    const responsable = 'responsable' in corps ? verifierResponsable(corps.responsable, await prenoms(db, creche), a.responsable) : a.responsable;
    const echeance = 'echeance' in corps ? date(corps.echeance, 'Date') : a.echeance;
    const ressource = 'ressource' in corps && corps.ressource !== a.ressource ? await verifierRessource(db, corps.ressource, creche, role) : a.ressource;
    const fr = (j) => j.split('-').reverse().join('/'), notes = [];
    if (titre !== a.titre) notes.push('texte modifié');
    if (responsable !== a.responsable) notes.push(responsable ? `confiée à ${responsable === TOUS ? 'toute l’équipe' : responsable}` : 'responsable retiré');
    if (echeance !== a.echeance) notes.push(`date passée du ${fr(a.echeance)} au ${fr(echeance)}`);
    if (ressource !== a.ressource) notes.push('formation modifiée');
    if (notes.length) await db.batch([db.prepare('UPDATE actions SET titre = ?, responsable = ?, echeance = ?, ressource = ? WHERE id = ?').bind(titre, responsable, echeance, ressource, a.id), noter(db, a.id, moi, 'changee', notes.join(', '))]);
    return { ok: true };
  }
  if (methode === 'DELETE') {
    if (!gere || !mien || (role !== 'admin' && a.statut === 'verifiee')) refuser(403, 'Cette action vient de la visite d’Edith. Parlez-en avec elle pour la retirer.');
    await db.prepare('DELETE FROM actions WHERE id = ?').bind(a.id).run(); return { ok: true };
  }
  if (methode === 'POST') {
    const changer = async (avant, apres, quoi, note) => {
      const r = await db.prepare('UPDATE actions SET statut = ? WHERE id = ? AND statut = ?').bind(apres, a.id, avant).run();
      if (!r.meta.changes) refuser(409, 'Cette action vient de changer. Rechargez la page.');
      await noter(db, a.id, moi, quoi, note).run(); return { ok: true };
    };
    const note = facultatif(corps.note, 500);
    if (['faite', 'rouvrir'].includes(p[1])) {
      if (!gere && a.responsable !== TOUS && a.responsable !== moi.prenom) refuser(403, 'Cette action est confiée à quelqu’un d’autre.');
      return p[1] === 'faite' ? changer('a_faire', 'faite', 'faite', note) : changer('faite', 'a_faire', 'rouverte', note);
    }
    if (p[1] === 'point') {
      if (!gere) refuser(403, 'Le point se fait ensemble, avec votre direction ou Edith.'); // Edith accompagne : la direction peut conclure sans l'attendre
      if (parmi(corps.constat, ['acquis', 'a_reprendre'], 'Constat') === 'acquis') return changer('faite', 'verifiee', 'verifiee', note);
      const echeance = date(corps.echeance, 'Nouvelle date');
      await changer('faite', 'a_faire', 'a_reprendre', note);
      await db.prepare('UPDATE actions SET echeance = ? WHERE id = ?').bind(echeance, a.id).run(); return { ok: true };
    }
  }
  introuvable();
}

// ---------- Audit reçu de l'outil d'audit : son résumé et ses points faibles ----------
async function evaluations(methode, p, corps, db, creche, moi, role) {
  if (methode === 'GET') return { evaluations: (await db.prepare('SELECT audit_id, le, resume FROM evaluations WHERE creche_id = ? ORDER BY le DESC LIMIT 20').bind(creche).all()).results.map((x) => ({ ...x, resume: lire(x.resume, {}) })) };
  if (methode !== 'POST') introuvable();
  if (role !== 'admin') refuser(403, 'Seule Edith peut transmettre un audit.');
  const audit = texte(corps.audit, 60, 'Audit'), le = date(corps.le, 'Date de l’audit'), note = (n) => (n == null ? null : typeof n === 'number' && n >= 1 && n <= 4 ? Math.round(n * 100) / 100 : refuser(400, 'Note invalide'));
  const resume = { moyenne: note(corps.moyenne), criteres: entier(corps.criteres, 0, 2000, 'Nombre de critères'),
    axes: (Array.isArray(corps.axes) ? corps.axes : []).slice(0, 12).map((x) => ({ titre: texte(x?.titre, 120, 'Axe'), moyenne: note(x.moyenne) })),
    forts: (Array.isArray(corps.forts) ? corps.forts : []).slice(0, 30).map((x) => texte(x, 300, 'Point fort')) };
  const liste = Array.isArray(corps.actions) ? corps.actions : [];
  for (const x of liste) texte(x?.critere, 20, 'Critère');
  const refs = liste.map((x) => `audit:${audit}:${x.critere}`), deja = await dejaLa(db, creche, refs);
  const neuves = liste.map((x, i) => ({ ...x, ref: refs[i] })).filter((x) => !deja.includes(x.ref));
  if (new Set(refs).size !== refs.length) refuser(400, 'Le même critère apparaît deux fois.');
  await db.batch([db.prepare('INSERT INTO evaluations VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(creche_id, audit_id) DO UPDATE SET le = ?4, resume = ?5').bind(uid(), creche, audit, le, JSON.stringify(resume)),
    ...(neuves.length ? await preparerActions(db, creche, moi, neuves, 'audit') : [])]);
  return { ajoutees: neuves.length };
}

// ---------- Avis des familles ----------
export const QUESTIONS = [
  { id: 'accueil', texte: 'Le matin, une personne disponible accueille mon enfant.', court: 'Accueil du matin' },
  { id: 'separation', texte: 'Je peux entrer et prendre le temps de dire au revoir.', court: 'Temps pour dire au revoir' },
  { id: 'recit', texte: 'Le soir, on me raconte un moment vécu par mon enfant, pas seulement ses repas et sa sieste.', court: 'Récit de la journée' },
  { id: 'habitudes', texte: 'L’équipe tient compte de nos habitudes et de nos demandes.', court: 'Habitudes de la famille' },
  { id: 'reperes', texte: 'Je sais qui s’occupe de mon enfant et à qui m’adresser.', court: 'Personnes repères' },
  { id: 'parler', texte: 'Je me sens à l’aise pour poser une question ou dire un désaccord.', court: 'Liberté de parler' },
  { id: 'information', texte: 'Je sais ce qui se vit à la crèche : projet, repas, sorties.', court: 'Information' },
  { id: 'place', texte: 'Les parents ont leur place dans la vie de la crèche.', court: 'Place des parents' },
];
const enCours = (k) => !k.fermee && k.fin >= aujourdhui();
async function resultats(db, k) {
  const { results } = await db.prepare('SELECT reponses, aime, change FROM avis WHERE consultation_id = ? ORDER BY id').bind(k.id).all(), nombre = results.length;
  const base = { id: k.id, debut: k.debut, fin: k.fin, familles: k.familles, ouverte: enCours(k), nombre, seuil: SEUIL_FAMILLES };
  if (nombre < SEUIL_FAMILLES) return { ...base, questions: null, aime: [], change: [] };
  const rep = results.map((x) => lire(x.reponses, {}));
  return { ...base, questions: QUESTIONS.map((q) => {
    const v = rep.map((r) => r[q.id]).filter((n) => n >= 1);
    return { id: q.id, texte: q.texte, court: q.court, nombre: v.length, moyenne: v.length ? v.reduce((t, n) => t + n, 0) / v.length : null, parts: [1, 2, 3, 4].map((n) => v.filter((x) => x === n).length) };
  }), aime: results.map((x) => x.aime).filter(Boolean), change: results.map((x) => x.change).filter(Boolean) };
}
async function consultations(methode, p, corps, db, creche) {
  if (methode === 'GET') {
    const { results } = await db.prepare('SELECT * FROM consultations WHERE creche_id = ? ORDER BY cree DESC LIMIT 10').bind(creche).all();
    const actuelle = results.find(enCours);
    return { consultations: await Promise.all(results.map((k) => resultats(db, k))), jeton: actuelle?.jeton ?? null };
  }
  if (methode === 'POST' && !p[0]) {
    if (await db.prepare('SELECT 1 FROM consultations WHERE creche_id = ? AND fermee = 0 AND fin >= ?').bind(creche, aujourdhui()).first()) refuser(409, 'Une consultation est déjà ouverte.');
    const fin = date(corps.fin, 'Dernier jour'), jour = aujourdhui();
    if (fin < jour || fin > plusJours(jour, 120)) refuser(400, 'Choisissez un dernier jour dans les quatre prochains mois.');
    await db.prepare('INSERT INTO consultations (id, creche_id, jeton, familles, debut, fin, cree) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(uid(), creche, aleatoire(12), corps.familles == null ? null : entier(corps.familles, 1, 500, 'Nombre de familles'), jour, fin, maintenant()).run();
    return { ok: true };
  }
  if (methode === 'POST' && p[1] === 'fermer') {
    const r = await db.prepare('UPDATE consultations SET fermee = 1, fin = ?1 WHERE id = ?2 AND creche_id = ?3 AND fermee = 0 AND fin >= ?1').bind(aujourdhui(), p[0], creche).run();
    return r.meta.changes ? { ok: true } : introuvable();
  }
  introuvable();
}
/** Page publique ouverte par le lien affiché dans la crèche. Aucune session. */
export async function avisPublic(methode, jeton, corps, db, ip) {
  const k = await db.prepare(`SELECT c.id, c.fin, c.fermee, k.nom, k.mascotte, k.actif, k.fin AS location FROM consultations c JOIN creches k ON k.id = c.creche_id WHERE c.jeton = ?`).bind(String(jeton ?? '')).first() ?? introuvable();
  const ouverte = enCours(k) && Boolean(k.actif) && !(k.location && k.location < aujourdhui());
  if (methode === 'GET') return { creche: k.nom, mascotte: lire(k.mascotte), ouverte, fin: k.fin, questions: ouverte ? QUESTIONS.map(({ id, texte: t }) => ({ id, texte: t })) : [] };
  if (methode !== 'POST') introuvable();
  if (!ouverte) refuser(409, 'Cette consultation est terminée. Merci de votre intérêt.');
  // Toutes les familles peuvent répondre depuis la tablette ou le wifi de la crèche : la limite vise les envois automatiques. L'adresse n'est jamais liée à une réponse.
  const cle = 'avis:' + await empreinte(ip + jeton), t = Date.now();
  await db.prepare('INSERT INTO essais VALUES (?1, 1, ?2) ON CONFLICT(cle) DO UPDATE SET nombre = CASE WHEN jusqua < ?3 THEN 1 ELSE nombre + 1 END, jusqua = CASE WHEN jusqua < ?3 THEN ?2 ELSE jusqua END').bind(cle, t + 3_600_000, t).run();
  if ((await db.prepare('SELECT nombre FROM essais WHERE cle = ?').bind(cle).first()).nombre > 40) refuser(429, 'Trop de réponses d’un coup. Réessayez dans une heure.');
  if ((await db.prepare('SELECT COUNT(*) AS n FROM avis WHERE consultation_id = ?').bind(k.id).first()).n >= AVIS_MAX) refuser(409, 'Cette consultation a reçu trop de réponses.');
  const reponses = Object.fromEntries(QUESTIONS.map((q) => { const v = corps.reponses?.[q.id]; return [q.id, v === 0 || (Number.isInteger(v) && v >= 1 && v <= 4) ? v : refuser(400, 'Il manque une réponse.')]; }));
  await db.prepare('INSERT INTO avis VALUES (?, ?, ?, ?, ?)').bind(uid(), k.id, JSON.stringify(reponses), facultatif(corps.aime, 600), facultatif(corps.change, 600)).run();
  return { ok: true };
}

// ---------- Protocoles en vigueur, lus et attestés ----------
async function lireVersions(db, creche) {
  const [v, a, m] = await Promise.all([
    db.prepare('SELECT protocole, version, lieu, texte, revoir FROM protocoles_versions WHERE creche_id = ?').bind(creche).all(),
    db.prepare('SELECT protocole, version, compte_id, prenom, le FROM attestations WHERE creche_id = ? ORDER BY le').bind(creche).all(),
    db.prepare('SELECT id, prenom FROM comptes WHERE creche_id = ? AND actif = 1 ORDER BY prenom').bind(creche).all(),
  ]);
  return { membres: m.results, versions: v.results, attestations: a.results };
}
async function attestations(methode, p, corps, db, creche, moi, role) {
  const jour = aujourdhui();
  if (methode === 'GET') {
    const { membres, versions, attestations: a } = await lireVersions(db, creche);
    if (role === 'equipe') return { versions: versions.map((v) => ({ ...v, atteste: a.find((x) => x.compte_id === moi.id && x.protocole === v.protocole && x.version === v.version)?.le ?? null })) };
    return { jour, membres: membres.length, versions: versions.map((v) => {
      const l = a.filter((x) => x.protocole === v.protocole && x.version === v.version), lus = new Set(l.map((x) => x.compte_id));
      return { ...v, a_revoir: v.revoir < jour, lus: l.filter((x) => membres.some((m) => m.id === x.compte_id)).map(({ prenom, le }) => ({ prenom, le })), partis: l.filter((x) => !membres.some((m) => m.id === x.compte_id)).length, manquent: membres.filter((m) => !lus.has(m.id)).map((m) => m.prenom), atteste: l.find((x) => x.compte_id === moi.id)?.le ?? null };
    }) };
  }
  if (methode === 'POST') {
    if (role === 'admin') refuser(403, 'Seule l’équipe atteste ses lectures.');
    const id = parmi(corps.protocole, PROTOCOLES.map((x) => x.id), 'Protocole');
    const v = await db.prepare('SELECT version FROM protocoles_versions WHERE creche_id = ? AND protocole = ?').bind(creche, id).first() ?? introuvable();
    if (corps.version !== v.version) refuser(409, 'Une nouvelle version vient d’arriver. Relisez-la avant d’attester.');
    await db.prepare('INSERT INTO attestations VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING').bind(uid(), creche, id, v.version, moi.id, moi.prenom, maintenant()).run();
    return { ok: true };
  }
  if (methode === 'PUT') {
    if (role === 'equipe') refuser(403, 'Réservé à la direction.');
    const ids = Array.isArray(corps.protocoles) && corps.protocoles.length && corps.protocoles.length <= PROTOCOLES.length ? corps.protocoles : refuser(400, 'Choisissez au moins un protocole.');
    const version = passe(corps.version, 'Date de la version'), revoir = date(corps.revoir, 'Date de relecture'), lieu = facultatif(corps.lieu, 200), contenu = facultatif(corps.texte, 20_000);
    if (revoir <= version) refuser(400, 'La relecture doit venir après la date de la version.');
    if (!lieu && !contenu) refuser(400, 'Indiquez où lire le document, ou collez son texte.');
    await db.batch(ids.map((id) => db.prepare('INSERT INTO protocoles_versions VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(creche_id, protocole) DO UPDATE SET version = ?3, lieu = ?4, texte = ?5, revoir = ?6').bind(creche, parmi(id, PROTOCOLES.map((x) => x.id), 'Protocole'), version, lieu, contenu, revoir)));
    return { ok: true };
  }
  introuvable();
}

// ---------- Échéances ----------
async function lireEcheances(db, creche) {
  const [e, f] = await Promise.all([
    db.prepare('SELECT id, nom, mois, prochaine FROM echeances WHERE creche_id = ? AND actif = 1 ORDER BY prochaine, nom').bind(creche).all(),
    db.prepare('SELECT echeance_id, le, par, preuve FROM echeances_faites WHERE creche_id = ? ORDER BY le DESC, rowid DESC').bind(creche).all(),
  ]);
  const jour = aujourdhui();
  return e.results.map((x) => ({ ...x, jours: Math.round((Date.parse(x.prochaine) - Date.parse(jour)) / JOUR), faites: f.results.filter((y) => y.echeance_id === x.id).slice(0, 10).map(({ echeance_id, ...y }) => y) }));
}
async function echeances(methode, p, corps, db, creche, moi) {
  if (methode === 'GET') return { jour: aujourdhui(), echeances: await lireEcheances(db, creche) };
  if (methode === 'POST' && !p[0]) {
    const liste = Array.isArray(corps.echeances) && corps.echeances.length && corps.echeances.length <= 40 ? corps.echeances : refuser(400, 'Aucune échéance');
    await db.batch(liste.map((x) => db.prepare('INSERT INTO echeances (id, creche_id, nom, mois, prochaine, cree) VALUES (?, ?, ?, ?, ?, ?)').bind(uid(), creche, texte(x.nom, 120, 'Nom'), entier(x.mois, 1, 60, 'Rythme'), date(x.prochaine, 'Date'), maintenant())));
    return { ok: true };
  }
  const e = p[0] && await db.prepare('SELECT * FROM echeances WHERE id = ? AND creche_id = ? AND actif = 1').bind(p[0], creche).first();
  if (!e) introuvable();
  if (methode === 'POST' && p[1] === 'faite') {
    const le = passe(corps.le, 'Date');
    await db.batch([db.prepare('INSERT INTO echeances_faites VALUES (?, ?, ?, ?, ?, ?)').bind(uid(), e.id, creche, le, moi.prenom, facultatif(corps.preuve, 200)),
      db.prepare('UPDATE echeances SET prochaine = ? WHERE id = ?').bind(plusMois(le, e.mois), e.id)]);
    return { prochaine: plusMois(le, e.mois) };
  }
  if (methode === 'PATCH') { await db.prepare('UPDATE echeances SET nom = ?, mois = ?, prochaine = ? WHERE id = ?').bind(texte(corps.nom, 120, 'Nom'), entier(corps.mois, 1, 60, 'Rythme'), date(corps.prochaine, 'Date'), e.id).run(); return { ok: true }; }
  if (methode === 'DELETE') { await db.prepare('UPDATE echeances SET actif = 0 WHERE id = ?').bind(e.id).run(); return { ok: true }; } // l'historique reste
  introuvable();
}

// ---------- Prêt pour un contrôle ? ----------
async function controle(methode, p, corps, db, creche) {
  if (methode !== 'GET') introuvable();
  const jour = aujourdhui(), depuis = plusJours(jour, -29);
  const [v, e, actionsListe, n, s, pr] = await Promise.all([
    lireVersions(db, creche), lireEcheances(db, creche), lireActions(db, creche),
    db.prepare('SELECT COUNT(*) AS passages, COUNT(DISTINCT jour) AS jours FROM passages WHERE creche_id = ? AND jour >= ?').bind(creche, depuis).first(),
    resume(db, creche),
    db.prepare('SELECT adopte_le FROM projets_versions WHERE creche_id = ? ORDER BY adopte_le DESC, cree DESC LIMIT 1').bind(creche).first(),
  ]);
  const protocoles = PROTOCOLES.map((x) => {
    const w = v.versions.find((y) => y.protocole === x.id); if (!w) return { ...x, version: null };
    const l = v.attestations.filter((y) => y.protocole === x.id && y.version === w.version && v.membres.some((m) => m.id === y.compte_id));
    return { ...x, version: w.version, lieu: w.lieu || 'Dans l’application', revoir: w.revoir, a_revoir: w.revoir < jour, lus: l.map(({ prenom, le }) => ({ prenom, le })) };
  });
  const attendues = protocoles.filter((x) => x.version).length * v.membres.length, recues = protocoles.reduce((t, x) => t + (x.lus?.length ?? 0), 0);
  return { jour, depuis, membres: v.membres.length, protocoles, attendues, recues, echeances: e, nettoyage: n, stocks: s,
    actions: { total: actionsListe.length, retard: actionsListe.filter((x) => x.retard).length, verifiees: actionsListe.filter((x) => x.statut === 'verifiee').length, a_verifier: actionsListe.filter((x) => x.statut === 'faite').length }, projet: pr && { adopte_le: pr.adopte_le, a_revoir: plusMois(pr.adopte_le, 60) < jour } };
}

// ---------- Projet d'évaluation ----------
const RYTHMES = ['mois', 'trimestre', 'semestre'];
const PAR_DEFAUT = (k) => ({ gestionnaire: '', adresse: k.ville, places: '', salaries: '', direction: '', rythme: 'trimestre', prochaine: plusMois(aujourdhui(), 12),
  objectifs: 'Faire le point sur nos pratiques, valoriser nos points forts, repérer ce qui peut progresser, puis mener des actions concrètes pour les enfants et leurs familles.',
  participants: 'Toute l’équipe participe à l’auto-évaluation, aux échanges en réunion et aux actions. Les familles donnent leur avis dans une consultation anonyme. Notre accompagnante observe sur place, puis fait le point avec nous sur les actions.' });
async function donneesProjet(db, creche, vues) {
  const [k, pr, ev, act, co, su, pt] = await Promise.all([
    db.prepare('SELECT nom, ville FROM creches WHERE id = ?').bind(creche).first(), db.prepare('SELECT json FROM projets WHERE creche_id = ?').bind(creche).first(),
    db.prepare('SELECT le, resume FROM evaluations WHERE creche_id = ? ORDER BY le DESC LIMIT 2').bind(creche).all(), lireActions(db, creche),
    db.prepare('SELECT * FROM consultations WHERE creche_id = ? ORDER BY cree DESC LIMIT 5').bind(creche).all(), vues.suivi(db, creche), vues.protocoles(db, creche)]);
  const saisi = { ...PAR_DEFAUT(k), ...lire(pr?.json, {}) }, eval_ = ev.results.map((x) => ({ le: x.le, ...lire(x.resume, {}) }));
  let familles = null; for (const c of co.results) { const r = await resultats(db, c); if (r.questions) { familles = { debut: r.debut, fin: r.fin, nombre: r.nombre, familles: r.familles, questions: r.questions.map(({ texte: t, moyenne, nombre }) => ({ texte: t, moyenne, nombre })) }; break; } }
  const moment = su.programme && (su.autoeval.fin.moyennes ? 'fin' : 'debut'), au = su.programme && su.autoeval[moment];
  const equipe = au?.moyennes ? { titre: su.programme.parcours.titre, nombre: au.nombre, membres: su.collectif.membres, criteres: su.programme.parcours.criteres.map((c) => ({ libelle: c.libelle, equipe: au.moyennes[c.id] ?? null, observe: su.observations[moment][c.id] ?? null })) } : null;
  const prot = pt.groupes.flatMap((g) => g.protocoles).filter((x) => x.totaux);
  const plan = act.map(({ titre, source, constat, responsable, echeance, statut, retard, journal }) => ({ titre, source, constat, responsable, echeance, statut, retard, verifiee_le: journal.findLast((j) => j.quoi === 'verifiee')?.le.slice(0, 10) ?? null }));
  const fiche = Boolean(pr) && ['gestionnaire', 'adresse', 'places'].every((x) => String(saisi[x]).trim()) && saisi.objectifs.trim() && saisi.participants.trim();
  const etapes = [
    { id: 'fiche', titre: 'Présenter la crèche et la démarche', fait: Boolean(fiche), requis: true },
    { id: 'audit', titre: 'Recevoir l’état des lieux d’Edith', fait: eval_.length > 0, requis: true },
    { id: 'equipe', titre: 'Recueillir l’auto-évaluation de l’équipe', fait: Boolean(equipe), requis: false },
    { id: 'familles', titre: 'Recueillir l’avis des familles', fait: Boolean(familles), requis: false },
    { id: 'plan', titre: 'Donner une responsable à chaque action', fait: plan.length > 0 && plan.every((x) => x.responsable), requis: true },
  ];
  return { creche: k.nom, saisi, evaluation: eval_[0] ?? null, precedente: eval_[1] ?? null, equipe, familles, plan,
    protocoles: { suivis: prot.length, total: PROTOCOLES.length, inconnus: prot.filter((x) => x.totaux.non_connu).length }, etapes };
}
async function projet(methode, p, corps, db, creche, moi, role, vues) {
  if (methode === 'GET' && !p[0]) {
    const [d, v] = await Promise.all([donneesProjet(db, creche, vues), db.prepare('SELECT id, adopte_le, par FROM projets_versions WHERE creche_id = ? ORDER BY adopte_le DESC, cree DESC').bind(creche).all()]);
    return { ...d, versions: v.results };
  }
  if (methode === 'GET' && p[0] === 'versions' && p[1]) {
    const v = await db.prepare('SELECT adopte_le, contenu FROM projets_versions WHERE id = ? AND creche_id = ?').bind(p[1], creche).first() ?? introuvable();
    return { ...lire(v.contenu, {}), adopte_le: v.adopte_le };
  }
  if (methode === 'PUT') {
    const nombre = (v, nom) => { const s = facultatif(v, 5); return !s || /^\d+$/.test(s) ? s : refuser(400, `${nom} : écrivez un nombre`); };
    const j = { gestionnaire: facultatif(corps.gestionnaire, 120), adresse: facultatif(corps.adresse, 200), places: nombre(corps.places, 'Places agréées'), salaries: nombre(corps.salaries, 'Salarié·e·s'), direction: facultatif(corps.direction, 80),
      objectifs: facultatif(corps.objectifs, 2000), participants: facultatif(corps.participants, 2000), rythme: parmi(corps.rythme, RYTHMES, 'Rythme'), prochaine: date(corps.prochaine, 'Prochaine évaluation') };
    await db.prepare('INSERT INTO projets VALUES (?1, ?2, ?3) ON CONFLICT(creche_id) DO UPDATE SET json = ?2, maj = ?3').bind(creche, JSON.stringify(j), maintenant()).run();
    return { ok: true };
  }
  if (methode === 'POST' && p[0] === 'adopter') {
    const { etapes, ...d } = await donneesProjet(db, creche, vues), manque = etapes.find((x) => x.requis && !x.fait);
    if (manque) refuser(409, `Avant d’adopter : ${manque.titre.toLowerCase().replace('d’edith', 'd’Edith')}.`);
    await db.prepare('INSERT INTO projets_versions VALUES (?, ?, ?, ?, ?, ?)').bind(uid(), creche, passe(corps.le, 'Date d’adoption'), moi.prenom, JSON.stringify(d), maintenant()).run();
    return { ok: true };
  }
  introuvable();
}
