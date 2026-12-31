// Pharmacie, couches et responsables de stock. « creche » est toujours fourni par l'appelant, après contrôle.
import { aujourdhui, date, introuvable, lire, maintenant, parmi, refuser, texte, uid } from './outils.js';
import { CHANGE, REFERENTIEL } from './pharmacie.js';
import { plusMois } from './qualite.js';

const JOUR = 86_400_000, ARTICLES_MAX = 100;
export const RAYONS = ['repas', 'pharmacie', 'couches'];
const PROCHE = 30; // jours avant une date limite
const entier = (v, min, max, nom) => (Number.isInteger(v) && v >= min && v <= max ? v : refuser(400, `${nom} invalide`));
const simple = (s) => s.trim().toLocaleLowerCase('fr');
const ecart = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / JOUR);

// ---------- Référentiel de la pharmacie, commun à toutes les crèches ----------
export async function referentiel(db) {
  const r = await db.prepare("SELECT json, maj FROM reglages WHERE cle = 'pharmacie'").first();
  return r ? { ...lire(r.json, REFERENTIEL), maj: r.maj.slice(0, 10) } : { ...REFERENTIEL, maj: null };
}
export async function changerReferentiel(methode, corps, db) {
  if (methode === 'GET') return { referentiel: await referentiel(db) };
  if (methode === 'DELETE') { await db.prepare("DELETE FROM reglages WHERE cle = 'pharmacie'").run(); return { ok: true }; }
  if (methode !== 'PUT') introuvable();
  const liste = (v, max, nom) => (Array.isArray(v) && v.length && v.length <= max ? v : refuser(400, `${nom} : une ligne au moins, ${max} au plus`));
  const j = { titre: texte(corps.titre, 120, 'Titre'), source: texte(corps.source, 600, 'Source'), valide: corps.valide === true, mois: entier(corps.mois, 1, 12, 'Rythme'),
    regles: liste(corps.regles, 20, 'Règles').map((x) => texte(x, 200, 'Règle')), articles: liste(corps.articles, ARTICLES_MAX, 'Contenu').map(validerArticle) };
  if (new Set(j.articles.map((x) => simple(x.nom))).size !== j.articles.length) refuser(400, 'Le même article apparaît deux fois.');
  await db.prepare("INSERT INTO reglages VALUES ('pharmacie', ?1, ?2) ON CONFLICT(cle) DO UPDATE SET json = ?1, maj = ?2").bind(JSON.stringify(j), maintenant()).run();
  return { ok: true };
}
const validerArticle = (x) => ({ nom: texte(x?.nom, 100, 'Article'), minimum: entier(x.minimum ?? 0, 0, 999, 'Minimum') });

// ---------- Responsables ----------
const lireResponsables = async (db, creche) => (await db.prepare('SELECT r.rayon, r.depuis, c.id, c.prenom FROM stock_responsables r JOIN comptes c ON c.id = r.compte_id WHERE r.creche_id = ? AND c.actif = 1').bind(creche).all()).results;
export const estResponsable = async (db, creche, rayon, moi) => Boolean(await db.prepare('SELECT 1 FROM stock_responsables WHERE creche_id = ? AND rayon = ? AND compte_id = ?').bind(creche, rayon, moi.id).first());

/** L'état des trois stocks en un coup d'œil : accueil, écran des stocks et préparation d'un contrôle. */
export async function resume(db, creche, moi) {
  const jour = aujourdhui(), [resp, repas, seuils, ph, co, dernier, ref] = await Promise.all([
    lireResponsables(db, creche),
    db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(quantite > 0 AND MIN(limite, COALESCE(limite_ouvert, limite)) < ?), 0) AS perimes FROM stock WHERE creche_id = ?').bind(jour, creche).first(),
    db.prepare('SELECT COUNT(*) AS n FROM stock_seuils WHERE creche_id = ?').bind(creche).first(),
    lireArticles(db, creche, 'pharmacie'), lireArticles(db, creche, 'couches'), dernierControle(db, creche), referentiel(db),
  ]);
  const etat = (l) => ({ utilise: l.length > 0, perimes: l.reduce((t, a) => t + a.perimes, 0), manques: l.filter((a) => a.manque).length });
  const par = { repas: { utilise: repas.n + seuils.n > 0, perimes: repas.perimes, manques: 0 }, pharmacie: { ...etat(ph), controle: suiviControle(ph, dernier, ref, jour) }, couches: etat(co) };
  return RAYONS.map((id) => { const r = resp.find((x) => x.rayon === id); return { id, ...par[id], responsable: r ? { id: r.id, prenom: r.prenom, depuis: r.depuis } : null, moi: Boolean(moi) && r?.id === moi.id }; });
}

