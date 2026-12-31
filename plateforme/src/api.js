// API de la plateforme. Ne dépend que d'une base au format D1 : le même code sert en ligne, en test et dans la démo.
// Règle d'or : la crèche d'une équipe vient TOUJOURS de sa session, jamais de la requête.
import { aleatoire, empreinte, hacherMotDePasse, memeTexte, nouveauCode, nouvelleCle, normaliserCode, verifierMotDePasse, verifierTemporaire } from './securite.js';
import { Refus, aujourdhui, date, introuvable, lire, maintenant, parmi, refuser, texte, uid } from './outils.js';
import { GROUPES } from './protocoles.js';
import { changerReferentiel } from './fournitures.js';
import { hygiene, stock, verifierImages } from './registres.js';
import { RUBRIQUES, avisPublic, compterActions, qualite } from './qualite.js';

const JOUR = 86_400_000;
const DUREE = { admin: 30 * JOUR, direction: JOUR / 2, equipe: 30 * JOUR };
const PARTAGE = 30 * 60_000, REVUE = 90; // tablette partagée : minutes sans usage ; liste des accès : jours entre deux vérifications
const CHIFFRES = { direction: 6, equipe: 4 }; // la direction crée des accès : son code secret est plus long
const SEUIL_ANONYMAT = 3; // en dessous, une moyenne pourrait désigner quelqu'un
const PROTOCOLES = GROUPES.flatMap((g) => g.protocoles.map((p) => p.id)), STATUTS = ['applique', 'connu', 'non_connu'];
const ESSAIS_MAX = 10, FENETRE = 15 * 60_000, MEMBRES_MAX = 80;
export const ESPECES = ['castor', 'ours', 'lapin', 'renard', 'panda'];
export const ACCESSOIRES = ['aucun', 'foulard', 'casquette', 'noeud', 'chantier'];

function validerMascotte(m) {
  return {
    espece: parmi(m?.espece, ESPECES, 'Animal'),
    nom: texte(m?.nom, 30, 'Nom de la mascotte'),
    couleur: /^#[0-9a-f]{6}$/i.test(m?.couleur) ? m.couleur : refuser(400, 'Couleur invalide'),
    accessoire: parmi(m?.accessoire, ACCESSOIRES, 'Accessoire'),
    teinte: /^#[0-9a-f]{6}$/i.test(m?.teinte) ? m.teinte : '#ec7f37',
  };
}

// requete : { methode, chemin, corps, jeton, ip } -> { statut, corps, jeton? } (jeton : '' pour effacer)
export async function traiter(requete, env) {
  try {
    const r = await aiguiller(requete, env.DB, env);
    return { statut: 200, corps: r?.corps ?? r ?? { ok: true }, jeton: r?.jeton, duree: r?.duree };
  } catch (e) {
    if (e instanceof Refus) return { statut: e.statut, corps: { erreur: e.message } };
    console.error(e);
    return { statut: 500, corps: { erreur: 'Une erreur est survenue. Réessayez.' } };
  }
}

export async function lireSession(db, jeton) {
  if (!jeton) return null;
  const c = await db.prepare(`SELECT c.id, c.role, c.prenom, c.email, c.creche_id, s.empreinte, s.expire, s.partage, k.nom AS creche_nom, k.actif AS creche_active, k.fin, k.mascotte
    FROM sessions s JOIN comptes c ON c.id = s.compte_id LEFT JOIN creches k ON k.id = c.creche_id
    WHERE s.empreinte = ? AND s.expire > ? AND c.actif = 1`).bind(await empreinte(jeton), Date.now()).first();
  if (!c) return null;
  if (c.role !== 'admin' && (!c.creche_active || (c.fin && c.fin < aujourdhui()))) return null;
  if (c.partage && c.expire - Date.now() < PARTAGE * 0.8) await db.prepare('UPDATE sessions SET expire = ? WHERE empreinte = ?').bind(Date.now() + PARTAGE, c.empreinte).run();
  return c;
}

async function ouvrirSession(db, compte, partage = false) {
  const jeton = aleatoire();
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expire < ?').bind(Date.now()),
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').bind(await empreinte(jeton), compte.id, Date.now() + (partage ? PARTAGE : DUREE[compte.role]), Number(partage)),
    db.prepare('UPDATE comptes SET vu = ? WHERE id = ?').bind(aujourdhui(), compte.id),
  ]);
  return { jeton, duree: partage ? JOUR / 2 : DUREE[compte.role] };
}

// Seuls les échecs comptent : toute une équipe peut se connecter depuis la même box.
async function verifierEssais(db, cle, max = ESSAIS_MAX, delai = 'un quart d’heure') {
  const e = await db.prepare('SELECT nombre, jusqua FROM essais WHERE cle = ?').bind(cle).first();
  if (e && e.jusqua > Date.now() && e.nombre >= max) refuser(429, `Trop d’essais. Réessayez dans ${delai}.`);
}
async function noterEchec(db, cle, fenetre = FENETRE) {
  const t = Date.now();
  await db.prepare(`INSERT INTO essais VALUES (?1, 1, ?2) ON CONFLICT(cle) DO UPDATE SET
    nombre = CASE WHEN jusqua < ?3 THEN 1 ELSE nombre + 1 END, jusqua = CASE WHEN jusqua < ?3 THEN ?2 ELSE jusqua END`).bind(cle, t + fenetre, t).run();
}

