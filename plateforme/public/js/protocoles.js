// Protocoles : chacune dit où elle en est, l'équipe voit où elle en est ensemble.
import { afficher, api, dateCourte, dateFr, fenetre, html, ico, jourLocal, message, pluriel } from './outils.js';
import { zonePdf } from './pdf.js';
import { mettreEnForme } from './texte.js';

const STATUTS = [['applique', 'Je l’applique'], ['connu', 'Je le connais'], ['non_connu', 'Je ne le connais pas']];

export async function ecranProtocoles(zone, quiz, cible) {
  const [{ groupes, statuts }, { versions }] = await Promise.all([api('GET', 'equipe/protocoles'), api('GET', 'equipe/attestations')]), total = groupes.reduce((t, g) => t + g.protocoles.length, 0);
  const version = (id) => versions.find((v) => v.protocole === id), aLire = () => versions.filter((v) => !v.atteste);
  const lecture = (p) => { const v = version(p.id); return !v ? '' : v.atteste ? html`<button class="lu" data-a="lire" data-p="${p.id}">${ico('ok')} Lu le ${dateFr(v.atteste.slice(0, 10))}</button>` : html`<button class="texte" data-a="lire" data-p="${p.id}">${ico('fiche')} Lire et attester</button>`; };
  const carte = (p) => html`<div><b>${p.titre}</b>${lecture(p)}</div><div class="statuts" role="group" aria-label="${p.titre}">${STATUTS.map(([v, t]) => html`<button data-a="dire" data-p="${p.id}" data-v="${v}" aria-pressed="${statuts[p.id] === v}">${t}</button>`)}</div>${statuts[p.id] === 'non_connu' ? (quiz.includes(p.id) ? html`<a class="texte" href="#quiz.${p.id}">Le découvrir avec le quiz</a>` : html`<small>Demandez à votre directrice où le lire.</small>`) : ''}`;
  const jauge = () => { const n = Object.keys(statuts).length; return html`<i style="width:${(n / total) * 100}%"></i><span>${n === total ? 'Vous avez répondu à tout, merci' : `${n} sur ${total}`}</span>`; };
  const rappel = () => { const n = aLire().length; return n ? html`<p class="conseil"><b>${n > 1 ? `${n} protocoles à lire.` : 'Un protocole à lire.'}</b> Touchez « Lire et attester » : votre prénom et la date figureront dans le dossier de la crèche pour la PMI.</p>` : ''; };
  afficher(zone, html`<div class="rappel">${rappel()}</div><p class="note">Répondez franchement : ne pas connaître un protocole sert à savoir quoi travailler ensemble. Votre directrice et Edith voient le total de l’équipe, pas votre réponse. Seules vos lectures attestées portent votre prénom.</p><div class="jauge grande">${jauge()}</div>
    ${groupes.map((g) => html`<section class="groupe"><h2>${g.titre}</h2><ul class="protocoles">${g.protocoles.map((p) => html`<li id="prot-${p.id}">${carte(p)}</li>`)}</ul></section>`)}`, {
    dire: async ({ p, v }) => {
      const statut = statuts[p] === v ? null : v; // un second appui efface la réponse
      await api('PUT', 'equipe/protocoles', { protocole: p, statut });
      if (statut) statuts[p] = statut; else delete statuts[p];
      const li = zone.querySelector(`#prot-${p}`); if (!li) return;
      afficher(li, carte(groupes.flatMap((g) => g.protocoles).find((x) => x.id === p))); li.querySelector(`[data-v=${v}]`).focus({ preventScroll: true });
      afficher(zone.querySelector('.jauge'), jauge());
      if (statut && Object.keys(statuts).length === total) message('Merci, vous avez répondu à tous les protocoles.');
    },
    lire: ({ p }) => lire(p),
  });
  function lire(id) {
    const p = groupes.flatMap((g) => g.protocoles).find((x) => x.id === id), v = version(id); if (!v) return;
    const f = fenetre(p.titre, html`<p class="note">Version du ${dateCourte(v.version)}</p>${v.lieu ? html`<p class="etiquette">${v.texte ? 'Aussi disponible' : 'À lire'} : ${v.lieu}</p>` : ''}${v.texte ? html`<article class="fiche">${mettreEnForme(v.texte)}</article>` : ''}
      ${v.atteste ? html`<p class="reponse">Vous avez attesté l’avoir lue le ${dateCourte(v.atteste.slice(0, 10))}.</p>` : html`<form data-f="attester"><label class="radio"><input type="checkbox" required> J’ai lu cette version et je sais à qui poser mes questions</label><p class="note">Votre prénom et la date seront visibles de votre directrice et d’Edith, et figureront dans le dossier de la crèche pour la PMI.</p><button class="bouton">J’atteste l’avoir lue</button></form>`}`, {
      attester: async () => {
        await api('POST', 'equipe/attestations', { protocole: id, version: v.version }); v.atteste = new Date().toISOString(); f.fermer();
        const li = zone.querySelector(`#prot-${id}`); if (li) { afficher(li, carte(p)); afficher(zone.querySelector('.rappel'), rappel()); li.querySelector('.lu')?.focus({ preventScroll: true }); }
        message('Merci, votre lecture est notée.');
      } });
  }
  if (cible) { zone.querySelector(`#prot-${CSS.escape(cible)}`)?.scrollIntoView({ block: 'center' }); lire(cible); }
}

