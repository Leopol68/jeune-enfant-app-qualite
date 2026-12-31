// Une seule liste de critères : « Ma grille ». Chaque audit en part, puis s'adapte à la crèche sans la modifier.
import { db } from './db.js';

export const MAX_TEXTE = 300;
const MAX_PAR_AXE = 50; // limite du service IA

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
export const placeDansAxe = (criteres, axe, sauf) => criteres.filter((c) => c.axe === axe && c !== sauf && !c.retire).length < MAX_PAR_AXE;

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