// Un compte administrateur ouvre toutes les crèches : le mot de passe seul ne suffit jamais.
const CODES_SECOURS = 8;
async function deuxiemeEtape(db, c, code) {
  if (code == null || code === '') {
    if (c.totp_actif) return { etape: 'code' };
    const cle = nouvelleCle();
    await db.prepare('UPDATE comptes SET totp = ? WHERE id = ? AND totp_actif = 0').bind(cle, c.id).run();
    return { etape: 'activer', cle, lien: `otpauth://totp/${encodeURIComponent('Espace crèches')}:${encodeURIComponent(c.email)}?secret=${cle}&issuer=${encodeURIComponent('Espace crèches')}` };
  }
  const essais = 'double:' + c.id, saisi = normaliserCode(code).slice(0, 20);
  await verifierEssais(db, essais, 5, 'une heure');
  const refuse = async () => { await noterEchec(db, essais, 4 * FENETRE); refuser(401, 'Ce code ne fonctionne pas. Attendez le suivant et réessayez.'); };
  let secours;
  if (c.totp_actif && saisi.length === 12) {
    // Un code de secours remplace le téléphone une seule fois.
    const restants = lire(c.secours, []), e = await empreinte(saisi);
    if (!restants.includes(e)) await refuse();
    const r = await db.prepare('UPDATE comptes SET secours = ? WHERE id = ? AND secours = ?').bind(JSON.stringify(restants.filter((x) => x !== e)), c.id, c.secours).run();
    if (!r.meta.changes) await refuse();
  } else {
    const pas = c.totp ? await verifierTemporaire(c.totp, saisi, c.totp_pas) : 0;
    if (!pas) await refuse();
    const r = await db.prepare('UPDATE comptes SET totp_pas = ?1 WHERE id = ?2 AND totp = ?3 AND totp_pas < ?1').bind(pas, c.id, c.totp).run();
    if (!r.meta.changes) await refuse();
    if (!c.totp_actif) {
      secours = Array.from({ length: CODES_SECOURS }, nouveauCode);
      await db.prepare('UPDATE comptes SET totp_actif = 1, secours = ? WHERE id = ?').bind(JSON.stringify(await Promise.all(secours.map((x) => empreinte(normaliserCode(x))))), c.id).run();
    }
  }
  await db.prepare('DELETE FROM essais WHERE cle = ?').bind(essais).run();
  return { ...await ouvrirSession(db, c), corps: { ok: true, secours } };
}
const effacerDouble = (db, id) => db.batch([
  db.prepare('UPDATE comptes SET totp = NULL, totp_actif = 0, totp_pas = 0, secours = NULL WHERE id = ?').bind(id),
  db.prepare('DELETE FROM sessions WHERE compte_id = ?').bind(id),
  db.prepare('DELETE FROM essais WHERE cle = ?').bind('double:' + id),
]);