/** Totaux d'équipe, pour la direction et l'administration. */
function vueProtocoles({ membres, seuil, groupes }, versions) {
  const tous = groupes.flatMap((g) => g.protocoles), aVoir = tous.filter((p) => p.totaux?.non_connu).sort((a, b) => b.totaux.non_connu / b.reponses - a.totaux.non_connu / a.reponses);
  const etatVersion = (id) => { const v = versions.find((x) => x.protocole === id); return html`<small>${v ? `Version du ${dateCourte(v.version)}, lue par ${v.lus.length} sur ${membres}` : 'Sans version datée'} <button class="texte" data-a="version" data-p="${id}" aria-label="${v ? 'Détail' : 'Dater'} : ${tous.find((p) => p.id === id).titre}">${v ? 'Détail' : 'Dater'}</button></small>`; };
  return html`<section class="bloc"><div class="entete"><h2>Ce que l’équipe connaît</h2><p>${pluriel(membres, 'personne')} dans l’équipe</p></div>
    ${aVoir.length ? html`<div class="conseil"><p><b>À travailler en premier</b></p><ul>${aVoir.slice(0, 3).map((p) => html`<li>${p.titre}, inconnu de ${p.totaux.non_connu} sur ${p.reponses}</li>`)}</ul></div>` : ''}
    <p class="legende"><span><i class="carre applique"></i> Appliqué</span><span><i class="carre connu"></i> Connu</span><span><i class="carre non_connu"></i> Pas connu</span></p><p class="note">Un total s’affiche à partir de ${seuil} réponses. Personne ne voit la réponse d’une personne.</p>
    ${groupes.map((g) => html`<h3>${g.titre}</h3><ul class="totaux">${g.protocoles.map((p) => html`<li><span>${p.titre}${etatVersion(p.id)}</span><div>${p.totaux ? html`<div class="parts" role="img" aria-label="${p.totaux.applique} appliquent, ${p.totaux.connu} connaissent, ${p.totaux.non_connu} ne connaissent pas">${STATUTS.filter(([v]) => p.totaux[v]).map(([v]) => html`<i class="${v}" style="flex:${p.totaux[v]}">${p.totaux[v]}</i>`)}</div>` : html`<small>${p.reponses ? pluriel(p.reponses, 'réponse') : 'Pas encore de réponse'}</small>`}</div></li>`)}</ul>`)}</section>`;
}

