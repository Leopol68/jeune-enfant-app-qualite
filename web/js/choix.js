// Choisir les critères d'un audit, et classer « Ma grille ». Prévu pour plusieurs centaines de critères.
import { db } from './db.js';
import { enregistrerBientot, fenetre, h, pluriel, toast } from './util.js';
import { MAX_TEXTE, actifs, choisir, classe, identique, lireLignes, loadGrille, loadStructure, nouveauNumero, proposables, ranger, rechercher, saveGrille, voisins } from './grille.js';
import { editerCritere } from './critere.js';
import { niveau } from './notes.js';

const champRecherche = (surSaisie) => h('input', { type: 'search', placeholder: 'Rechercher un mot', 'aria-label': 'Rechercher un critère', oninput: (e) => surSaisie(e.target.value) });

// ---------- Critères d'un audit : les moments, puis le détail ----------
export async function ecranChoix(audit, { moments }, { sauver }) {
  const grille = await loadGrille(), tous = proposables(audit, grille), choisis = new Set(actifs(audit).map((c) => c.id));
  const parMoment = moments.map((m) => ({ m, l: tous.filter((c) => c.moment === m.id) })).filter((x) => x.l.length);
  const ouverts = new Set();
  let texte = '';
  const mettre = (criteres, oui) => {
    criteres.forEach((c) => { choisir(audit, c, oui); if (oui) choisis.add(c.id); else choisis.delete(c.id); });
    ranger(audit, grille);
    enregistrerBientot(sauver);
    compter();
  };
  const perd = (criteres) => criteres.filter((c) => choisis.has(c.id) && niveau(audit, c) != null).length;
  const accord = (criteres) => { const n = perd(criteres); return !n || confirm(`${pluriel(n, 'critère déjà noté sera retiré', 'critères déjà notés seront retirés')} du rapport. Les notes reviennent si vous les recochez. Continuer ?`); };

  const zone = h('div', { class: 'champs' }), total = h('b', {}), suite = h('a', { class: 'bouton primaire', href: `#/audit/${audit.id}` });
  const compter = () => {
    const n = choisis.size;
    total.textContent = pluriel(n, 'critère choisi', 'critères choisis');
    suite.textContent = Object.values(audit.reponses).some((r) => r.niveau != null) ? 'Reprendre la visite' : 'Commencer la visite';
    suite.classList.toggle('inactif', !n);
    suite.toggleAttribute('inert', !n);
    zone.querySelectorAll('.groupe').forEach((g) => {
      const { l } = parMoment.find((x) => x.m.id === g.dataset.m), k = l.filter((c) => choisis.has(c.id)).length, tete = g.querySelector('.groupe-tete input');
      tete.checked = k > 0; tete.indeterminate = k > 0 && k < l.length;
      g.querySelector('em').textContent = `${k} sur ${l.length}`;
      g.querySelectorAll('.choix input').forEach((i) => { i.checked = choisis.has(i.value); });
    });
  };
  const ligne = (c) => h('label', { class: 'choix' }, h('input', { type: 'checkbox', value: c.id, onchange: (e) => { if (!e.target.checked && !accord([c])) { e.target.checked = true; return; } mettre([c], e.target.checked); } }),
    h('span', {}, h('b', { text: c.libelle }), c.repere ? h('small', { text: c.repere }) : null), c.essentiel ? h('i', { class: 'etiquette', text: 'Essentiel' }) : null);
  const peindre = () => {
    const vus = new Set(rechercher(tous, texte).map((c) => c.id)), cherche = !!texte.trim();
    const groupes = parMoment.map(({ m, l }) => ({ m, l, v: l.filter((c) => vus.has(c.id)) })).filter((x) => x.v.length);
    zone.replaceChildren(...(groupes.length ? groupes.map(({ m, l, v }) => {
      const detail = h('div', { class: 'groupe-liste', hidden: true }), bouton = h('button', { type: 'button', class: 'texte', onclick: () => { if (ouverts.has(m.id)) ouverts.delete(m.id); else ouverts.add(m.id); montrer(); compter(); } });
      const montrer = () => {
        const o = cherche || ouverts.has(m.id);
        detail.hidden = !o; bouton.hidden = cherche; bouton.textContent = o ? 'Masquer' : 'Voir'; bouton.setAttribute('aria-expanded', o); bouton.setAttribute('aria-label', `${o ? 'Masquer' : 'Voir'} les critères : ${m.titre}`);
        if (o && !detail.firstChild) detail.append(...v.map(ligne)); // les lignes ne sont créées qu'à l'ouverture
      };
      montrer();
      return h('section', { class: 'carte groupe', 'data-m': m.id }, h('div', { class: 'groupe-tete' }, h('label', { class: 'coche' }, h('input', { type: 'checkbox', onchange: (e) => {
        const oui = e.target.checked, essentiels = l.filter((c) => c.essentiel);
        if (!oui && !accord(l)) { compter(); return; }
        mettre(oui ? (essentiels.length ? essentiels : l) : l, oui); // cocher un moment coche ses essentiels
      } }), h('h2', { text: m.titre })), h('em', {}), bouton), detail);
    }) : [h('p', { class: 'carte doux', text: 'Aucun critère ne correspond.' })]));
    compter();
  };
  peindre();
  const raccourci = (nom, garder) => h('button', { type: 'button', text: nom, onclick: () => {
    const non = tous.filter((c) => !garder(c));
    if (!accord(non)) return;
    mettre(non, false); mettre(tous.filter(garder), true);
  } });
  return h('div', { class: 'page' },
    h('p', { class: 'doux', text: 'Cochez les moments à auditer. Les critères essentiels sont cochés d’avance ; ouvrez un moment pour en ajouter ou en retirer.' }),
    h('div', { class: 'actions raccourcis-choix' }, raccourci('Essentiels', (c) => c.essentiel), raccourci('Tout', () => true), raccourci('Rien', () => false), champRecherche((t) => { texte = t; peindre(); })),
    zone, h('div', { class: 'barre' }, total, suite));
}