async function aiguiller({ methode, chemin, corps = {}, jeton, ip = '' }, db, env) {
  const p = chemin.replace(/^\/api\//, '').split('/').map(decodeURIComponent);
  const route = `${methode} ${p[0]}`;
  if (corps === null || typeof corps !== 'object') refuser(400, 'Requête invalide');

  // ----- Accès -----
  if (route === 'POST entrer') {
    const cle = 'code:' + await empreinte(ip);
    await verifierEssais(db, cle);
    const code = normaliserCode(corps.code);
    const c = code.length === 12 && await db.prepare(`SELECT c.id, c.role, c.prenom, c.pin, k.actif AS ouverte, k.fin FROM comptes c JOIN creches k ON k.id = c.creche_id
      WHERE c.code_empreinte = ? AND c.actif = 1`).bind(await empreinte(code)).first();
    if (!c) { await noterEchec(db, cle); refuser(401, 'Ce code ne fonctionne pas. Vérifiez-le ou demandez-en un nouveau à votre directrice.'); }
    if (!c.ouverte || (c.fin && c.fin < aujourdhui())) refuser(403, 'L’accès de votre crèche est terminé. Contactez votre accompagnante.');
    // Le code vient de la directrice : seul, il n'ouvre rien. Le code secret, choisi par la personne, protège ses réponses et sa signature.
    const chiffres = CHIFFRES[c.role];
    if (!c.pin) {
      if (corps.nouveau == null) return { etape: 'choisir', prenom: c.prenom, chiffres };
      if (!/^\d+$/.test(corps.nouveau) || String(corps.nouveau).length !== chiffres || /^(\d)\1+$|^1234/.test(corps.nouveau)) refuser(400, `Choisissez ${chiffres} chiffres moins faciles à deviner.`);
      const r = await db.prepare('UPDATE comptes SET pin = ? WHERE id = ? AND pin IS NULL').bind(await hacherMotDePasse(corps.nouveau), c.id).run();
      if (!r.meta.changes) refuser(409, 'Un code secret vient d’être choisi. Recommencez.');
    } else {
      if (corps.pin == null) return { etape: 'secret', prenom: c.prenom, chiffres };
      const essais = 'pin:' + c.id;
      await verifierEssais(db, essais, 5, 'une heure');
      if (!await verifierMotDePasse(String(corps.pin).slice(0, 10), c.pin)) { await noterEchec(db, essais, 4 * FENETRE); refuser(401, 'Ce n’est pas votre code secret.'); }
      await db.prepare('DELETE FROM essais WHERE cle = ?').bind(essais).run();
    }
    return { ...await ouvrirSession(db, c, corps.partage === true), corps: { ok: true } };
  }
  if (route === 'POST connexion') {
    const email = String(corps.email ?? '').trim().toLowerCase();
    const cles = ['mdp:' + await empreinte(ip), 'mdp:' + await empreinte(email)];
    for (const k of cles) await verifierEssais(db, k);
    const c = await db.prepare("SELECT id, role, email, secret, totp, totp_actif, totp_pas, secours FROM comptes WHERE email = ? AND role = 'admin' AND actif = 1").bind(email).first();
    if (!await verifierMotDePasse(String(corps.motdepasse ?? '').slice(0, 200), c?.secret)) {
      for (const k of cles) await noterEchec(db, k);
      refuser(401, 'Adresse e-mail ou mot de passe incorrect.');
    }
    return deuxiemeEtape(db, c, corps.code);
  }
  if (route === 'POST initialiser') {
    const cle = 'init:' + await empreinte(ip);
    await verifierEssais(db, cle);
    if (await db.prepare("SELECT 1 FROM comptes WHERE role = 'admin'").first()) refuser(403, 'L’application est déjà configurée.');
    if (!env.CLE_INSTALLATION || !memeTexte(corps.cle ?? '', env.CLE_INSTALLATION)) { await noterEchec(db, cle); refuser(401, 'Clé d’installation incorrecte.'); }
    return deuxiemeEtape(db, await creerAdmin(db, corps));
  }

  if (p[0] === 'avis' && p[1]) return avisPublic(methode, p[1], corps, db, ip);

  const moi = await lireSession(db, jeton);
  if (route === 'GET moi') {
    if (!moi) return { compte: null, vierge: !await db.prepare("SELECT 1 FROM comptes WHERE role = 'admin'").first() };
    return { compte: { prenom: moi.prenom, role: moi.role, email: moi.email, partage: Boolean(moi.partage) }, creche: moi.creche_id ? { nom: moi.creche_nom, mascotte: lire(moi.mascotte) } : null };
  }
  if (!moi) refuser(401, 'Connectez-vous pour continuer.');
  if (route === 'POST sortir') {
    await db.prepare('DELETE FROM sessions WHERE empreinte = ?').bind(moi.empreinte).run();
    return { corps: { ok: true }, jeton: '' };
  }

  if (p[0] === 'equipe') {
    if (moi.role === 'admin') refuser(403, 'Espace réservé aux équipes.');
    const gere = moi.role === 'direction';
    if (p[1] === 'stock') return stock(methode, p.slice(2), corps, db, moi.creche_id, moi, gere);
    if (p[1] === 'hygiene') return hygiene(methode, p.slice(2), corps, db, moi.creche_id, moi, gere);
    if (RUBRIQUES.includes(p[1])) return qualite(p[1], methode, p.slice(2), corps, db, moi.creche_id, moi, moi.role, VUES);
    if (p[1] === 'lecture' && methode === 'POST') return lecture(db, env, moi, corps);
    if (p[1] === 'lecture' && methode === 'GET') return { active: Boolean(env.lireEtiquettes), ...await resteLectures(db, moi) };
    return equipe(methode, p.slice(1), corps, db, moi);
  }
  if (p[0] === 'direction') {
    if (moi.role !== 'direction') refuser(403, 'Espace réservé à la direction.');
    if (p[1] === 'membres') return membres(methode, p.slice(2), corps, db, moi.creche_id, ['equipe']);
    if (route === 'POST direction' && p[1] === 'revue') { await db.prepare('UPDATE creches SET acces_revus = ? WHERE id = ?').bind(aujourdhui(), moi.creche_id).run(); return { ok: true }; }
    if (methode === 'GET') return p[1] === 'protocoles' ? vueProtocoles(db, moi.creche_id) : suivi(db, moi.creche_id);
  }
  if (p[0] === 'admin') {
    if (moi.role !== 'admin') refuser(403, 'Espace réservé aux administrateurs.');
    return admin(methode, p.slice(1), corps, db, moi);
  }
  introuvable();
}

// ---------- Personnes d'une crèche ----------
const ilYa = (jours) => new Date(Date.now() - jours * JOUR).toISOString().slice(0, 10);
async function revue(db, creche) {
  const k = await db.prepare('SELECT acces_revus, cree FROM creches WHERE id = ?').bind(creche).first();
  return { le: k.acces_revus, a_faire: (k.acces_revus ?? k.cree).slice(0, 10) <= ilYa(REVUE) };
}
// roles : les accès que l'appelant a le droit de créer et de modifier. La direction ne touche qu'aux accès « équipe ».
async function membres(methode, p, corps, db, creche, roles) {
  if (methode === 'GET' && !p[0]) {
    const { results } = await db.prepare('SELECT id, prenom, role, pin IS NOT NULL AS connecte, COALESCE(vu, substr(cree, 1, 10)) <= ? AS dormant FROM comptes WHERE creche_id = ? ORDER BY role, prenom').bind(ilYa(REVUE), creche).all();
    return { membres: results.map((m) => ({ ...m, connecte: Boolean(m.connecte), dormant: Boolean(m.dormant) })), revue: await revue(db, creche) };
  }
  if (methode === 'POST' && !p[0]) {
    const prenom = texte(corps.prenom, 40, 'Prénom'), role = parmi(corps.role ?? 'equipe', roles, 'Rôle');
    const { results } = await db.prepare('SELECT prenom FROM comptes WHERE creche_id = ?').bind(creche).all(), simple = (x) => x.toLocaleLowerCase('fr');
    // Deux signatures identiques rendraient les registres illisibles.
    if (results.some((m) => simple(m.prenom) === simple(prenom))) refuser(409, `${prenom} existe déjà dans l’équipe. Ajoutez l’initiale du nom.`);
    if (results.length >= MEMBRES_MAX) refuser(409, 'Cette crèche a atteint le nombre maximum d’accès.');
    const id = uid(), code = nouveauCode();
    await db.prepare('INSERT INTO comptes (id, role, creche_id, prenom, code_empreinte, cree) VALUES (?, ?, ?, ?, ?, ?)').bind(id, role, creche, prenom, await empreinte(normaliserCode(code)), maintenant()).run();
    return { id, code };
  }
  const m = p[0] && await db.prepare('SELECT id, role FROM comptes WHERE id = ? AND creche_id = ?').bind(p[0], creche).first();
  if (!m) introuvable();
  if (!roles.includes(m.role)) refuser(403, 'Les accès de direction sont gérés par Edith.');
  if (methode === 'POST' && ['code', 'secret'].includes(p[1])) {
    const code = nouveauCode(), faire = (sql, ...v) => db.prepare(sql).bind(...v);
    // Un nouveau code coupe aussitôt l'ancien et les appareils déjà connectés.
    const actions = [faire('UPDATE comptes SET code_empreinte = ? WHERE id = ?', await empreinte(normaliserCode(code)), m.id), faire('DELETE FROM sessions WHERE compte_id = ?', m.id)];
    // Effacer le code secret efface aussi ce qu'il protégeait : sinon la direction pourrait entrer à la place de la personne.
    if (p[1] === 'secret') actions.push(faire('UPDATE comptes SET pin = NULL WHERE id = ?', m.id), faire('DELETE FROM avancement WHERE compte_id = ?', m.id), faire('DELETE FROM protocoles WHERE compte_id = ?', m.id),
      faire('UPDATE questions SET compte_id = NULL WHERE compte_id = ?', m.id), faire('DELETE FROM essais WHERE cle = ?', 'pin:' + m.id));
    await db.batch(actions);
    return { code };
  }
  if (methode === 'DELETE' && !p[1]) { await db.prepare('DELETE FROM comptes WHERE id = ?').bind(m.id).run(); return { ok: true }; }
  introuvable();
}

// ---------- Espace équipe ----------
const contenu = async (db, type, id) => {
  const r = await db.prepare('SELECT json FROM contenus WHERE type = ? AND id = ?').bind(type, id).first();
  return r && lire(r.json);
};
// La bibliothèque complète d'Edith, avec les crèches qui ont reçu chaque fiche. Une équipe ne reçoit que les siennes.
const fiches = async (db) => {
  const [f, t] = await Promise.all([db.prepare("SELECT json FROM contenus WHERE type = 'fiche' ORDER BY ordre, titre").all(), db.prepare('SELECT fiche_id, creche_id, le FROM fiches_creches').all()]);
  return { fiches: f.results.map((x) => lire(x.json)).map((x) => ({ ...x, creches: t.results.filter((y) => y.fiche_id === x.id).map(({ creche_id: id, le }) => ({ id, le })) })) };
};
const fichesDe = async (db, creche) => ({ fiches: (await db.prepare("SELECT c.json, t.le FROM contenus c JOIN fiches_creches t ON t.fiche_id = c.id WHERE c.type = 'fiche' AND t.creche_id = ? ORDER BY c.ordre, c.titre").bind(creche).all()).results.map((f) => ({ ...lire(f.json), nouvelle: f.le >= ilYa(14) })) });
const identifiants = (v) => (Array.isArray(v) && v.length <= 1000 && v.every((x) => typeof x === 'string') ? [...new Set(v)] : refuser(400, 'Liste invalide'));
// Une fiche ou une crèche inconnue est ignorée : elle vient d'être supprimée ailleurs.
const transmettre = (db, creche, fiche) => db.prepare("INSERT INTO fiches_creches SELECT k.id, c.id, ?3 FROM creches k, contenus c WHERE k.id = ?1 AND c.type = 'fiche' AND c.id = ?2 ON CONFLICT DO NOTHING").bind(creche, fiche, aujourdhui());
const reprendre = (db, creche, fiche) => db.prepare('DELETE FROM fiches_creches WHERE creche_id = ? AND fiche_id = ?').bind(creche, fiche);
const semaineDe = (debut) => Math.floor((Date.parse(aujourdhui()) - Date.parse(debut)) / (7 * JOUR)) + 1;
const programme = (db, creche) => db.prepare('SELECT * FROM programmes WHERE creche_id = ? ORDER BY debut DESC LIMIT 1').bind(creche).first();

async function equipe(methode, p, corps, db, moi) {
  const route = `${methode} ${p[0]}`;
  if (route === 'GET accueil') {
    const prog = await programme(db, moi.creche_id);
    const parcours = prog && await contenu(db, 'parcours', prog.parcours_id);
    const [av, faites, quiz] = await Promise.all([
      db.prepare('SELECT cle, etat FROM avancement WHERE compte_id = ?').bind(moi.id).all(),
      db.prepare('SELECT parcours_id, moment FROM autoeval_faite WHERE compte_id = ?').bind(moi.id).all(),
      db.prepare("SELECT id, titre FROM contenus WHERE type = 'quiz' ORDER BY ordre").all(),
    ]);
    return {
      programme: parcours ? { parcours, debut: prog.debut, semaine: semaineDe(prog.debut), objectifs: lire(prog.objectifs, []) } : null,
      avancement: Object.fromEntries(av.results.map((a) => [a.cle, lire(a.etat)])),
      autoeval: faites.results.filter((f) => f.parcours_id === prog?.parcours_id).map((f) => f.moment),
      collectif: parcours ? await collectif(db, moi.creche_id, parcours) : null,
      quiz: quiz.results,
      revue: moi.role === 'direction' && (await revue(db, moi.creche_id)).a_faire,
    };
  }
  if (route === 'GET protocoles') {
    const { results } = await db.prepare('SELECT protocole, statut FROM protocoles WHERE compte_id = ?').bind(moi.id).all();
    return { groupes: GROUPES, statuts: Object.fromEntries(results.map((r) => [r.protocole, r.statut])) };
  }
  if (route === 'PUT protocoles') {
    const id = parmi(corps.protocole, PROTOCOLES, 'Protocole');
    if (corps.statut == null) await db.prepare('DELETE FROM protocoles WHERE compte_id = ? AND protocole = ?').bind(moi.id, id).run();
    else await db.prepare('INSERT INTO protocoles VALUES (?1, ?2, ?3, ?4) ON CONFLICT DO UPDATE SET statut = ?3, maj = ?4').bind(moi.id, id, parmi(corps.statut, STATUTS, 'Réponse'), aujourdhui()).run();
    return { ok: true };
  }
  if (route === 'GET fiches') return fichesDe(db, moi.creche_id);
  if (route === 'GET questions') return { questions: (await db.prepare('SELECT id, texte, le, reponse, repondu_le FROM questions WHERE creche_id = ? AND compte_id = ? ORDER BY le DESC LIMIT 50').bind(moi.creche_id, moi.id).all()).results };
  if (route === 'POST questions') {
    const { n } = await db.prepare('SELECT COUNT(*) AS n FROM questions WHERE compte_id = ? AND reponse IS NULL').bind(moi.id).first();
    if (n >= 10) refuser(409, 'Vous avez déjà dix questions en attente.');
    await db.prepare('INSERT INTO questions (id, creche_id, compte_id, prenom, texte, le) VALUES (?, ?, ?, ?, ?, ?)').bind(uid(), moi.creche_id, moi.id, moi.prenom, texte(corps.texte, 1000, 'Question'), maintenant()).run();
    return { ok: true };
  }
  if (route === 'GET quiz' && p[1]) return await contenu(db, 'quiz', p[1]) ?? introuvable();
  if (route === 'PUT avancement') {
    const cle = texte(corps.cle, 60, 'Étape');
    let etat;
    const [type, id, n] = cle.split(':');
    if (type === 'seance') {
      const parcours = await contenu(db, 'parcours', id);
      if (!parcours?.seances.some((s) => String(s.semaine) === n) || cle !== `seance:${id}:${n}`) introuvable();
      etat = { lu: true, geste: corps.etat?.geste == null ? null : parmi(corps.etat.geste, ['oui', 'partie', 'non'], 'Réponse') };
    } else if (type === 'quiz') {
      const q = await contenu(db, 'quiz', id);
      if (!q || cle !== `quiz:${id}`) introuvable();
      const s = corps.etat?.score;
      if (!Number.isInteger(s) || s < 0 || s > q.questions.length) refuser(400, 'Score invalide');
      const avant = lire((await db.prepare('SELECT etat FROM avancement WHERE compte_id = ? AND cle = ?').bind(moi.id, cle).first())?.etat, null);
      etat = { score: Math.max(s, avant?.score ?? 0), sur: q.questions.length };
    } else introuvable();
    await db.prepare('INSERT INTO avancement VALUES (?1, ?2, ?3) ON CONFLICT(compte_id, cle) DO UPDATE SET etat = ?3').bind(moi.id, cle, JSON.stringify(etat)).run();
    return { ok: true };
  }
  if (route === 'POST autoeval') {
    const prog = await programme(db, moi.creche_id);
    const parcours = prog && await contenu(db, 'parcours', prog.parcours_id);
    if (!parcours) introuvable();
    const moment = parmi(corps.moment, ['debut', 'fin'], 'Moment');
    const reponses = Object.fromEntries(parcours.criteres.map((c) => {
      const v = corps.reponses?.[c.id];
      return Number.isInteger(v) && v >= 1 && v <= 4 ? [c.id, v] : refuser(400, 'Il manque une réponse.');
    }));
    if (await db.prepare('SELECT 1 FROM autoeval_faite WHERE compte_id = ? AND parcours_id = ? AND moment = ?').bind(moi.id, prog.parcours_id, moment).first()) refuser(409, 'Vous avez déjà répondu. Merci !');
    await db.batch([
      db.prepare('INSERT INTO autoeval_faite VALUES (?, ?, ?)').bind(moi.id, prog.parcours_id, moment),
      db.prepare('INSERT INTO autoeval VALUES (?, ?, ?, ?, ?)').bind(uid(), moi.creche_id, prog.parcours_id, moment, JSON.stringify(reponses)),
    ]);
    return { ok: true };
  }
  introuvable();
}

// Lecture d'étiquettes par l'IA : une proposition à vérifier. Les photos ne sont pas conservées.
const LECTURES_JOUR = 10; // par personne ; la limite mensuelle se règle par crèche
async function resteLectures(db, moi) {
  const jour = aujourdhui();
  const [a, m, k] = await Promise.all([
    db.prepare('SELECT nombre FROM lectures WHERE compte_id = ? AND jour = ?').bind(moi.id, jour).first(),
    lecturesDuMois(db, moi.creche_id),
    db.prepare('SELECT lectures_mois FROM creches WHERE id = ?').bind(moi.creche_id).first(),
  ]);
  return { jour: Math.max(0, LECTURES_JOUR - (a?.nombre ?? 0)), mois: Math.max(0, k.lectures_mois - m), limite_mois: k.lectures_mois };
}
const lecturesDuMois = async (db, creche) => (await db.prepare('SELECT COALESCE(SUM(nombre), 0) AS n FROM lectures WHERE creche_id = ? AND jour >= ?').bind(creche, aujourdhui().slice(0, 8) + '01').first()).n;

async function lecture(db, env, moi, corps) {
  if (!env.lireEtiquettes) refuser(503, 'La lecture photo n’est pas activée. Vous pouvez saisir les produits à la main.');
  const images = verifierImages(corps.images), jour = aujourdhui();
  // On réserve d'abord, on vérifie ensuite : deux envois simultanés ne peuvent pas dépasser la limite.
  const compter = (n) => db.prepare('INSERT INTO lectures VALUES (?1, ?2, ?3, ?4) ON CONFLICT DO UPDATE SET nombre = nombre + ?4').bind(moi.id, moi.creche_id, jour, n).run();
  await compter(1);
  const moiJour = await db.prepare('SELECT nombre FROM lectures WHERE compte_id = ? AND jour = ?').bind(moi.id, jour).first();
  const { lectures_mois: limite } = await db.prepare('SELECT lectures_mois FROM creches WHERE id = ?').bind(moi.creche_id).first();
  const trop = moiJour.nombre > LECTURES_JOUR ? 'Vous avez utilisé vos lectures photo du jour.' : await lecturesDuMois(db, moi.creche_id) > limite ? 'Votre crèche a utilisé ses lectures photo du mois.' : '';
  if (trop) { await compter(-1); refuser(429, trop + ' La saisie à la main reste possible.'); }
  return { produits: await env.lireEtiquettes(images), reste: await resteLectures(db, moi) };
}

async function collectif(db, creche, parcours) {
  const prefixe = `seance:${parcours.id}:`;
  const [membres, seances] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS n FROM comptes WHERE creche_id = ? AND actif = 1').bind(creche).first(),
    db.prepare(`SELECT a.cle, COUNT(*) AS lus, SUM(json_extract(a.etat, '$.geste') IN ('oui', 'partie')) AS gestes
      FROM avancement a JOIN comptes c ON c.id = a.compte_id
      WHERE c.creche_id = ? AND c.actif = 1 AND substr(a.cle, 1, ?) = ? GROUP BY a.cle`).bind(creche, prefixe.length, prefixe).all(),
  ]);
  const lus = seances.results.reduce((t, s) => t + s.lus, 0), gestes = seances.results.reduce((t, s) => t + (s.gestes || 0), 0);
  const total = Math.max(1, membres.n * parcours.seances.length * 2);
  return { membres: membres.n, gestes, part: Math.min(1, (lus + gestes) / total), seances: Object.fromEntries(seances.results.map((s) => [s.cle.slice(prefixe.length), { lus: s.lus, gestes: s.gestes || 0 }])) };
}