export async function responsables(methode, p, corps, db, creche, moi) {
  const direction = moi.role === 'direction';
  if (methode === 'GET') return { rayons: await resume(db, creche, moi), nomme: direction, personnes: direction ? (await db.prepare('SELECT id, prenom, role FROM comptes WHERE creche_id = ? AND actif = 1 ORDER BY prenom').bind(creche).all()).results : [] };
  if (methode !== 'PUT') introuvable();
  if (!direction) refuser(403, 'C’est la direction qui nomme les responsables.');
  const rayon = parmi(corps.rayon, RAYONS, 'Stock');
  if (!corps.compte) { await db.prepare('DELETE FROM stock_responsables WHERE creche_id = ? AND rayon = ?').bind(creche, rayon).run(); return { ok: true }; }
  const c = await db.prepare('SELECT id FROM comptes WHERE id = ? AND creche_id = ? AND actif = 1').bind(String(corps.compte), creche).first() ?? refuser(400, 'Cette personne n’est pas dans l’équipe.');
  await db.prepare('INSERT INTO stock_responsables VALUES (?1, ?2, ?3, ?4) ON CONFLICT(creche_id, rayon) DO UPDATE SET compte_id = ?3, depuis = ?4').bind(creche, rayon, c.id, aujourdhui()).run();
  return { ok: true };
}

// ---------- Articles ----------
async function lireArticles(db, creche, rayon) {
  const jour = aujourdhui(), il28 = new Date(Date.now() - 28 * JOUR).toISOString();
  const [a, l, m] = await Promise.all([
    db.prepare('SELECT id, nom, minimum FROM articles WHERE creche_id = ? AND rayon = ? AND actif = 1 ORDER BY rowid').bind(creche, rayon).all(),
    db.prepare('SELECT l.id, l.article_id, l.quantite, l.limite FROM articles_lots l JOIN articles a ON a.id = l.article_id WHERE a.creche_id = ? AND a.rayon = ? AND l.quantite > 0 ORDER BY l.limite IS NULL, l.limite, l.cree').bind(creche, rayon).all(),
    db.prepare("SELECT m.article_id, MIN(m.le) AS debut, -SUM(CASE WHEN m.le >= ? AND m.quoi IN ('utilise', 'compte') THEN m.quantite ELSE 0 END) AS sorti FROM articles_mouvements m JOIN articles a ON a.id = m.article_id WHERE a.creche_id = ? AND a.rayon = ? GROUP BY m.article_id").bind(il28, creche, rayon).all(),
  ]);
  return a.results.map((x) => {
    const lots = l.results.filter((y) => y.article_id === x.id).map(({ article_id, ...y }) => ({ ...y, jours: y.limite ? ecart(y.limite, jour) : null }));
    const total = lots.filter((y) => y.jours == null || y.jours >= 0).reduce((t, y) => t + y.quantite, 0); // un article périmé ne compte pas
    // Au rythme des quatre dernières semaines. Avant une semaine de recul, on ne prédit rien.
    const c = m.results.find((y) => y.article_id === x.id), recul = c ? Math.min(28, ecart(jour, c.debut.slice(0, 10))) : 0;
    return { ...x, lots, total, manque: Math.max(0, x.minimum - total), perimes: lots.filter((y) => y.jours < 0 && y.jours != null).length, proche: lots.some((y) => y.jours != null && y.jours >= 0 && y.jours <= PROCHE), autonomie: recul >= 7 && c.sorti > 0 ? Math.floor((total * recul) / c.sorti) : null };
  });
}
const dernierControle = (db, creche) => db.prepare('SELECT le, par FROM pharmacie_controles WHERE creche_id = ? ORDER BY le DESC, cree DESC LIMIT 1').bind(creche).first();
const suiviControle = (articles, dernier, ref, jour) => {
  const prochain = dernier ? plusMois(dernier.le, ref.mois) : null;
  return { dernier: dernier ?? null, prochain, a_faire: articles.length > 0 && (!prochain || prochain <= jour) };
};