// ---------- Ma grille : chercher, classer, ajouter en lot ----------
export async function ecranGrille() {
  let grille = await loadGrille();
  const { moments, axes } = await loadStructure(), coches = new Set(), filtre = { texte: '', moment: '', axe: '', rang: '' };
  const garder = async (l) => { grille = l; await saveGrille(l); peindre(); };
  const option = (value, text) => h('option', { value, text });
  const choix = (cle, label, options) => h('select', { 'aria-label': label, onchange: (e) => { filtre[cle] = e.target.value; peindre(); } }, option('', label), options);
  const listeMoments = () => moments.map((m) => option(m.id, m.titre)), listeAxes = () => axes.map((a) => option(a.id, a.titre));
  const nomAxe = (id) => axes.find((a) => a.id === id)?.titre;
  const compte = h('p', { role: 'status' }), zone = h('div', { class: 'champs' }), barre = h('div', { class: 'barre', hidden: true });

  const visibles = () => {
    const proches = filtre.rang === 'voisin' ? voisins(grille) : null;
    return rechercher(grille, filtre.texte).filter((c) => (!filtre.moment || c.moment === filtre.moment) && (!filtre.axe || c.axe === filtre.axe)
      && ({ essentiel: c.essentiel, complementaire: !c.essentiel, aclasser: !classe(c), voisin: proches?.has(c.id) }[filtre.rang] ?? true));
  };
  const modifier = (c) => editerCritere({ critere: c, criteres: grille, classer: true, enregistrer: (v) => { Object.assign(c, v); return garder(grille); },
    retirer: { texte: 'Supprimer de ma grille', faire: async () => { if (!confirm('Supprimer ce critère de votre grille ? Les audits déjà commencés le gardent.')) return false; coches.delete(c.id); await garder(grille.filter((x) => x !== c)); return true; } } });
  const ligne = (c) => h('div', { class: 'choix' }, h('input', { type: 'checkbox', value: c.id, checked: coches.has(c.id), 'aria-label': `Sélectionner : ${c.libelle}`, onchange: (e) => { if (e.target.checked) coches.add(c.id); else coches.delete(c.id); peindreBarre(); } }),
    h('span', {}, h('b', { text: c.libelle }), c.repere ? h('small', { text: c.repere }) : null, h('small', { class: 'axe-nom', text: nomAxe(c.axe) ?? 'Axe à choisir' })),
    c.essentiel ? h('i', { class: 'etiquette', text: 'Essentiel' }) : null, h('button', { type: 'button', class: 'texte', text: 'Modifier', 'aria-label': `Modifier : ${c.libelle}`, onclick: () => modifier(c) }));

  function peindre() {
    const vus = visibles(), aClasser = grille.filter((c) => !classe(c)).length;
    compte.textContent = `${vus.length === grille.length ? pluriel(grille.length, 'critère') : `${vus.length} sur ${pluriel(grille.length, 'critère')}`}, dont ${pluriel(vus.filter((c) => c.essentiel).length, 'essentiel')}${aClasser ? `. ${aClasser} à classer` : ''}`;
    zone.replaceChildren(...[{ id: '', titre: 'À classer' }, ...moments].map((m) => ({ m, l: vus.filter((c) => (c.moment || '') === m.id) })).filter((x) => x.l.length)
      .map(({ m, l }) => h('section', { class: 'carte', id: `m-${m.id || 'aclasser'}` }, h('h2', { text: `${m.titre} (${l.length})` }), l.map(ligne))));
    if (!vus.length) zone.append(h('p', { class: 'carte doux', text: 'Aucun critère ne correspond.' }));
    peindreBarre();
  }
  function peindreBarre() {
    barre.hidden = !coches.size;
    if (!coches.size) return;
    const appliquer = async (v) => { const l = grille.filter((c) => coches.has(c.id)); l.forEach((c) => Object.assign(c, v)); coches.clear(); await garder(grille); toast(pluriel(l.length, 'critère classé', 'critères classés')); };
    const classer = (cle, label, options) => h('select', { 'aria-label': label, onchange: (e) => appliquer({ [cle]: e.target.value }) }, option('', label), options);
    barre.replaceChildren(h('b', { text: pluriel(coches.size, 'sélectionné') }), classer('moment', 'Ranger dans…', listeMoments()), classer('axe', 'Axe du rapport…', listeAxes()),
      h('button', { type: 'button', text: 'Essentiel', onclick: () => appliquer({ essentiel: true }) }), h('button', { type: 'button', text: 'Complémentaire', onclick: () => appliquer({ essentiel: false }) }),
      h('button', { type: 'button', class: 'danger', text: 'Supprimer', onclick: async () => {
        if (!confirm(`Supprimer ${pluriel(coches.size, 'critère')} de votre grille ? Les audits déjà commencés les gardent.`)) return;
        const l = grille.filter((c) => !coches.has(c.id)); coches.clear(); await garder(l);
      } }), h('button', { type: 'button', class: 'texte', text: 'Annuler', onclick: () => { coches.clear(); peindre(); } }));
  }

  const enLot = () => {
    const texte = h('textarea', { rows: 8, required: true, placeholder: 'Un critère par ligne\nCritère | ce qui s’observe' });
    const moment = h('select', {}, option('', 'À classer plus tard'), listeMoments()), axe = h('select', {}, option('', 'À classer plus tard'), listeAxes()), essentiel = h('input', { type: 'checkbox' });
    const d = fenetre('Ajouter plusieurs critères', h('form', { class: 'champs', onsubmit: async (e) => {
      e.preventDefault();
      const nouveaux = [], lus = lireLignes(texte.value);
      let n = +await nouveauNumero(grille);
      for (const c of lus) if (!identique([...grille, ...nouveaux], c.libelle)) nouveaux.push({ id: String(n++), axe: axe.value, moment: moment.value, essentiel: essentiel.checked, ...c });
      if (nouveaux.length) await db.setSetting('dernierNumero', n - 1);
      d.close();
      await garder([...grille, ...nouveaux]);
      toast(`${pluriel(nouveaux.length, 'critère ajouté', 'critères ajoutés')}${nouveaux.length < lus.length ? `, ${lus.length - nouveaux.length} déjà présent${lus.length - nouveaux.length > 1 ? 's' : ''}` : ''}`);
    } }, h('label', {}, 'Un critère par ligne', texte), h('p', { class: 'doux', text: `Vous pouvez coller deux colonnes d’un tableur : le critère, puis ce qui s’observe. ${MAX_TEXTE} caractères au plus par colonne.` }),
    h('div', { class: 'deux' }, h('label', {}, 'Moment de la visite', moment), h('label', {}, 'Axe du rapport', axe)), h('label', { class: 'coche' }, essentiel, 'Essentiels : cochés d’avance dans chaque nouvel audit'),
    h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'primaire', text: 'Ajouter' }))));
  };
  peindre();
  return h('div', { class: 'page' },
    h('p', { class: 'doux', text: 'Tous vos critères, dans lesquels choisir pour chaque audit. Les essentiels sont cochés d’avance.' }),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primaire', text: '+ Ajouter un critère', onclick: () => editerCritere({ criteres: grille, moment: filtre.moment, classer: true, enregistrer: async (v) => garder([...grille, { id: await nouveauNumero(grille), ...v }]) }) }), h('button', { type: 'button', text: 'En ajouter plusieurs', onclick: enLot })),
    h('div', { class: 'filtres' }, champRecherche((t) => { filtre.texte = t; peindre(); }), choix('moment', 'Tous les moments', listeMoments()), choix('axe', 'Tous les axes', listeAxes()),
      choix('rang', 'Tous les critères', [option('essentiel', 'Essentiels'), option('complementaire', 'Complémentaires'), option('aclasser', 'À classer'), option('voisin', 'Doublons possibles')])),
    h('div', { class: 'tete' }, compte, h('button', { type: 'button', class: 'texte', text: 'Tout sélectionner', onclick: () => { visibles().forEach((c) => coches.add(c.id)); peindre(); } })),
    zone, h('button', { type: 'button', class: 'texte danger', text: 'Revenir à la grille de départ', onclick: async () => { if (confirm('Effacer toutes vos modifications de la grille ? Les audits déjà commencés ne changent pas.')) { await saveGrille(undefined); coches.clear(); grille = await loadGrille(); peindre(); } } }), barre);
}
