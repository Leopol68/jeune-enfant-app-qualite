// Outils communs aux écrans : HTML sûr, appels au serveur, navigation, fenêtres, mascotte.
class Sur { constructor(s) { this.s = s; } }
const echapper = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const morceau = (v) => (v instanceof Sur ? v.s : Array.isArray(v) ? v.map(morceau).join('') : v == null || v === false ? '' : echapper(v));
/** Tout ce qui est inséré est échappé, sauf un autre html`…`. */
export const html = (t, ...v) => new Sur(t.reduce((s, x, i) => s + morceau(v[i - 1]) + x));

const TRACES = {
  maison: '<path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z"/>',
  stock: '<path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z"/><path d="M4 8.5 12 13l8-4.5M12 13v7"/>',
  propre: '<path d="M9 10h6l1.4 9.2a.8.8 0 0 1-.8.8H8.4a.8.8 0 0 1-.8-.8zM10 10V7h4v3M10 7V4.5h6.5M19 4v.01M20.5 6.5v.01"/>',
  quiz: '<path d="M5 5h14v11h-7l-4 3.5V16H5z"/><path d="M10 9.2c.2-1 1-1.6 2-1.6 1.2 0 2.1.7 2.1 1.7 0 1.4-2.1 1.5-2.1 2.7M12 13.8v.01"/>',
  fiche: '<path d="M12 6.5C10 5 7 4.8 4 5.500v13c3-.7 6-.5 8 1 2-1.500 5-1.700 8-1v-13c-3-.7-6-.5-8 1zM12 6.5v13"/>', question: '<path d="M4 6h16v10.500H11L7 20v-3.500H4z"/>',
  equipe: '<circle cx="9" cy="8.500" r="3"/><path d="M3.500 19c.3-3.300 2.500-5 5.500-5s5.200 1.7 5.500 5M15.500 5.800a2.800 2.800 0 0 1 0 5.400M17 14.300c2 .5 3.300 2.1 3.500 4.700"/>',
  photo: '<path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.300"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', croix: '<path d="M6 6l12 12M18 6 6 18"/>', ok: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  retour: '<path d="M14.500 5.500 8 12l6.500 6.500"/>', suite: '<path d="M9.500 5.500 16 12l-6.500 6.500"/>',
  sortir: '<path d="M14 4H5v16h9M10 12h10M16.500 8.500 20 12l-3.500 3.500"/>', cle: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l2.500 2.500"/>',
  dossier: '<path d="M4 6h6l2 2.500h8V19H4z"/>', audit: '<path d="M6 4h12v16H6zM9 8.500h6M9 12h6M9 15.500h3.500"/>', alerte: '<path d="M12 4.500 21 19.500H3zM12 10v4.500M12 17v.01"/>',
  frigo: '<path d="M7 3.500h10v17H7zM7 10h10M9.500 6v2M9.500 12.500v3"/>', reglage: '<circle cx="12" cy="12" r="3"/><path d="M12 4v3M12 17v3M4 12h3M17 12h3M6.300 6.300l2.200 2.200M15.500 15.500l2.200 2.200M17.700 6.300l-2.200 2.200M8.500 15.500l-2.200 2.200"/>',
  drapeau: '<path d="M6 21V4M6 5h12l-2.500 4L18 13H6"/>', calendrier: '<path d="M5 6h14v13H5zM5 10h14M9 4v4M15 4v4"/>', famille: '<circle cx="8" cy="8" r="3"/><circle cx="17" cy="12" r="2.200"/><path d="M2.500 19c.3-3.500 2.300-5.500 5.500-5.500 2.500 0 4.200 1.200 5 3.300M13 19.500c.2-2.300 1.600-3.700 4-3.700s3.800 1.400 4 3.700"/>',
  imprimer: '<path d="M7 9V4h10v5M7 16H4V9h16v7h-3M7 13.500h10V20H7z"/>', chercher: '<circle cx="11" cy="11" r="6"/><path d="m15.500 15.500 4.500 4.500"/>',
};
export const ico = (n) => new Sur(`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${TRACES[n]}</svg>`);

