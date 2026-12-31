// « Ma grille » est la bibliothèque complète. Un audit ne contient que les critères choisis, copiés : la modifier ne le change pas.
import { db } from './db.js';

export const MAX_TEXTE = 300;

let structure;
// Moments de visite, axes du rapport et échelle : communs à toute l'application, donc jamais recopiés dans les audits.
export const loadStructure = async () => (structure ||= await (await fetch('data/grille-v2.json')).json());
export const loadGrille = async () => (await db.getSetting('grille')) ?? structuredClone((await loadStructure()).criteres);
export const saveGrille = (criteres) => db.setSetting('grille', criteres);

// Numéro unique sur l'appareil : une note reste liée à son critère, même si la grille change.
export async function nouveauNumero(criteres) {
  const n = Math.max(await db.getSetting('dernierNumero') || 0, ...(await loadStructure()).criteres.map((c) => +c.id), ...criteres.map((c) => +c.id)) + 1;
  await db.setSetting('dernierNumero', n);
  return String(n);
}

export const actifs = (audit) => audit.criteres.filter((c) => !c.retire);
export const classe = (c) => !!(c.moment && c.axe);

// Coche ou décoche un critère dans un audit. Décoché, il garde sa note et ses photos, qui reviennent s'il est recoché.
export function choisir(audit, c, oui) {
  const present = audit.criteres.find((x) => x.id === c.id);
  if (oui && present) delete present.retire;
  else if (oui) { const { essentiel, ...copie } = c; audit.criteres.push(copie); }
  else if (present) present.retire = true;
}
export function ranger(audit, grille) {
  const rang = new Map(grille.map((c, i) => [c.id, i]));
  audit.criteres.sort((a, b) => (rang.get(a.id) ?? 1e6 + +a.id) - (rang.get(b.id) ?? 1e6 + +b.id));
}
// Tout ce qu'on peut cocher : la grille classée, plus les critères propres à cet audit, dans leur version de l'audit.
export function proposables(audit, grille) {
  const propres = new Map(audit.criteres.map((c) => [c.id, c])), connus = new Set(grille.map((c) => c.id));
  return [...grille.filter((c) => classe(c) || propres.has(c.id)).map((c) => (propres.has(c.id) ? { ...propres.get(c.id), essentiel: c.essentiel } : c)), ...audit.criteres.filter((c) => !connus.has(c.id))];
}

export function rechercher(criteres, texte) {
  const mots = normaliser(texte).split(/\s+/).filter(Boolean);
  return mots.length ? criteres.filter((c) => { const t = normaliser(`${c.libelle} ${c.repere}`); return mots.every((m) => t.includes(m)); }) : criteres;
}

// Un critère par ligne, collé d'un tableur ou d'un document : « critère », puis « ce qui s'observe » après une tabulation ou « | ».
export const lireLignes = (texte) => texte.split('\n').map((l) => {
  const [libelle, ...reste] = l.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, '').split(/\t|\|/).map((x) => x.trim());
  return { libelle: libelle.slice(0, MAX_TEXTE), repere: reste.filter(Boolean).join(' ; ').slice(0, MAX_TEXTE) };
}).filter((c) => c.libelle);

// ---------- Doublons ----------
const VIDES = new Set(['enfant', 'enfants', 'avec', 'dans', 'pour', 'sont', 'leur', 'leurs', 'chaque', 'tous', 'toutes', 'professionnel', 'professionnels', 'equipe', 'aucun', 'aucune', 'plus', 'etre', 'fait', 'parents', 'jour', 'jours']);
const normaliser = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const racines = (s) => new Set((normaliser(s).match(/[a-z]{4,}/g) || []).filter((m) => !VIDES.has(m)).map((m) => m.slice(0, 5)));

export const identique = (criteres, libelle, sauf) => criteres.find((c) => c !== sauf && normaliser(c.libelle).trim() === normaliser(libelle).trim());

// Critères qui parlent sans doute de la même chose : au moins la moitié des mots importants en commun.
export function proches(criteres, libelle, sauf) {
  const a = racines(libelle);
  if (!a.size) return [];
  return criteres.filter((c) => c !== sauf).map((c) => {
    const b = racines(`${c.libelle} ${c.repere}`);
    return { c, part: [...a].filter((m) => b.has(m)).length / a.size };
  }).filter((x) => x.part >= 0.5).sort((x, y) => y.part - x.part).slice(0, 3).map((x) => x.c);
}

// Paires de critères aux intitulés très voisins, à comparer. Renvoie les identifiants, chaque critère à côté de son voisin.
export function voisins(criteres) {
  const r = criteres.map((c) => ({ c, m: racines(c.libelle) })), vus = new Set();
  r.forEach((a, i) => r.slice(i + 1).forEach((b) => {
    const communs = [...a.m].filter((m) => b.m.has(m)).length;
    if (communs >= 2 && communs / Math.min(a.m.size, b.m.size) >= 0.6) { vus.add(a.c.id); vus.add(b.c.id); }
  }));
  return vus;
}