/** Direction et Edith : versions en vigueur, lectures attestées et connaissance par l'équipe, dans une seule liste. */
export async function ecranProtocolesGestion(zone, ctx) {
  const [d, { versions, membres }] = await Promise.all([api('GET', ctx.totaux), api('GET', `${ctx.base}/attestations`)]), tous = d.groupes.flatMap((g) => g.protocoles), recharger = async () => { const y = scrollY; await ecranProtocolesGestion(zone, ctx); scrollTo(0, y); };
  const sans = tous.filter((p) => !versions.some((v) => v.protocole === p.id)), vieux = versions.filter((v) => v.a_revoir), lus = versions.reduce((t, v) => t + v.lus.length, 0), attendus = versions.length * membres, titre = (id) => tous.find((p) => p.id === id).titre;
  afficher(zone, html`<section class="bloc"><div class="entete"><h2>Versions en vigueur</h2><p>${versions.length} sur ${tous.length} datées</p></div>
      ${versions.length ? html`<div class="jauge grande" role="img" aria-label="${lus} lectures attestées sur ${attendus}"><i style="width:${attendus ? (lus / attendus) * 100 : 0}%"></i><span>${lus} lectures attestées sur ${attendus}</span></div>` : html`<p>Datez vos protocoles : chaque professionnelle pourra attester qu’elle a lu la bonne version. Ces lectures figurent dans le dossier de la crèche pour la PMI.</p>`}
      ${vieux.length ? html`<p class="conseil"><b>À relire :</b> ${vieux.map((v) => titre(v.protocole)).join(', ')}.</p>` : ''}
      ${sans.length ? html`<button class="bouton ${versions.length ? 'doux' : ''}" data-a="plusieurs">Dater plusieurs protocoles</button>` : ''}</section><div class="pdf"></div>${vueProtocoles(d, versions)}`, {
    plusieurs: () => dater(sans.map((p) => p.id)),
    version: ({ p }) => { const v = versions.find((x) => x.protocole === p); if (v) detail(v); else dater([p]); },
  });
  zonePdf(zone.querySelector('.pdf'))(pdfProtocoles(d, ctx.creche));
  function detail(v) {
    const f = fenetre(titre(v.protocole), html`<dl><dt>Version du</dt><dd>${dateCourte(v.version)}</dd><dt>À relire avant le</dt><dd>${dateCourte(v.revoir)}</dd>${v.lieu ? html`<dt>Où le lire</dt><dd>${v.lieu}</dd>` : ''}</dl>
      <h3>Lecture attestée</h3>${v.lus.length ? html`<ul class="lectures">${v.lus.map((l) => html`<li>${ico('ok')} ${l.prenom}, le ${dateCourte(l.le.slice(0, 10))}</li>`)}</ul>` : html`<p class="note">Personne pour l’instant.</p>`}${v.manquent.length ? html`<p>Pas encore : ${v.manquent.join(', ')}.</p>` : ''}${v.partis ? html`<p class="note">${pluriel(v.partis, 'lecture attestée', 'lectures attestées')} par des personnes parties depuis.</p>` : ''}
      ${v.texte ? html`<h3>Texte</h3><article class="fiche">${mettreEnForme(v.texte)}</article>` : ''}<button class="bouton doux" data-a="changer">Modifier ou nouvelle version</button>`, { changer: () => { f.fermer(); dater([v.protocole], v); } });
  }
  function dater(ids, v) {
    const seul = ids.length === 1;
    const f = fenetre(seul ? titre(ids[0]) : 'Dater plusieurs protocoles', html`<form data-f="ok">${seul ? '' : html`<p class="note">Cochez ceux qui sont rangés au même endroit et de la même date.</p><fieldset class="simple cases"><legend>Protocoles</legend>${ids.map((id) => html`<label class="radio"><input type="checkbox" name="p" value="${id}" checked> ${titre(id)}</label>`)}</fieldset><button type="button" class="texte" data-a="aucun">Tout décocher</button>`}
      <div class="deux"><div><label for="vv">Date de la version</label><input id="vv" type="date" name="version" max="${jourLocal()}" value="${v?.version ?? ''}" required></div><div><label for="vr">À relire avant le</label><input id="vr" type="date" name="revoir" value="${v && !v.a_revoir ? v.revoir : jourLocal(365)}" required></div></div>
      <label for="vl">Où le lire</label><input id="vl" name="lieu" maxlength="200" value="${v?.lieu ?? ''}" placeholder="Classeur vert, bureau de direction">${seul ? html`<label for="vt">Le texte, pour le lire dans l’appli (facultatif)</label><textarea id="vt" name="texte" rows="6" maxlength="20000">${v?.texte ?? ''}</textarea>` : ''}
      ${v ? html`<p class="note">Si vous changez la date de la version, chacune devra la relire et l’attester de nouveau.</p>` : ''}<button class="bouton">Enregistrer</button></form>`, {
      aucun: () => f.corps.querySelectorAll('[name=p]').forEach((c) => { c.checked = false; }),
      ok: async (x, el) => { const protocoles = seul ? ids : new FormData(el).getAll('p'); await api('PUT', `${ctx.base}/attestations`, { protocoles, version: x.version, revoir: x.revoir, lieu: x.lieu, texte: x.texte ?? '' }); f.fermer(); await recharger(); message(`${pluriel(protocoles.length, 'protocole daté', 'protocoles datés')}. L’équipe peut attester sa lecture.`); },
    });
  }
}