// Totaux par protocole, masqués tant que trop peu de personnes ont répondu.
async function vueProtocoles(db, creche) {
  const [{ results }, membres] = await Promise.all([
    db.prepare(`SELECT p.protocole, p.statut, COUNT(*) AS n FROM protocoles p JOIN comptes c ON c.id = p.compte_id
      WHERE c.creche_id = ? AND c.actif = 1 GROUP BY p.protocole, p.statut`).bind(creche).all(),
    db.prepare('SELECT COUNT(*) AS n FROM comptes WHERE creche_id = ? AND actif = 1').bind(creche).first(),
  ]);
  const vue = (id) => {
    const l = results.filter((r) => r.protocole === id), reponses = l.reduce((t, r) => t + r.n, 0);
    return { reponses, totaux: reponses < SEUIL_ANONYMAT ? null : Object.fromEntries(STATUTS.map((s) => [s, l.find((r) => r.statut === s)?.n ?? 0])) };
  };
  return { membres: membres.n, seuil: SEUIL_ANONYMAT, groupes: GROUPES.map((g) => ({ titre: g.titre, protocoles: g.protocoles.map((p) => ({ ...p, ...vue(p.id) })) })) };
}

// Vue d'ensemble d'une crèche, sans aucun résultat individuel.
async function suivi(db, creche) {
  const prog = await programme(db, creche);
  const parcours = prog && await contenu(db, 'parcours', prog.parcours_id);
  if (!parcours) return { programme: null };
  const [col, rep, obs] = await Promise.all([
    collectif(db, creche, parcours),
    db.prepare('SELECT moment, reponses FROM autoeval WHERE creche_id = ? AND parcours_id = ?').bind(creche, parcours.id).all(),
    db.prepare('SELECT moment, critere, niveau FROM observations WHERE creche_id = ? AND parcours_id = ?').bind(creche, parcours.id).all(),
  ]);
  const autoeval = {};
  for (const m of ['debut', 'fin']) {
    const r = rep.results.filter((x) => x.moment === m).map((x) => lire(x.reponses, {}));
    autoeval[m] = { nombre: r.length, moyennes: r.length < SEUIL_ANONYMAT ? null
      : Object.fromEntries(parcours.criteres.map((c) => [c.id, r.reduce((t, x) => t + (x[c.id] || 0), 0) / r.length])) };
  }
  const observations = { debut: {}, fin: {} };
  for (const o of obs.results) observations[o.moment][o.critere] = o.niveau;
  return { programme: { parcours, debut: prog.debut, semaine: semaineDe(prog.debut), objectifs: lire(prog.objectifs, []) }, collectif: col, autoeval, observations, seuil: SEUIL_ANONYMAT };
}

