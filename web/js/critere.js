// Fenêtre unique pour écrire, modifier ou retirer un critère, dans la grille comme dans un audit.
import { h, fenetre } from './util.js';
import { MAX_TEXTE, identique, loadStructure, proches } from './grille.js';

// options : critere (absent pour un ajout), criteres (liste où il se trouve), moment, partage (propose « aussi dans ma grille »), classer (demande s'il est essentiel),
// retirer { texte, faire }, enregistrer(valeurs, partage).
export async function editerCritere({ critere, criteres, moment, partage, classer, retirer, enregistrer }) {
  const { axes, moments } = await loadStructure();
  const choix = (liste, valeur, texte) => h('select', { required: true }, valeur ? null : h('option', { value: '', text: 'Choisir…' }), liste.map((x) => h('option', { value: x.id, text: texte(x), selected: x.id === valeur })));
  const libelle = h('textarea', { rows: 2, required: true, maxlength: String(MAX_TEXTE), value: critere?.libelle ?? '', oninput: () => verifier() });
  const repere = h('textarea', { rows: 2, maxlength: String(MAX_TEXTE), value: critere?.repere ?? '' });
  const quand = choix(moments, critere?.moment ?? moment, (m) => m.titre);
  const axe = choix(axes, critere?.axe, (a) => `${a.numero}. ${a.titre}`);
  const essentiel = h('input', { type: 'checkbox', checked: !!critere?.essentiel });
  const aussi = h('input', { type: 'checkbox' });
  const alerte = h('div', { class: 'alerte', role: 'status', hidden: true });
  const erreur = h('p', { class: 'erreur', role: 'alert' });
  const verifier = () => {
    const p = libelle.value.trim() === critere?.libelle ? [] : proches(criteres, libelle.value, critere);
    alerte.hidden = !p.length;
    alerte.replaceChildren(h('b', { text: 'Déjà proche dans la liste :' }), h('ul', {}, p.map((c) => h('li', { text: c.libelle }))));
  };
  const d = fenetre(critere ? 'Modifier le critère' : 'Ajouter un critère', h('form', { class: 'champs', onsubmit: async (e) => {
    e.preventDefault();
    const v = { libelle: libelle.value.trim(), repere: repere.value.trim(), moment: quand.value, axe: axe.value, ...(classer ? { essentiel: essentiel.checked } : {}) };
    if (!v.libelle) return;
    const double = identique(criteres, v.libelle, critere);
    if (double) { erreur.textContent = partage ? 'Ce critère existe déjà : cochez-le dans « Choisir les critères ».' : 'Ce critère est déjà dans la liste.'; return; }
    d.close();
    await enregistrer(v, aussi.checked);
  } },
  h('label', {}, 'Critère', libelle), alerte,
  h('label', {}, 'Ce qui s’observe', repere),
  h('div', { class: 'deux' }, h('label', {}, 'Moment de la visite', quand), h('label', {}, 'Axe du rapport', axe)),
  classer ? h('label', { class: 'coche' }, essentiel, 'Essentiel : coché d’avance dans chaque nouvel audit') : null,
  partage ? h('label', { class: 'coche' }, aussi, 'L’ajouter aussi à ma grille, pour les prochains audits') : null,
  erreur,
  h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'primaire', text: critere ? 'Enregistrer' : 'Ajouter' }),
    retirer ? h('button', { type: 'button', class: 'danger', text: retirer.texte, onclick: async () => { if (await retirer.faire() !== false) d.close(); } }) : null)));
}
