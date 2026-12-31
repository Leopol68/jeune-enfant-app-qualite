// Registres d'hygiène d'une crèche : stocks et désinfection. « creche » est toujours fourni par l'appelant, après contrôle.
import { estResponsable, rayon, responsables } from './fournitures.js';
import { aujourdhui, date, introuvable, maintenant, parmi, refuser, texte, uid } from './outils.js';

const JOUR = 86_400_000;
const facultatif = (v, max) => String(v ?? '').trim().slice(0, max);
const entier = (v, min, max, nom) => (Number.isInteger(v) && v >= min && v <= max ? v : refuser(400, `${nom} invalide`));
const plusJours = (j, n) => new Date(Date.parse(j) + n * JOUR).toISOString().slice(0, 10);
const reserve = (gere) => gere || refuser(403, 'Réservé à la direction.');

// ---------- Stocks ----------
export function limiteReelle(p) { return p.limite_ouvert && p.limite_ouvert < p.limite ? p.limite_ouvert : p.limite; }

export async function stock(methode, p, corps, db, creche, moi, gere) {
  const route = `${methode} ${p[0] ?? ''}`;
  if (p[0] === 'responsables') return responsables(methode, p.slice(1), corps, db, creche, moi);
  if (p[0] === 'rayon') return rayon(methode, p.slice(1), corps, db, creche, moi, gere);
  gere ||= await estResponsable(db, creche, 'repas', moi); // la personne responsable règle aussi les minimums
  if (route === 'GET ') {
    const [s, m, c] = await Promise.all([
      db.prepare('SELECT * FROM stock WHERE creche_id = ? AND quantite > 0').bind(creche).all(),
      db.prepare('SELECT produit, minimum FROM stock_seuils WHERE creche_id = ?').bind(creche).all(),
      // Tout ce que la crèche a déjà reçu, même épuisé, avec les informations de la dernière réception.
      db.prepare('SELECT produit, marque, fournisseur, type_date, emplacement, MAX(recu_le) AS recu_le FROM stock WHERE creche_id = ? GROUP BY LOWER(produit) ORDER BY MAX(recu_le) DESC LIMIT 500').bind(creche).all(),
    ]);
    const jour = aujourdhui();
    const produits = s.results.map(({ creche_id, ...x }) => ({ ...x, limite_reelle: limiteReelle(x), jours: Math.round((Date.parse(limiteReelle(x)) - Date.parse(jour)) / JOUR) }))
      .sort((a, b) => a.jours - b.jours || a.produit.localeCompare(b.produit, 'fr'));
    // Un produit périmé ne compte pas comme disponible.
    const seuils = m.results.map((x) => {
      const memes = produits.filter((y) => y.produit.toLowerCase() === x.produit.toLowerCase());
      const reste = memes.filter((y) => y.jours >= 0).reduce((t, y) => t + y.quantite, 0);
      return { ...x, reste, manque: Math.max(0, x.minimum - reste) };
    });
    return { jour, gere, produits, seuils, connus: c.results.map(({ recu_le, ...x }) => x).sort((a, b) => a.produit.localeCompare(b.produit, 'fr')) };
  }
  if (route === 'GET historique') {
    const { results } = await db.prepare(`SELECT x.quantite, x.motif, x.le, x.par, s.produit, s.marque, s.fournisseur, s.lot, s.type_date, s.limite, s.recu_le
      FROM stock_sorties x JOIN stock s ON s.id = x.stock_id WHERE x.creche_id = ? ORDER BY x.le DESC LIMIT 300`).bind(creche).all();
    return { sorties: results };
  }
  if (route === 'POST ') {
    const liste = Array.isArray(corps.produits) && corps.produits.length && corps.produits.length <= 40 ? corps.produits : refuser(400, 'Aucun produit à enregistrer');
    const lignes = liste.map((x) => {
      const temperature = x.temperature == null || x.temperature === '' ? null : Number(x.temperature);
      if (temperature != null && !(temperature >= -40 && temperature <= 60)) refuser(400, 'Température invalide');
      return db.prepare('INSERT INTO stock (id, creche_id, produit, marque, fournisseur, lot, type_date, limite, quantite, emplacement, temperature, recu_le, recu_par) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(uid(), creche, texte(x.produit, 100, 'Nom du produit'), facultatif(x.marque, 80), facultatif(x.fournisseur, 80), facultatif(x.lot, 60),
          parmi(x.type_date, ['DLC', 'DDM'], 'Type de date'), date(x.limite, 'Date limite'), entier(x.quantite, 1, 999, 'Quantité'),
          parmi(x.emplacement, ['frigo', 'congelateur', 'reserve'], 'Emplacement'), temperature, maintenant(), moi.prenom);
    });
    await db.batch(lignes);
    return { ajoutes: lignes.length };
  }
  if (route === 'PUT seuil') {
    gere || refuser(403, 'Réservé à la direction et à la personne responsable de ce stock.');
    const produit = texte(corps.produit, 100, 'Produit'), minimum = entier(corps.minimum, 0, 999, 'Minimum');
    if (minimum) await db.prepare('INSERT INTO stock_seuils VALUES (?1, ?2, ?3) ON CONFLICT DO UPDATE SET minimum = ?3').bind(creche, produit, minimum).run();
    else await db.prepare('DELETE FROM stock_seuils WHERE creche_id = ? AND produit = ?').bind(creche, produit).run();
    return { ok: true };
  }
  if (methode === 'POST' && p[1]) {
    const s = await db.prepare('SELECT * FROM stock WHERE id = ? AND creche_id = ?').bind(p[0], creche).first() ?? introuvable();
    if (p[1] === 'ouvrir') {
      const jours = entier(corps.jours, 0, 90, 'Durée après ouverture'), jour = aujourdhui();
      if (s.type_date === 'DLC' && s.limite < jour) refuser(409, 'La date limite est dépassée : ce produit doit être jeté.');
      if (s.ouvert_le) refuser(409, 'Ce produit est déjà noté comme ouvert.');
      const ouvert = db.prepare('UPDATE stock SET ouvert_le = ?, limite_ouvert = ?, quantite = 1 WHERE id = ?').bind(jour, plusJours(jour, jours), s.id);
      // On n'ouvre qu'une unité : le reste du lot garde sa date d'origine.
      await db.batch(s.quantite > 1 ? [ouvert, db.prepare(`INSERT INTO stock (id, creche_id, produit, marque, fournisseur, lot, type_date, limite, quantite, emplacement, temperature, recu_le, recu_par)
        SELECT ?, creche_id, produit, marque, fournisseur, lot, type_date, limite, ?, emplacement, temperature, recu_le, recu_par FROM stock WHERE id = ?`).bind(uid(), s.quantite - 1, s.id)] : [ouvert]);
      return { ok: true };
    }
    if (p[1] === 'sortir') {
      const motif = parmi(corps.motif, ['utilise', 'jete'], 'Motif'), n = entier(corps.quantite ?? 1, 1, 999, 'Quantité');
      const depasse = (s.type_date === 'DLC' && s.limite < aujourdhui()) || (s.limite_ouvert && s.limite_ouvert < aujourdhui());
      if (motif === 'utilise' && depasse) refuser(409, 'La date limite est dépassée : ce produit doit être jeté.');
      const r = await db.prepare('UPDATE stock SET quantite = quantite - ? WHERE id = ? AND quantite >= ?').bind(n, s.id, n).run();
      if (!r.meta.changes) refuser(409, 'Il n’en reste pas autant.');
      await db.prepare('INSERT INTO stock_sorties VALUES (?, ?, ?, ?, ?, ?, ?)').bind(uid(), creche, s.id, n, motif, maintenant(), moi.prenom).run();
      return { ok: true };
    }
  }
  introuvable();
}