const VUES = { suivi, protocoles: vueProtocoles };

// ---------- Espace d'administration ----------
async function creerAdmin(db, corps) {
  const email = texte(corps.email, 200, 'E-mail').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) refuser(400, 'Adresse e-mail invalide');
  const mdp = String(corps.motdepasse ?? '');
  if (mdp.length < 12 || mdp.length > 200) refuser(400, 'Le mot de passe doit compter au moins 12 caractères.');
  const prenom = texte(corps.prenom, 40, 'Prénom');
  if (await db.prepare('SELECT 1 FROM comptes WHERE email = ?').bind(email).first()) refuser(409, 'Cette adresse a déjà un compte.');
  const id = uid();
  await db.prepare("INSERT INTO comptes (id, role, prenom, email, secret, cree) VALUES (?, 'admin', ?, ?, ?, ?)").bind(id, prenom, email, await hacherMotDePasse(mdp), maintenant()).run();
  return { id, role: 'admin', email, totp_actif: 0 };
}

async function admin(methode, p, corps, db, moi) {
  const route = `${methode} ${p[0]}`;
  if (p[0] === 'creches' && !p[1]) {
    if (methode === 'GET') {
      const { results } = await db.prepare(`SELECT k.*, (SELECT COUNT(*) FROM comptes c WHERE c.creche_id = k.id AND c.actif = 1) AS membres, (SELECT COUNT(*) FROM questions q WHERE q.creche_id = k.id AND q.reponse IS NULL) AS questions FROM creches k ORDER BY k.actif DESC, k.nom`).all();
      return { creches: await Promise.all(results.map(async (k) => {
        const [s, plan] = await Promise.all([suivi(db, k.id), compterActions(db, k.id)]);
        return { ...vueCreche(k), membres: k.membres, questions: k.questions, plan, etat: s.programme && { titre: s.programme.parcours.titre, semaine: s.programme.semaine, semaines: s.programme.parcours.semaines, part: s.collectif.part, autoeval: s.autoeval.debut.nombre, observe: Object.keys(s.observations.debut).length, criteres: s.programme.parcours.criteres.length, observeFin: Object.keys(s.observations.fin).length } };
      })) };
    }
    if (methode === 'POST') {
      const id = uid();
      await db.prepare('INSERT INTO creches (id, nom, ville, mascotte, cree) VALUES (?, ?, ?, ?, ?)')
        .bind(id, texte(corps.nom, 80, 'Nom'), String(corps.ville ?? '').trim().slice(0, 80), JSON.stringify(validerMascotte(corps.mascotte)), maintenant()).run();
      return { id };
    }
  }
  if (p[0] === 'creches' && p[1]) {
    const k = await db.prepare('SELECT * FROM creches WHERE id = ?').bind(p[1]).first() ?? introuvable();
    if (p[2] === 'stock') return stock(methode, p.slice(3), corps, db, k.id, moi, true);
    if (p[2] === 'hygiene') return hygiene(methode, p.slice(3), corps, db, k.id, moi, true);
    if (RUBRIQUES.includes(p[2])) return qualite(p[2], methode, p.slice(3), corps, db, k.id, moi, 'admin', VUES);
    if (p[2] === 'membres') return membres(methode, p.slice(3), corps, db, k.id, ['equipe', 'direction']);
    const sous = `${methode} ${p[2] ?? ''}`;
    if (sous === 'GET ') {
      return { creche: { ...vueCreche(k), lectures: await lecturesDuMois(db, k.id) }, suivi: await suivi(db, k.id) };
    }
    if (sous === 'PATCH ') {
      await db.prepare('UPDATE creches SET nom = ?, ville = ?, mascotte = ?, actif = ?, fin = ?, lectures_mois = ? WHERE id = ?').bind(
        'nom' in corps ? texte(corps.nom, 80, 'Nom') : k.nom,
        'ville' in corps ? String(corps.ville ?? '').trim().slice(0, 80) : k.ville,
        'mascotte' in corps ? JSON.stringify(validerMascotte(corps.mascotte)) : k.mascotte,
        'actif' in corps ? Number(Boolean(corps.actif)) : k.actif,
        'fin' in corps ? (corps.fin ? date(corps.fin, 'Date de fin') : null) : k.fin,
        'lectures_mois' in corps ? (Number.isInteger(corps.lectures_mois) && corps.lectures_mois >= 0 && corps.lectures_mois <= 5000 ? corps.lectures_mois : refuser(400, 'Limite invalide')) : k.lectures_mois, k.id).run();
      return { ok: true };
    }
    if (sous === 'DELETE ') {
      if (corps.confirmation !== k.nom) refuser(400, 'Recopiez le nom de la crèche pour confirmer.');
      await db.prepare('DELETE FROM creches WHERE id = ?').bind(k.id).run();
      return { ok: true };
    }
    if (sous === 'GET protocoles') return vueProtocoles(db, k.id);
    if (sous === 'GET questions') return { questions: (await db.prepare('SELECT id, prenom, texte, le, reponse, repondu_le FROM questions WHERE creche_id = ? ORDER BY reponse IS NOT NULL, le DESC LIMIT 200').bind(k.id).all()).results };
    if (sous === 'PUT questions' && p[3]) {
      const r = await db.prepare('UPDATE questions SET reponse = ?, repondu_le = ? WHERE id = ? AND creche_id = ?').bind(texte(corps.reponse, 2000, 'Réponse'), maintenant(), p[3], k.id).run();
      return r.meta.changes ? { ok: true } : introuvable();
    }
    if (sous === 'PUT fiches') {
      const requetes = [...identifiants(corps.ajouter ?? []).map((f) => transmettre(db, k.id, f)), ...identifiants(corps.retirer ?? []).map((f) => reprendre(db, k.id, f))];
      if (requetes.length) await db.batch(requetes);
      return { ok: true };
    }
    if (sous === 'PUT programme') {
      const id = texte(corps.parcours, 40, 'Parcours');
      if (!await contenu(db, 'parcours', id)) introuvable();
      const objectifs = (Array.isArray(corps.objectifs) ? corps.objectifs : []).map((o) => String(o).trim().slice(0, 200)).filter(Boolean).slice(0, 3);
      await db.prepare(`INSERT INTO programmes VALUES (?1, ?2, ?3, ?4) ON CONFLICT(creche_id, parcours_id) DO UPDATE SET debut = ?3, objectifs = ?4`).bind(k.id, id, date(corps.debut, 'Date de début'), JSON.stringify(objectifs)).run();
      return { ok: true };
    }
    if (sous === 'PUT observations') {
      const prog = await programme(db, k.id) ?? introuvable();
      const parcours = await contenu(db, 'parcours', prog.parcours_id);
      const critere = parmi(corps.critere, parcours.criteres.map((c) => c.id), 'Critère');
      const moment = parmi(corps.moment, ['debut', 'fin'], 'Moment');
      if (corps.niveau == null) await db.prepare('DELETE FROM observations WHERE creche_id = ? AND parcours_id = ? AND moment = ? AND critere = ?').bind(k.id, parcours.id, moment, critere).run();
      else await db.prepare('INSERT INTO observations VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT DO UPDATE SET niveau = ?5').bind(k.id, parcours.id, moment, critere, parmi(corps.niveau, [1, 2, 3, 4], 'Niveau')).run();
      return { ok: true };
    }
  }
  if (route === 'GET contenus') {
    const { results } = await db.prepare('SELECT type, id, titre, maj, json FROM contenus ORDER BY type, ordre').all();
    return { contenus: results.map(({ json, ...c }) => ({ ...c, taille: (lire(json, {}).questions || lire(json, {}).seances || []).length })) };
  }
  if (route === 'GET fiches') return fiches(db);
  if (route === 'PUT fiches' && p[1]) {
    const voulues = identifiants(corps.creches), { results } = await db.prepare('SELECT creche_id AS id FROM fiches_creches WHERE fiche_id = ?').bind(p[1]).all();
    const requetes = [...voulues.map((id) => transmettre(db, id, p[1])), ...results.filter((x) => !voulues.includes(x.id)).map((x) => reprendre(db, x.id, p[1]))];
    if (requetes.length) await db.batch(requetes);
    return { ok: true };
  }
  if (p[0] === 'pharmacie') return changerReferentiel(methode, corps, db);
  if (route === 'POST contenus') return importer(db, corps);
  if (route === 'DELETE contenus' && p[1] === 'fiche' && p[2]) {
    await db.batch([db.prepare("DELETE FROM contenus WHERE type = 'fiche' AND id = ?").bind(p[2]), db.prepare('DELETE FROM fiches_creches WHERE fiche_id = ?').bind(p[2])]);
    return { ok: true };
  }
  if (route === 'GET admins') return { admins: (await db.prepare("SELECT id, prenom, email, vu, totp_actif AS protege, COALESCE(json_array_length(secours), 0) AS secours FROM comptes WHERE role = 'admin' ORDER BY prenom").all()).results, moi: moi.id };
  if (route === 'POST admins' && !p[1]) { await creerAdmin(db, corps); return { ok: true }; }
  if (route === 'DELETE admins' && p[1]) {
    if (p[1] === moi.id) refuser(400, 'Vous ne pouvez pas supprimer votre propre accès.');
    await db.prepare("DELETE FROM comptes WHERE id = ? AND role = 'admin'").bind(p[1]).run();
    return { ok: true };
  }
  // Téléphone perdu ou changé : la double vérification se refait à la connexion suivante.
  if (route === 'POST admins' && p[1] && p[2] === 'double') {
    const c = await db.prepare('SELECT secret FROM comptes WHERE id = ?').bind(moi.id).first();
    if (!await verifierMotDePasse(String(corps.motdepasse ?? '').slice(0, 200), c.secret)) refuser(400, 'Votre mot de passe est incorrect.');
    if (!await db.prepare("SELECT 1 FROM comptes WHERE id = ? AND role = 'admin'").bind(p[1]).first()) introuvable();
    await effacerDouble(db, p[1]); return { ok: true };
  }
  if (route === 'POST motdepasse') {
    const c = await db.prepare('SELECT secret FROM comptes WHERE id = ?').bind(moi.id).first();
    if (!await verifierMotDePasse(String(corps.ancien ?? '').slice(0, 200), c.secret)) refuser(400, 'Mot de passe actuel incorrect.');
    const n = String(corps.nouveau ?? '');
    if (n.length < 12 || n.length > 200) refuser(400, 'Le mot de passe doit compter au moins 12 caractères.');
    await db.batch([
      db.prepare('UPDATE comptes SET secret = ? WHERE id = ?').bind(await hacherMotDePasse(n), moi.id),
      db.prepare('DELETE FROM sessions WHERE compte_id = ? AND empreinte <> ?').bind(moi.id, moi.empreinte),
    ]);
    return { ok: true };
  }
  introuvable();
}

