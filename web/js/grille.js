// Grille de critères : un socle commun (réglable sur l'iPad), copié dans chaque audit puis adapté à la crèche.
import { db } from './db.js';

const GRILLE_URL = 'data/grille-cnaf-v1.json';
export const MAX_CRITERES = 50; // par axe, limite du service IA
export const MAX_TEXTE = 300;

export const axesActifs = (grille) => grille.axes.filter((a) => a.criteres.length);

const grilleOrigine = async () => (await fetch(GRILLE_URL)).json();
export const loadSocle = async () => (await db.getSetting('socle')) || grilleOrigine();
export const saveSocle = (socle) => db.setSetting('socle', socle);
export const resetSocle = () => db.setSetting('socle', null);

// Grille d'un nouvel audit tirée du socle : tout y est « socle », sans historique de modification.
export function depuisSocle(socle) {
  const { retires, ...g } = structuredClone(socle);
  g.axes.forEach((a) => a.criteres.forEach((c) => { delete c.ajoute; delete c.origine; }));
  return g;
}

export function ecarts(grille) {
  const tous = grille.axes.flatMap((a) => a.criteres);
  return {
    ajoutes: tous.filter((c) => c.ajoute).length,
    modifies: tous.filter((c) => c.origine).length,
    retires: (grille.retires || []).filter((r) => !r.critere.ajoute).length,
  };
}

const retiresDe = (grille, axe) => (grille.retires || []).filter((r) => r.axeId === axe.id);

// Un numéro retiré n'est jamais réattribué : ses notes et photos restent liées à lui.
export function ajouterCritere(grille, axe, { id: listeId, libelle, indicateurs }) {
  const nums = [...axe.criteres, ...retiresDe(grille, axe).map((r) => r.critere)].map((c) => Number(c.id.split('.').pop()) || 0);
  axe.criteres.push({ id: `${axe.id}.${Math.max(0, ...nums) + 1}`, libelle, indicateurs, ajoute: true, listeId });
}

export function modifierCritere(c, champ, valeur) {
  if (!c.ajoute) c.origine ||= { libelle: c.libelle, indicateurs: c.indicateurs };
  c[champ] = valeur;
  if (c.origine && c.origine.libelle === c.libelle && c.origine.indicateurs === c.indicateurs) delete c.origine;
}

export function retirerCritere(grille, axe, critere) {
  const index = axe.criteres.indexOf(critere);
  axe.criteres.splice(index, 1);
  (grille.retires ||= []).push({ axeId: axe.id, index, critere });
}

export function remettreCritere(grille, retrait) {
  grille.retires.splice(grille.retires.indexOf(retrait), 1);
  grille.axes.find((a) => a.id === retrait.axeId).criteres.splice(retrait.index, 0, retrait.critere);
}

export function ajouterAxe(grille, titre) {
  const numero = Math.max(0, ...grille.axes.map((a) => a.numero)) + 1;
  grille.axes.push({ id: `A${numero}`, numero, titre, criteres: [] });
}

export function validerSocle(data) {
  const g = data?.socle;
  const texte = (v) => typeof v === 'string' && v.trim();
  const critere = (c) => texte(c?.id) && texte(c.libelle) && typeof c.indicateurs === 'string';
  const ids = Array.isArray(g?.axes) ? g.axes.flatMap((a) => (a?.criteres || []).map((c) => c?.id)) : [];
  const ok = data?.format === 'socle-eaje' && ids.length && new Set(ids).size === ids.length
    && g.axes.every((a) => texte(a.id) && texte(a.titre) && Array.isArray(a.criteres) && a.criteres.every(critere))
    && Array.isArray(g.echelle) && g.echelle.length && Array.isArray(g.fiche_etablissement)
    && (g.retires || []).every((r) => critere(r.critere) && g.axes.some((a) => a.id === r.axeId));
  if (!ok) throw new Error("Ce fichier n'est pas un socle de critères valide.");
  return g;
}