/** Le même état, sur une page. */
const COULEURS = { applique: '#2f6f62', connu: '#a9cfa6', non_connu: '#f3a071' }, LARGEUR = 180;
export function pdfProtocoles({ membres, seuil, groupes }, creche) {
  const barre = (t, n) => { const v = STATUTS.filter(([x]) => t[x]); return { layout: { hLineWidth: () => 0, vLineWidth: (i) => (i && i < v.length ? 1.5 : 0), vLineColor: () => '#ffffff', paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 1.5, paddingBottom: () => 1.5 },
    table: { widths: v.map(([x]) => (LARGEUR * t[x]) / n), body: [v.map(([x]) => ({ text: String(t[x]), alignment: 'center', bold: true, fontSize: 8, fillColor: COULEURS[x], color: x === 'applique' ? '#ffffff' : '#1d2f2a' }))] } }; };
  const aVoir = groupes.flatMap((g) => g.protocoles).filter((p) => p.totaux?.non_connu).sort((a, b) => b.totaux.non_connu / b.reponses - a.totaux.non_connu / a.reponses).slice(0, 3);
  return { titre: 'Protocoles : ce que l’équipe connaît', creche, detail: `${pluriel(membres, 'personne')} dans l’équipe, au ${dateFr(jourLocal(), { day: 'numeric', month: 'long', year: 'numeric' })}.`, nom: `protocoles-${jourLocal()}`,
    avant: [...(aVoir.length ? [{ text: 'À travailler en premier', bold: true }, { ul: aVoir.map((p) => `${p.titre}, inconnu de ${p.totaux.non_connu} sur ${p.reponses}`), margin: [0, 2, 0, 8] }] : []),
      { columns: [['applique', 'Appliqué'], ['connu', 'Connu'], ['non_connu', 'Pas connu']].map(([x, t]) => ({ width: 'auto', columns: [{ width: 9, canvas: [{ type: 'rect', x: 0, y: 1, w: 8, h: 8, r: 2, color: COULEURS[x] }] }, { width: 'auto', text: t }], columnGap: 4 })), columnGap: 16 },
      { text: `Un total s’affiche à partir de ${seuil} réponses. Personne ne voit la réponse d’une personne.`, color: '#4d635b', fontSize: 7.5, margin: [0, 4, 0, 8] }],
    colonnes: [['Protocole', '*'], ['Réponses de l’équipe', LARGEUR + 6]],
    lignes: groupes.flatMap((g) => [[g.titre], ...g.protocoles.map((p) => [{ text: p.titre, margin: [0, 1.5, 0, 0] }, p.totaux ? barre(p.totaux, p.reponses) : { text: p.reponses ? pluriel(p.reponses, 'réponse') : 'Pas encore de réponse', color: '#4d635b', margin: [0, 1.5, 0, 0] }])]) };
}
