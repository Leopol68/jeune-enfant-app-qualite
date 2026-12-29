// Éditeur de critères, commun au socle et à la grille d'un audit.
import { h } from './util.js';
import { MAX_CRITERES, MAX_TEXTE, ajouterAxe, ajouterCritere, modifierCritere, remettreCritere, retirerCritere } from './grille.js';

// options : estSocle, onChange() à chaque modification, reponses (notes de l'audit).
export function editeurGrille(grille, { estSocle, onChange, reponses = {} }) {
  const change = () => { grille.adapte = true; onChange(); };
  const axes = h('div', {});
  const peindre = () => axes.replaceChildren(...grille.axes.map((a, i) => carteAxe(a, i === 0)));

  // Un intitulé vidé n'est pas enregistré : l'ancien revient en quittant le champ.
  const champTexte = (label, valeur, obligatoire, ecrire) => {
    let courant = valeur;
    return h('label', {}, label, h('textarea', { rows: 2, maxlength: String(MAX_TEXTE), value: valeur,
      oninput: (e) => {
        const v = e.target.value.trim();
        if (obligatoire && !v) return;
        courant = v; ecrire(v); change();
      },
      onblur: (e) => { if (obligatoire && !e.target.value.trim()) e.target.value = courant; } }));
  };

  function carteAxe(axe, ouvert) {
    const carte = h('details', { class: 'card edit-axe', open: ouvert, id: `edit-${axe.id}` });
    const compte = h('span', { class: 'badge' });
    const nom = h('strong', {});
    const entete = () => { nom.textContent = `${axe.numero}. ${axe.titre}`; compte.textContent = `${axe.criteres.length} critère${axe.criteres.length > 1 ? 's' : ''}`; };
    const corps = h('div', { class: 'form-grid' });
    const peindreCorps = () => {
      entete();
      const retraits = (grille.retires || []).filter((r) => r.axeId === axe.id);
      corps.replaceChildren(...[
        champTexte('Titre de l’axe', axe.titre, true, (v) => { axe.titre = v; entete(); }),
        ...axe.criteres.map(ligneCritere),
        axe.criteres.length ? null : h('p', { class: 'muted', text: 'Axe sans critère : il n’apparaît ni dans l’évaluation ni dans le rapport.' }),
        axe.criteres.length < MAX_CRITERES ? formAjout() : h('p', { class: 'muted', text: `Maximum de ${MAX_CRITERES} critères par axe atteint.` }),
        retraits.length ? h('div', { class: 'edit-retires' }, h('h4', { text: 'Critères retirés' }), retraits.map((r) =>
          h('div', { class: 'proto-row' }, h('span', { class: 'proto-title muted', text: `${r.critere.id} ${r.critere.libelle}` }),
            h('button', { type: 'button', text: 'Remettre', onclick: () => { remettreCritere(grille, r); change(); peindreCorps(); } })))) : null,
      ].filter(Boolean));
    };

    const ligneCritere = (c) => {
      const tag = h('span', { class: 'edit-tag' });
      const peindreTag = () => { tag.textContent = estSocle ? '' : c.ajoute ? 'Propre à cette crèche' : c.origine ? 'Socle, modifié' : 'Socle'; };
      peindreTag();
      const note = reponses[c.id]?.niveau;
      return h('div', { class: 'edit-critere', id: `edit-${c.id}` },
        h('div', { class: 'edit-head' }, h('span', { class: 'ref', text: c.id }), tag,
          note == null ? null : h('span', { class: 'muted small', text: `déjà noté ${note}` }),
          h('button', { type: 'button', class: 'danger', text: 'Retirer', onclick: () => {
            if (note != null && !confirm('Ce critère est déjà noté. Le retirer de l’audit ? Sa note ne comptera plus, mais elle reviendra si vous le remettez.')) return;
            retirerCritere(grille, axe, c); change(); peindreCorps();
          } })),
        champTexte('Critère', c.libelle, true, (v) => { modifierCritere(c, 'libelle', v); peindreTag(); }),
        champTexte('Observation / indicateur', c.indicateurs, false, (v) => { modifierCritere(c, 'indicateurs', v); peindreTag(); }));
    };

    const formAjout = () => {
      const libelle = h('textarea', { rows: 2, required: true, maxlength: String(MAX_TEXTE), placeholder: 'Ex. : Les transmissions du soir sont individualisées' });
      const indicateurs = h('textarea', { rows: 2, maxlength: String(MAX_TEXTE), placeholder: 'Ce qui s’observe concrètement sur le terrain' });
      return h('form', { class: 'edit-ajout form-grid', onsubmit: (e) => {
        e.preventDefault();
        if (!libelle.value.trim()) return;
        ajouterCritere(grille, axe, libelle.value.trim(), indicateurs.value.trim());
        change(); peindreCorps();
      } }, h('label', {}, 'Nouveau critère', libelle), h('label', {}, 'Observation / indicateur', indicateurs),
        h('button', { type: 'submit', class: 'primary', text: '+ Ajouter ce critère' }));
    };

    peindreCorps();
    carte.append(h('summary', {}, nom, ' ', compte), corps);
    return carte;
  }

  const titreAxe = h('input', { type: 'text', required: true, maxlength: '200', placeholder: 'Ex. : Accueil des enfants en situation de handicap' });
  peindre();
  return h('div', {}, axes,
    h('form', { class: 'card row', id: 'ajout-axe', onsubmit: (e) => {
      e.preventDefault();
      if (!titreAxe.value.trim()) return;
      ajouterAxe(grille, titreAxe.value.trim());
      titreAxe.value = '';
      change();
      axes.append(carteAxe(grille.axes.at(-1), true));
    } }, h('label', {}, 'Nouvel axe', titreAxe), h('button', { type: 'submit', text: '+ Ajouter un axe' })));
}