/** Sort n unités, la date la plus proche d'abord. Rend les requêtes, sans les lancer. */
function retirer(db, lots, n) {
  const requetes = [];
  for (const l of lots) { if (!n) break; const x = Math.min(n, l.quantite); n -= x; requetes.push(db.prepare('UPDATE articles_lots SET quantite = quantite - ? WHERE id = ?').bind(x, l.id)); }
  if (n) refuser(409, 'Il n’en reste pas autant.');
  return requetes;
}

export async function rayon(methode, p, corps, db, creche, moi, direction) {
  const r = parmi(p[0], ['pharmacie', 'couches'], 'Stock'), [, quoi, id, geste] = p, gere = direction || await estResponsable(db, creche, r, moi);
  const reserver = () => gere || refuser(403, 'Réservé à la direction et à la personne responsable de ce stock.');
  if (methode === 'GET' && !quoi) {
    const articles = await lireArticles(db, creche, r), d = { jour: aujourdhui(), rayon: r, gere, signe: gere && moi.role !== 'admin', articles };
    if (r === 'couches') return { ...d, depart: CHANGE };
    const [ref, c] = await Promise.all([referentiel(db), db.prepare('SELECT id, le, par, constat FROM pharmacie_controles WHERE creche_id = ? ORDER BY le DESC, cree DESC LIMIT 24').bind(creche).all()]);
    const noms = new Set(articles.map((a) => simple(a.nom)));
    return { ...d, referentiel: ref, absents: ref.articles.filter((x) => !noms.has(simple(x.nom))), controle: suiviControle(articles, c.results[0] && { le: c.results[0].le, par: c.results[0].par }, ref, d.jour), controles: c.results.map((x) => ({ ...x, constat: lire(x.constat, {}) })) };
  }
  if (methode === 'GET' && quoi === 'historique') return { mouvements: (await db.prepare('SELECT m.quoi, m.quantite, m.le, m.par, a.nom FROM articles_mouvements m JOIN articles a ON a.id = m.article_id WHERE a.creche_id = ? AND a.rayon = ? ORDER BY m.le DESC, m.rowid DESC LIMIT 300').bind(creche, r).all()).results };
  if (methode === 'POST' && quoi === 'controles' && r === 'pharmacie') {
    if (moi.role === 'admin') refuser(403, 'La vérification appartient à la crèche.'); // Edith accompagne, elle ne contrôle pas
    reserver();
    const [articles, ref] = await Promise.all([lireArticles(db, creche, r), referentiel(db)]);
    if (!articles.length) refuser(409, 'Créez d’abord la liste de la pharmacie.');
    const ok = Array.isArray(corps.regles) ? corps.regles : [];
    const constat = { regles: ref.regles.map((t, i) => ({ texte: t, ok: ok.includes(i) })), manques: articles.filter((a) => a.manque).map((a) => a.nom), perimes: articles.filter((a) => a.perimes).map((a) => a.nom), note: String(corps.note ?? '').trim().slice(0, 500), referentiel: ref.titre };
    await db.prepare('INSERT INTO pharmacie_controles VALUES (?, ?, ?, ?, ?, ?)').bind(uid(), creche, aujourdhui(), moi.prenom, JSON.stringify(constat), maintenant()).run();
    return { prochain: plusMois(aujourdhui(), ref.mois) };
  }
  if (quoi !== 'articles') introuvable();
  const { results: actuels } = await db.prepare('SELECT id, nom FROM articles WHERE creche_id = ? AND rayon = ? AND actif = 1').bind(creche, r).all();
  if (methode === 'POST' && !id) {
    reserver();
    const liste = (Array.isArray(corps.articles) && corps.articles.length && corps.articles.length <= ARTICLES_MAX ? corps.articles : refuser(400, 'Aucun article')).map(validerArticle), noms = new Set(actuels.map((x) => simple(x.nom)));
    for (const x of liste) { if (noms.has(simple(x.nom))) refuser(409, `« ${x.nom} » est déjà dans la liste.`); noms.add(simple(x.nom)); }
    if (noms.size > ARTICLES_MAX) refuser(409, 'La liste est pleine.');
    await db.batch(liste.map((x) => db.prepare('INSERT INTO articles (id, creche_id, rayon, nom, minimum, cree) VALUES (?, ?, ?, ?, ?, ?)').bind(uid(), creche, r, x.nom, x.minimum, maintenant())));
    return { ajoutes: liste.length };
  }
  if (!actuels.some((x) => x.id === id)) introuvable();
  if (methode === 'PATCH') {
    reserver();
    const x = validerArticle(corps); if (actuels.some((y) => y.id !== id && simple(y.nom) === simple(x.nom))) refuser(409, `« ${x.nom} » est déjà dans la liste.`);
    await db.prepare('UPDATE articles SET nom = ?, minimum = ? WHERE id = ?').bind(x.nom, x.minimum, id).run(); return { ok: true };
  }
  if (methode === 'DELETE') { reserver(); await db.prepare('UPDATE articles SET actif = 0 WHERE id = ?').bind(id).run(); return { ok: true }; } // l'historique reste
  if (methode !== 'POST') introuvable();
  const jour = aujourdhui(), { results: lots } = await db.prepare('SELECT id, quantite, limite FROM articles_lots WHERE article_id = ? AND quantite > 0 ORDER BY limite IS NULL, limite, cree').bind(id).all();
  const noter = (q, n) => db.prepare('INSERT INTO articles_mouvements VALUES (?, ?, ?, ?, ?, ?)').bind(uid(), id, q, n, maintenant(), moi.prenom);
  const entrer = (n, limite) => db.prepare('INSERT INTO articles_lots VALUES (?, ?, ?, ?, ?)').bind(uid(), id, n, limite, maintenant());
  if (geste === 'entree') {
    const n = entier(corps.quantite, 1, 999, 'Quantité'), limite = corps.limite ? date(corps.limite, 'Date limite') : null;
    if (limite && limite < jour) refuser(400, 'Cette date est déjà passée. Ne rangez pas cet article.');
    await db.batch([entrer(n, limite), noter('entree', n)]); return { ok: true };
  }
  if (geste === 'sortie') {
    const n = entier(corps.quantite ?? 1, 1, 999, 'Quantité'), bons = lots.filter((l) => !l.limite || l.limite >= jour);
    await db.batch([...retirer(db, bons, n), noter('utilise', -n)]); return { ok: true };
  }
  if (geste === 'jeter') {
    const l = lots.find((x) => x.id === corps.lot) ?? introuvable(), n = entier(corps.quantite ?? l.quantite, 1, l.quantite, 'Quantité');
    await db.batch([...retirer(db, [l], n), noter('jete', -n)]); return { ok: true };
  }
  if (geste === 'compter') {
    const n = entier(corps.quantite, 0, 9999, 'Quantité'), bons = lots.filter((l) => !l.limite || l.limite >= jour), d = n - bons.reduce((t, l) => t + l.quantite, 0);
    if (d) await db.batch([...(d > 0 ? [entrer(d, null)] : retirer(db, bons, -d)), noter('compte', d)]);
    return { ecart: d };
  }
  introuvable();
}