// ---------- Serveur ----------
export async function api(methode, chemin, corps) {
  let statut, r;
  if (window.demoApi) ({ statut, corps: r } = await window.demoApi(methode, chemin, corps));
  else {
    let rep;
    try {
      rep = await fetch('/api/' + chemin, { method: methode, headers: methode === 'GET' ? {} : { 'Content-Type': 'application/json' }, body: methode === 'GET' ? undefined : JSON.stringify(corps ?? {}), credentials: 'same-origin' });
    } catch { throw new Error('Pas de connexion internet. Rien n’a été enregistré, réessayez.'); }
    statut = rep.status; r = await rep.json().catch(() => ({}));
  }
  if (statut === 401 && !/^(entrer|connexion|initialiser)$/.test(chemin) && etat.moi?.compte) { etat.moi = null; aller('entree'); }
  if (statut !== 200) throw Object.assign(new Error(r.erreur || 'Une erreur est survenue. Réessayez.'), { statut });
  return r;
}
export const etat = { moi: null };
/** Démo : pas de comptes, on change d'espace avec les boutons du haut. */
export const sansComptes = () => Boolean(window.demoApi);
/** Démo affichée dans un cadre : ni adresse, ni impression, ni outil d'audit. */
export const encadree = () => sansComptes() && !window.demoSite;

