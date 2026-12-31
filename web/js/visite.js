// Écran de visite : les critères d'un moment, à noter en un geste. Commentaire et photo seulement si besoin.
import { db } from './db.js';
import { compressImage } from './photos.js';
import { enregistrerBientot, fenetre, h, pluriel, toast, uid } from './util.js';
import { actifs, loadGrille, nouveauNumero, saveGrille } from './grille.js';
import { editerCritere } from './critere.js';
import { LIBELLE_NON_VU, NON_VU, avancement, niveau } from './notes.js';

export async function ecranVisite(audit, moment, structure, { sauver, recharger, urlPhoto }) {
  const photos = await db.photosOf(audit.id);
  const criteres = actifs(audit).filter((c) => c.moment === moment.id);
  const retires = audit.criteres.filter((c) => c.retire && c.moment === moment.id);
  const rang = structure.moments.indexOf(moment), suivant = structure.moments[rang + 1];

  const nav = h('nav', { class: 'moments', 'aria-label': 'Moments de la visite' }, structure.moments.map((m) =>
    h('a', { href: `#/audit/${audit.id}/${m.id}`, 'data-m': m.id, 'aria-current': m === moment ? 'page' : null }, h('span', { text: m.titre }), h('em', {}))));
  const compter = () => structure.moments.forEach((m) => {
    const { fait, total } = avancement(audit, actifs(audit).filter((c) => c.moment === m.id));
    const e = nav.querySelector(`[data-m=${m.id}] em`);
    e.textContent = `${fait}/${total}`;
    e.classList.toggle('fini', fait === total);
  });
  compter();

  const carte = (c) => {
    const rep = (audit.reponses[c.id] ??= { niveau: null, commentaire: '' });
    const siennes = photos.filter((p) => p.critereId === c.id);
    const choix = [...structure.echelle.map((e) => ({ v: e.valeur, court: String(e.valeur), long: e.libelle })), { v: NON_VU, court: 'Non vu', long: LIBELLE_NON_VU }];
    const sens = h('p', { class: 'sens', role: 'status' });
    const boutons = h('div', { class: 'niveaux', role: 'group', 'aria-label': 'Niveau' }, choix.map((o) =>
      h('button', { type: 'button', class: `n n-${o.v}`, 'data-v': String(o.v), 'aria-label': `${o.court} : ${o.long}`, text: o.court, onclick: async () => {
        rep.niveau = rep.niveau === o.v ? null : o.v; // un second appui efface
        peindre();
        compter();
        await sauver();
      } })));
    const note = h('textarea', { rows: 2, 'aria-label': 'Commentaire', placeholder: 'Ce que vous avez vu, ou une piste d’amélioration', value: rep.commentaire,
      oninput: (e) => { rep.commentaire = e.target.value; enregistrerBientot(sauver); } });
    let ouvert = !!rep.commentaire;
    const ajoutNote = h('button', { type: 'button', class: 'texte', text: '+ Commentaire', onclick: () => { ouvert = true; peindre(); note.focus(); } });
    const galerie = h('div', { class: 'galerie' });
    const peindre = () => {
      boutons.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === String(rep.niveau)));
      sens.textContent = choix.find((o) => o.v === rep.niveau)?.long ?? '';
      note.hidden = !ouvert && !(typeof rep.niveau === 'number' && rep.niveau <= 2);
      ajoutNote.hidden = !note.hidden;
      galerie.replaceChildren(...siennes.map((p) => h('button', { type: 'button', class: 'vignette', 'aria-label': p.legende || 'Voir la photo', onclick: () => voirPhoto(p, siennes, peindre, urlPhoto) }, h('img', { src: urlPhoto(p), alt: '' }))));
    };
    const fichier = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: async (e) => {
      const fichiers = [...e.target.files];
      e.target.value = '';
      let n = 0;
      for (const f of fichiers) {
        try {
          const p = { id: uid(), auditId: audit.id, critereId: c.id, ...await compressImage(f), legende: '', createdAt: new Date().toISOString() };
          await db.putPhoto(p);
          siennes.push(p);
          n += 1;
        } catch (err) { toast('Photo non enregistrée : ' + err.message); }
      }
      peindre();
      if (n) { await sauver(); toast(n > 1 ? `${n} photos ajoutées` : 'Photo ajoutée'); }
    } });
    peindre();
    return h('article', { class: 'carte critere', id: `c${c.id}` },
      h('div', { class: 'critere-tete' }, h('div', {}, h('h3', { text: c.libelle }), c.repere ? h('p', { class: 'doux', text: c.repere }) : null),
        h('div', { class: 'critere-note' }, boutons, sens)),
      note, galerie,
      h('div', { class: 'critere-outils' }, ajoutNote, h('button', { type: 'button', class: 'texte', text: '+ Photo', onclick: () => fichier.click() }), fichier,
        h('button', { type: 'button', class: 'texte discret', text: 'Modifier', 'aria-label': `Modifier le critère : ${c.libelle}`, onclick: () => editerCritere({
          critere: c, criteres: audit.criteres,
          enregistrer: async (v) => { Object.assign(c, v); await sauver(); await recharger(); },
          retirer: { texte: 'Retirer de cet audit', faire: async () => { c.retire = true; await sauver(); await recharger(); } },
        }) })));
  };

  const ajouter = () => editerCritere({ criteres: audit.criteres, moment: moment.id, partage: true, enregistrer: async (v, aussi) => {
    const grille = await loadGrille();
    const c = { id: await nouveauNumero([...audit.criteres, ...grille]), ...v };
    audit.criteres.push(c);
    await sauver();
    if (aussi && !grille.some((x) => x.libelle === c.libelle)) await saveGrille([...grille, { ...c }]);
    toast(aussi ? 'Ajouté à cet audit et à votre grille' : 'Ajouté à cet audit');
    await recharger();
  } });

  return h('div', { class: 'visite' }, nav, h('section', {},
    h('h2', { class: 'titre-moment', text: moment.titre }),
    h('p', { class: 'echelle' }, structure.echelle.map((e) => h('span', {}, h('i', { class: `rond p-${e.valeur}` }), `${e.valeur} ${e.libelle.split(' / ')[0]}`))),
    criteres.length ? criteres.map(carte) : h('p', { class: 'carte doux', text: 'Aucun critère à ce moment pour cette crèche.' }),
    h('button', { type: 'button', class: 'ajout', text: '+ Ajouter un critère pour cette crèche', onclick: ajouter }),
    retires.length ? h('details', { class: 'carte retires' }, h('summary', { text: pluriel(retires.length, 'critère retiré', 'critères retirés') }), retires.map((c) =>
      h('div', { class: 'ligne' }, h('span', { text: c.libelle }), h('button', { type: 'button', text: 'Remettre', onclick: async () => { delete c.retire; await sauver(); await recharger(); } })))) : null,
    h('a', { class: 'bouton primaire suite', href: `#/audit/${audit.id}/${suivant?.id ?? 'bilan'}`, text: suivant ? `Suite : ${suivant.titre}` : 'Voir le bilan' })));
}

function voirPhoto(p, liste, peindre, urlPhoto) {
  const d = fenetre('Photo', h('img', { class: 'grande-photo', src: urlPhoto(p), alt: p.legende || 'Photo' }),
    h('label', {}, 'Légende dans le rapport (facultatif)', h('input', { type: 'text', maxlength: '200', value: p.legende, oninput: (e) => { p.legende = e.target.value; enregistrerBientot(() => db.putPhoto(p), p.id); } })),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'danger', text: 'Supprimer la photo', onclick: async () => {
      if (!confirm('Supprimer cette photo ?')) return;
      enregistrerBientot(null, p.id); // une légende en attente recréerait la photo
      await db.deletePhoto(p.id);
      liste.splice(liste.indexOf(p), 1);
      d.close();
    } })));
  d.addEventListener('close', peindre);
}

export const premierMomentAFaire = (audit, moments) => moments.find((m) => actifs(audit).some((c) => c.moment === m.id && niveau(audit, c) == null)) ?? moments[0];
