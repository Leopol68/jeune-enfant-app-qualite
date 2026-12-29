// Liste personnelle de critères : la consultante la compose, puis y choisit les critères du socle et des audits.
import { db } from './db.js';
import { h, uid } from './util.js';
import { MAX_TEXTE } from './grille.js';

const normaliser = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, "'").toLowerCase().trim();
const memeTexte = (a, b) => normaliser(a) === normaliser(b);

// Liste de départ : critères reformulés à partir du référentiel national 2025. Une liste vidée reste vide.
export const listeDepart = async () => (await (await fetch('data/liste-criteres-v1.json')).json()).criteres;
export const loadListe = async () => (await db.getSetting('listeCriteres')) ?? listeDepart();
export const saveListe = (liste) => db.setSetting('listeCriteres', liste);

export function rechercher(liste, texte, axeId) {
  const mots = normaliser(texte).split(/\s+/).filter(Boolean);
  return liste.filter((c) => (!axeId || c.axeId === axeId)
    && mots.every((m) => normaliser(`${c.libelle} ${c.indicateurs}`).includes(m)));
}

// Un critère retiré compte aussi : il se remet depuis « Critères retirés », avec sa note.
export const dejaDans = (grille, c) => [...grille.axes.flatMap((a) => a.criteres), ...(grille.retires || []).map((r) => r.critere)]
  .some((x) => x.listeId === c.id || memeTexte(x.libelle, c.libelle));

export const existe = (liste, libelle, sauf) => liste.some((c) => c !== sauf && memeTexte(c.libelle, libelle));

// Ajoute les critères absents de la liste ; renvoie le nombre ajouté.
export function ajouterALaListe(liste, nouveaux) {
  let n = 0;
  for (const c of nouveaux) {
    if (existe(liste, c.libelle)) continue;
    liste.push({ id: uid(), axeId: c.axeId, libelle: c.libelle, indicateurs: c.indicateurs, source: c.source });
    n += 1;
  }
  return n;
}

// Un critère par ligne, indicateur facultatif après « | ».
export function lireLignes(texte, axeId) {
  return texte.split('\n').map((l) => {
    const [libelle, ...reste] = l.split('|');
    return { axeId, libelle: libelle.trim().slice(0, MAX_TEXTE), indicateurs: reste.join('|').trim().slice(0, MAX_TEXTE) };
  }).filter((c) => c.libelle);
}

export function validerListe(data) {
  const ok = data?.format === 'criteres-eaje' && Array.isArray(data.criteres) && data.criteres.length
    && data.criteres.every((c) => typeof c?.axeId === 'string' && typeof c.libelle === 'string' && c.libelle.trim() && typeof (c.indicateurs ?? '') === 'string');
  if (!ok) throw new Error("Ce fichier n'est pas une liste de critères valide.");
  return data.criteres.map((c) => ({ axeId: c.axeId, libelle: c.libelle.trim().slice(0, MAX_TEXTE), indicateurs: (c.indicateurs ?? '').trim().slice(0, MAX_TEXTE), source: typeof c.source === 'string' ? c.source.slice(0, 200) : undefined }));
}

export const selectAxe = (axes, valeur, props = {}, tous = false) => h('select', props,
  tous ? h('option', { value: '', text: 'Tous les axes', selected: !valeur }) : null,
  axes.map((a) => h('option', { value: a.id, text: `${a.numero}. ${a.titre}`, selected: a.id === valeur })));

// Fenêtre de choix : renvoie les critères cochés par onChoix.
export function choisirCriteres({ liste, grille, axe, places, onChoix }) {
  const coches = new Set();
  const dispo = liste.filter((c) => !dejaDans(grille, c));
  const recherche = h('input', { type: 'search', placeholder: 'Rechercher un mot', 'aria-label': 'Rechercher', oninput: () => peindre() });
  const filtre = selectAxe(grille.axes, dispo.some((c) => c.axeId === axe.id) ? axe.id : '', { 'aria-label': 'Axe', onchange: () => peindre() }, true);
  const lignes = h('div', { class: 'choix-liste' });
  const valider = h('button', { type: 'button', class: 'primary', onclick: () => { fermer(); onChoix(liste.filter((c) => coches.has(c))); } });
  const compter = () => {
    valider.textContent = coches.size ? `Ajouter (${coches.size})` : 'Ajouter';
    valider.disabled = !coches.size || coches.size > places;
    trop.hidden = coches.size <= places;
  };
  const trop = h('p', { class: 'error small', text: `Il reste ${places} place(s) dans cet axe.` });
  const peindre = () => {
    const vus = rechercher(dispo, recherche.value, filtre.value);
    lignes.replaceChildren(...(vus.length ? vus.map((c) => h('label', { class: 'choix' },
      h('input', { type: 'checkbox', checked: coches.has(c), onchange: (e) => { if (e.target.checked) coches.add(c); else coches.delete(c); compter(); } }),
      h('span', {}, h('strong', { text: c.libelle }), c.indicateurs ? h('span', { class: 'muted small', text: c.indicateurs }) : null)))
      : [h('p', { class: 'muted', text: !liste.length ? 'Votre liste est vide. Ajoutez-y d’abord des critères avec « Gérer ma liste ».' : !dispo.length ? 'Tous les critères de votre liste sont déjà utilisés ou retirés ici.' : 'Aucun critère ne correspond.' })]));
  };
  const fermer = () => { overlay.remove(); window.removeEventListener('hashchange', fermer); };
  const overlay = h('div', { class: 'overlay', onclick: (e) => { if (e.target === overlay) fermer(); } },
    h('div', { class: 'viewer choix-fenetre', role: 'dialog', 'aria-label': 'Choisir des critères' },
      h('h2', { text: `Ajouter à l’axe ${axe.numero}. ${axe.titre}` }),
      h('div', { class: 'row' }, h('label', {}, recherche), h('label', {}, filtre)),
      lignes, trop,
      h('div', { class: 'row-actions' }, valider,
        h('button', { type: 'button', text: 'Annuler', onclick: fermer }),
        h('a', { class: 'button', href: '#/liste', text: 'Gérer ma liste' }))));
  window.addEventListener('hashchange', fermer);
  peindre();
  compter();
  document.body.append(overlay);
}