const vueCreche = (k) => ({ id: k.id, nom: k.nom, ville: k.ville, mascotte: lire(k.mascotte), actif: Boolean(k.actif), fin: k.fin, lectures_mois: k.lectures_mois, terminee: Boolean(k.fin && k.fin < aujourdhui()) });

async function importer(db, d) {
  const invalide = () => refuser(400, 'Ce fichier n’est pas un contenu valide.');
  const s = (v, max = 2000) => typeof v === 'string' && v.trim() && v.length <= max;
  const slug = (v) => typeof v === 'string' && /^[\w-]{1,40}$/.test(v);
  let lignes;
  if (d.format === 'quiz-eaje' && Array.isArray(d.quiz) && d.quiz.length <= 200) {
    lignes = d.quiz.map((q) => {
      if (!slug(q?.id) || !s(q.titre, 200) || !Array.isArray(q.questions) || !q.questions.length) invalide();
      const questions = q.questions.map((x) => (s(x?.question) && Array.isArray(x.choix) && x.choix.length >= 2 && x.choix.every((c) => s(c)) && Number.isInteger(x.reponse) && x.choix[x.reponse]
        ? { question: x.question, choix: x.choix, reponse: x.reponse, precision: String(x.precision ?? '') } : invalide()));
      return ['quiz', q.id, q.titre, { id: q.id, titre: q.titre, questions }];
    });
  } else if (d.format === 'parcours-eaje' && d.parcours) {
    const c = d.parcours;
    const bon = slug(c.id) && s(c.titre, 200) && Number.isInteger(c.semaines) && c.semaines > 0 && c.semaines <= 52
      && Array.isArray(c.criteres) && c.criteres.length && c.criteres.every((x) => slug(x?.id) && s(x.libelle) && s(x.question))
      && Array.isArray(c.seances) && c.seances.length && c.seances.every((x) => Number.isInteger(x?.semaine) && s(x.titre) && s(x.situation) && s(x.retenir) && s(x.geste)
        && Array.isArray(x.echanges) && x.echanges.every((e) => s(e)) && Array.isArray(x.reactions) && x.reactions.every((r) => s(r?.texte) && s(r.retour)));
    if (!bon) invalide();
    lignes = [['parcours', c.id, c.titre, c]];
  } else if (d.format === 'fiches-eaje' && Array.isArray(d.fiches) && d.fiches.length && d.fiches.length <= 200) {
    lignes = d.fiches.map((f) => (slug(f?.id) && s(f.titre, 200) && s(f.theme, 80) && s(f.texte, 20000)
      ? ['fiche', f.id, f.titre, { id: f.id, titre: f.titre, theme: f.theme, texte: f.texte }] : invalide()));
  } else invalide();
  await db.batch(lignes.map(([type, id, titre, json], i) => db.prepare('INSERT INTO contenus VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(type, id) DO UPDATE SET ordre = ?3, titre = ?4, json = ?5, maj = ?6').bind(type, id, i, titre, JSON.stringify(json), maintenant())));
  return { importes: lignes.length };
}