// ---------- Navigation ----------
let surRoute = () => {}, courante = 'accueil';
export const route = () => courante.split('.');
export function aller(r, { remplacer } = {}) {
  if (encadree()) { courante = r; surRoute(); return; }
  if (location.hash.slice(1) === r) { courante = r; surRoute(); } else if (remplacer) { location.replace('#' + r); } else location.hash = r;
}
export function ecouterRoutes(f) {
  surRoute = f;
  const lire = () => { courante = decodeURIComponent(location.hash.slice(1).replace(/^\//, '')) || 'accueil'; };
  if (!encadree()) { lire(); addEventListener('hashchange', () => { lire(); f(); }); }
}

// ---------- Écrans et actions ----------
let nettoyages = [];
export const quitter = (f) => nettoyages.push(f);
export const nettoyer = () => { nettoyages.forEach((f) => f()); nettoyages = []; };
/** Affiche un écran. data-a="nom" sur un bouton et data-f="nom" sur un formulaire appellent actions.nom, cherchée d'écran en écran vers le haut. */
export function afficher(cible, contenu, a) {
  cible.innerHTML = morceau(contenu);
  if (a) cible.actions = a;
  habiller(cible);
}
const action = (el, nom) => { for (let x = el; x; x = x.parentElement) if (x.actions?.[nom]) return x.actions[nom]; };
async function lancer(f, args, bouton) {
  if (!f || bouton?.dataset.occupe) return;
  if (bouton) bouton.dataset.occupe = '1';
  try { await f(...args); } catch (e) { if (e.name !== 'Error') // les refus du serveur sont des messages normaux
    console.error(e); message(e.message, true); } finally { if (bouton) delete bouton.dataset.occupe; }
}
document.addEventListener('click', (e) => {
  const lien = e.target.closest('a[href^="#"]');
  if (lien) { e.preventDefault(); lien.closest('dialog')?.close(); aller(lien.getAttribute('href').slice(1)); return; }
  const b = e.target.closest('[data-a]');
  if (b && !b.disabled) lancer(action(b, b.dataset.a), [b.dataset, b], b);
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-f]'); if (!f) return;
  e.preventDefault(); lancer(action(f, f.dataset.f), [Object.fromEntries(new FormData(f)), f], f);
});
document.addEventListener('change', (e) => { const c = e.target.closest('[data-c]'); if (c) lancer(action(c, c.dataset.c), [c, c.dataset]); });
document.addEventListener('input', (e) => { const c = e.target.closest('[data-i]'); if (c) lancer(action(c, c.dataset.i), [c, c.dataset]); });

let minuteur;
export function message(texte, erreur) {
  const m = document.getElementById('message'); m.textContent = texte; m.className = erreur ? 'vu erreur' : 'vu';
  // Une fenêtre modale recouvre tout : le message doit passer dedans.
  (document.querySelector('dialog[open]') ?? document.body).append(m);
  clearTimeout(minuteur); minuteur = setTimeout(() => { m.className = ''; }, erreur ? 6000 : 3500);
}

/** Fenêtre par-dessus l'écran. Rend { corps, fermer }. */
export function fenetre(titre, contenu, a = {}) {
  const d = document.createElement('dialog');
  d.innerHTML = morceau(html`<div class="fen-tete"><h2>${titre}</h2><button class="rond" data-a="_fermer" aria-label="Fermer">${ico('croix')}</button></div><div class="fen-corps"></div>`);
  document.body.append(d);
  const corps = d.querySelector('.fen-corps');
  const fermer = () => d.close();
  d.addEventListener('close', () => { document.body.append(document.getElementById('message')); d.remove(); });
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  const maj = (c, x = a) => afficher(corps, c, { ...x, _fermer: fermer });
  d.actions = { _fermer: fermer }; maj(contenu); d.showModal();
  return { corps, fermer, maj };
}
export const confirmer = (titre, texte, oui) => new Promise((ok) => {
  let rep = false;
  const f = fenetre(titre, html`<p>${texte}</p><div class="actions"><button class="bouton" data-a="oui">${oui}</button><button class="bouton doux" data-a="_fermer">Annuler</button></div>`, { oui: () => { rep = true; f.fermer(); } });
  f.corps.closest('dialog').addEventListener('close', () => ok(rep));
});

// ---------- Dates et formats ----------
const d0 = (j) => new Date(j + 'T12:00:00');
export const dateFr = (j, o = { day: 'numeric', month: 'long' }) => d0(j).toLocaleDateString('fr-FR', o).replace(/^1 (?=\p{L})/u, '1er ');
export const dateCourte = (j) => d0(j).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
export const heure = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ');
export const jourLocal = (n = 0) => { const d = new Date(); d.setDate(d.getDate() + n); return new Intl.DateTimeFormat('fr-CA').format(d); };
export const pluriel = (n, un, des = un + 's') => `${n} ${n > 1 ? des : un}`;

// ---------- Mascotte ----------
let moteur;
export const chargerMascotte = () => (moteur ??= import('../gen/mascotte.js'));
/** Vignette de la mascotte, remplie dès que le moteur 3D est prêt. */
export const vignette = (m, classe = '') => html`<img class="vignette ${classe}" alt="" data-mascotte="${JSON.stringify(m)}">`;
export async function habiller(el) {
  const v = [...el.querySelectorAll('img[data-mascotte]')]; if (!v.length) return;
  try { const { portrait } = await chargerMascotte(); for (const i of v) i.src = portrait(JSON.parse(i.dataset.mascotte), 320); } catch (e) { console.warn('Mascotte indisponible', e); v.forEach((i) => i.classList.add('absente')); }
}
export async function mascotte3d(canvas, config, options) {
  try {
    const { creerMascotte } = await chargerMascotte(); if (!canvas.isConnected) return null;
    const m = creerMascotte(canvas, config, options); quitter(() => m.detruire()); return m;
  } catch (e) { console.warn('3D indisponible', e); canvas.classList.add('absente'); return null; }
}
export const bulle = (m, contenu) => html`<div class="guide">${vignette(m)}<div class="bulle">${contenu}</div></div>`;
export const imprimer = () => (encadree() ? message('L’impression fonctionne dans la vraie appli, pas dans la démo.') : window.print());
