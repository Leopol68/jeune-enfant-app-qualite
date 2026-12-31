// Mise en forme des textes saisis (fiches, protocoles).
import { html } from './outils.js';

/** Texte simple d'une fiche : « # » pour un sous-titre, « - » pour une liste, ligne vide entre paragraphes. */
export const mettreEnForme = (t) => t.split(/\n\s*\n/).map((bloc) => {
  const l = bloc.split('\n').map((x) => x.trim()).filter(Boolean), sortie = []; let liste = [];
  const vider = () => { if (liste.length) sortie.push(html`<ul>${liste.map((x) => html`<li>${x}</li>`)}</ul>`); liste = []; };
  for (const x of l) if (x.startsWith('- ')) liste.push(x.slice(2)); else { vider(); sortie.push(x.startsWith('#') ? html`<h3>${x.replace(/^#+\s*/, '')}</h3>` : html`<p>${x}</p>`); }
  vider(); return sortie;
});