export function verifierImages(images) {
  if (!Array.isArray(images) || !images.length || images.length > 4) refuser(400, 'Envoyez une à quatre photos.');
  return images.map((i) => /^data:image\/jpeg;base64,([A-Za-z0-9+/=]{100,2000000})$/.exec(i)?.[1] ?? refuser(400, 'Photo illisible'));
}

// ---------- Désinfection ----------
const lundi = (jour) => plusJours(jour, -((new Date(jour).getUTCDay() + 6) % 7));
const debutPeriode = { jour: (j) => j, semaine: lundi, mois: (j) => j.slice(0, 8) + '01' };

export async function hygiene(methode, p, corps, db, creche, moi, gere) {
  const route = `${methode} ${p[0] ?? ''}`, jour = aujourdhui();
  if (route === 'GET ') {
    const [t, f] = await Promise.all([
      db.prepare('SELECT id, zone, nom, consigne, releve, frequence, fois FROM taches WHERE creche_id = ? AND actif = 1 ORDER BY cree').bind(creche).all(),
      db.prepare('SELECT id, tache_id, jour, le, par, compte_id, remarque FROM passages WHERE creche_id = ? AND jour >= ? ORDER BY le').bind(creche, [lundi(jour), jour.slice(0, 8) + '01'].sort()[0]).all(),
    ]);
    return { jour, gere, taches: t.results.map((x) => ({
      ...x, passages: f.results.filter((y) => y.tache_id === x.id && y.jour >= debutPeriode[x.frequence](jour))
        .map(({ compte_id, tache_id, ...y }) => ({ ...y, amoi: compte_id === moi.id && y.jour === jour })),
    })) };
  }
  if (route === 'GET registre') {
    const du = date(p[1], 'Date de début'), au = date(p[2], 'Date de fin');
    if (Date.parse(au) - Date.parse(du) > 100 * JOUR) refuser(400, 'Choisissez une période de trois mois au plus.');
    const { results } = await db.prepare(`SELECT f.jour, f.le, f.par, f.remarque, t.zone, t.nom FROM passages f JOIN taches t ON t.id = f.tache_id
      WHERE f.creche_id = ? AND f.jour BETWEEN ? AND ? ORDER BY f.le DESC`).bind(creche, du, au).all();
    return { passages: results };
  }
  if (route === 'POST taches') {
    reserve(gere);
    const liste = Array.isArray(corps.taches) && corps.taches.length && corps.taches.length <= 60 ? corps.taches : refuser(400, 'Aucune tâche');
    await db.batch(liste.map((x) => db.prepare('INSERT INTO taches (id, creche_id, zone, nom, consigne, releve, frequence, fois, cree) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(uid(), creche, texte(x.zone, 60, 'Zone'), texte(x.nom, 120, 'Tâche'), facultatif(x.consigne, 400), facultatif(x.releve, 60), parmi(x.frequence, ['jour', 'semaine', 'mois'], 'Fréquence'), entier(x.fois ?? 1, 1, 8, 'Nombre de fois'), maintenant())));
    return { ok: true };
  }
  if (route === 'DELETE taches' && p[1]) {
    reserve(gere);
    // La tâche disparaît de la liste, son historique reste.
    const r = await db.prepare('UPDATE taches SET actif = 0 WHERE id = ? AND creche_id = ?').bind(p[1], creche).run();
    return r.meta.changes ? { ok: true } : introuvable();
  }
  if (route === 'POST passages') {
    const t = await db.prepare('SELECT id, releve FROM taches WHERE id = ? AND creche_id = ? AND actif = 1').bind(String(corps.tache ?? ''), creche).first() ?? introuvable();
    if (t.releve && !facultatif(corps.remarque, 300)) refuser(400, `À noter avant de signer : ${t.releve}`);
    await db.prepare('INSERT INTO passages VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(uid(), creche, t.id, jour, maintenant(), moi.prenom, moi.id, facultatif(corps.remarque, 300)).run();
    return { ok: true };
  }
  if (route === 'DELETE passages' && p[1]) {
    const r = await db.prepare('DELETE FROM passages WHERE id = ? AND creche_id = ? AND compte_id = ? AND jour = ?').bind(p[1], creche, moi.id, jour).run();
    return r.meta.changes ? { ok: true } : refuser(403, 'On ne peut annuler que sa propre signature, le jour même.');
  }
  introuvable();
}
