// Calculs de notes, partagés par l'écran et le rapport PDF.
export function progress(audit) {
  const all = audit.grille.axes.flatMap((a) => a.criteres);
  const done = all.filter((c) => audit.reponses[c.id]?.niveau != null).length;
  return { done, total: all.length };
}

export const pourcent = (p) => (p.total ? (100 * p.done) / p.total : 0);

export function axeStats(audit, axe) {
  const notes = axe.criteres.map((c) => audit.reponses[c.id]?.niveau).filter((n) => typeof n === 'number');
  const ne = axe.criteres.filter((c) => audit.reponses[c.id]?.niveau === 'NE').length;
  const moyenne = notes.length ? notes.reduce((a, b) => a + b, 0) / notes.length : null;
  return { moyenne, notes: notes.length, ne, total: axe.criteres.length };
}

// Note sur l'échelle de la grille (max = plus haut niveau, aujourd'hui 4).
export const scaleMax = (audit) => Math.max(...audit.grille.echelle.map((e) => e.valeur));
export const fmtNote = (n) => (n == null ? '–' : n.toFixed(1).replace('.', ','));
// Classe de couleur : arrondi au niveau le plus proche (1-2 orange, 3-4 vert).
export const levelClass = (n) => (n == null ? 'c-none' : `c-${Math.min(4, Math.max(1, Math.round(n)))}`);

export function globalStats(audit) {
  // Seulement les critères de la grille : un critère retiré garde sa réponse mais ne compte plus.
  const notes = audit.grille.axes.flatMap((a) => a.criteres).map((c) => audit.reponses[c.id]?.niveau).filter((n) => typeof n === 'number');
  return { moyenne: notes.length ? notes.reduce((a, b) => a + b, 0) / notes.length : null, notes: notes.length };
}

