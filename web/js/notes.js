// Calculs de notes, partagés par l'écran et le rapport PDF.
import { actifs } from './grille.js';

export const NON_VU = 'NE';
export const LIBELLE_NON_VU = 'Non observé pendant la visite';

export const niveau = (audit, c) => audit.reponses[c.id]?.niveau ?? null;
const estNote = (n) => typeof n === 'number';

export function avancement(audit, criteres = actifs(audit)) {
  return { fait: criteres.filter((c) => niveau(audit, c) != null).length, total: criteres.length };
}

export function moyenne(audit, criteres = actifs(audit)) {
  const notes = criteres.map((c) => niveau(audit, c)).filter(estNote);
  return notes.length ? notes.reduce((a, b) => a + b, 0) / notes.length : null;
}

// Les axes qui ont au moins un critère, avec leur moyenne.
export const parAxe = (audit, axes) => axes.map((axe) => {
  const criteres = actifs(audit).filter((c) => c.axe === axe.id);
  return { axe, criteres, moyenne: moyenne(audit, criteres) };
}).filter((x) => x.criteres.length);

// Notes 1 puis 2 ; à note égale, la sécurité et la santé (axe 6) passent devant.
export const priorites = (audit) => actifs(audit).filter((c) => estNote(niveau(audit, c)) && niveau(audit, c) <= 2)
  .sort((a, b) => niveau(audit, a) - niveau(audit, b) || (b.axe === 'A6') - (a.axe === 'A6'));
export const pointsForts = (audit) => actifs(audit).filter((c) => niveau(audit, c) === 4);

export const fmtNote = (n) => (n == null ? '–' : n.toFixed(1).replace('.', ','));
export const palier = (n) => (n == null ? 'none' : Math.min(4, Math.max(1, Math.round(n)))); // 1-2 orange, 3-4 vert
