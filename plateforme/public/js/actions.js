// Plan d'actions suivi : ce qui est observé devient une action, avec une responsable, une date et de quoi se former. Une fois faite, on en fait le point ensemble.
import { afficher, aller, api, bulle, confirmer, dateCourte, dateFr, fenetre, html, ico, jourLocal, message, pluriel } from './outils.js';
import { zonePdf } from './pdf.js';

export const TOUS = '*';
export const nomResponsable = (r) => (r === TOUS ? 'Toute l’équipe' : r || 'À confier');
const ORIGINES = { audit: 'Audit', familles: 'Avis des familles', edith: 'Edith', direction: 'Direction' };
const QUOI = { creee: 'Action créée', changee: 'Modifiée', faite: 'Faite', rouverte: 'Remise à faire', verifiee: 'Point fait ensemble, c’est en place', a_reprendre: 'Point fait ensemble, on continue' };
export const lienFormation = (cle) => { const [t, id] = cle.split(':'); return t === 'quiz' ? `quiz.${id}` : t === 'fiche' ? `savoir.fiches.${id}` : `savoir.protocoles.${id}`; };
const TYPES = { quiz: 'Quiz', fiche: 'Fiches', protocole: 'Protocoles à relire' };

/** Quand agir, dit simplement. */
const delai = (a) => (a.statut === 'verifiee' ? 'En place' : a.statut === 'faite' ? 'Faite, on en parle ensemble' : a.jours < 0 ? `En retard de ${pluriel(-a.jours, 'jour')}` : a.jours === 0 ? 'Pour aujourd’hui' : a.jours === 1 ? 'Pour demain' : `Avant le ${dateFr(a.echeance)}`);
const ton = (a) => (a.retard ? 'urgent' : a.statut === 'a_faire' && a.jours <= 7 ? 'attention' : a.statut === 'verifiee' ? 'ok' : a.statut === 'faite' ? 'attente' : '');

// ---------- Se former : proposer le contenu le plus proche ----------
const VIDES = new Set(['enfant', 'avec', 'dans', 'pour', 'sont', 'leur', 'chaque', 'tous', 'toutes', 'aucun', 'aucune', 'etre', 'fait', 'faire', 'parent', 'exemple', 'quand', 'comment', 'moment', 'seulement', 'jour', 'plus', 'bien', 'sans', 'cette', 'autre', 'entre', 'accueil', 'equipe', 'professionnel']);
const racines = (s) => new Set((s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[a-z]{4,}/g) ?? []).map((m) => m.replace(/(es|s|e)$/, '')).filter((m) => m.length > 3 && !VIDES.has(m)));
export function proposer(formations, texte) {
  const a = racines(texte), notes = formations.map((f) => ({ f, n: [...racines(`${f.titre} ${f.theme}`)].filter((m) => a.has(m)).length })).filter((x) => x.n);
  return notes.sort((x, y) => y.n - x.n || (x.f.type === 'protocole') - (y.f.type === 'protocole'))[0]?.f.cle ?? '';
}
export const choixFormation = (id, nom, formations, choisie = '') => html`<select id="${id}" name="${nom}"><option value="">Aucune</option>${Object.entries(TYPES).map(([t, titre]) => { const l = formations.filter((f) => f.type === t); return l.length ? html`<optgroup label="${titre}">${l.map((f) => html`<option value="${f.cle}" ${f.cle === choisie ? html`selected` : ''}>${f.titre}${f.transmise === false ? ' (sera transmise à la crèche)' : ''}</option>`)}</optgroup>` : ''; })}</select>`;
export const choixPersonne = (id, nom, gens, choisie = '') => html`<select id="${id}" name="${nom}"><option value="">À confier plus tard</option><option value="${TOUS}" ${choisie === TOUS ? html`selected` : ''}>Toute l’équipe</option>${[...new Set([...gens, ...(choisie && choisie !== TOUS ? [choisie] : [])])].map((p) => html`<option value="${p}" ${p === choisie ? html`selected` : ''}>${p}</option>`)}</select>`;

/** Fenêtre d'ajout, aussi ouverte depuis l'avis des familles. depart : { titre, constat, source, origine, ref } */
export function ajouterAction({ base, personnes, formations, depart = {}, apres }) {
  const f = fenetre('Nouvelle action', html`${depart.constat ? html`<p class="etiquette">${depart.constat}</p>` : ''}<form data-f="ok"><label for="at">Que va-t-on faire ?</label><textarea id="at" name="titre" rows="2" required maxlength="300" placeholder="Une chose concrète, qui se verra au quotidien">${depart.titre ?? ''}</textarea>
    <div class="deux"><div><label for="ar">Qui s’en charge ?</label>${choixPersonne('ar', 'responsable', personnes)}</div><div><label for="ae">Pour quand ?</label><input id="ae" type="date" name="echeance" min="${jourLocal()}" value="${jourLocal(30)}" required></div></div>
    <label for="af">Pour se former (facultatif)</label>${choixFormation('af', 'ressource', formations, proposer(formations, `${depart.titre ?? ''} ${depart.constat ?? ''}`))}<button class="bouton">Ajouter au plan</button></form>`, {
    ok: async (x) => { await api('POST', `${base}/actions`, { ...depart, ...x }); f.fermer(); message('Action ajoutée au plan.'); await apres(); },
  });
}

// ---------- L'écran ----------
/** ctx : { base, role, creche, mascotte }. role : equipe, direction ou admin. */
export async function ecranActions(zone, ctx) {
  const d = await api('GET', `${ctx.base}/actions`), gere = ctx.role !== 'equipe', admin = ctx.role === 'admin', recharger = async () => { const y = scrollY; await ecranActions(zone, ctx); scrollTo(0, y); };
  const url = (a, s = '') => `${ctx.base}/actions/${a.id}${s}`, trouver = (id) => d.actions.find((a) => a.id === id);
  const pourMoi = (a) => a.responsable === d.moi || a.responsable === TOUS;
  const carte = (a) => {
    const reprise = a.journal.findLast((j) => j.quoi === 'a_reprendre'), agir = a.statut === 'a_faire' && (gere ? !admin : pourMoi(a));
    return html`<li class="action ${ton(a)}" id="action-${a.id}"><div class="action-tete"><span class="delai">${delai(a)}</span><span class="qui ${a.responsable ? '' : 'libre'}">${nomResponsable(a.responsable)}${a.parti ? ' (n’est plus dans l’équipe)' : ''}</span></div>
      <b>${a.titre}</b>${a.source ? html`<small>${a.source}</small>` : html`<small>${ORIGINES[a.origine]}</small>`}
      ${reprise && a.statut === 'a_faire' ? html`<p class="mot"><b>${reprise.par} :</b> ${reprise.note || 'on continue ensemble, avec une nouvelle date.'}</p>` : ''}
      ${a.ressource && a.statut !== 'verifiee' ? (admin ? html`<small>Pour se former : ${a.ressource.titre}</small>` : html`<a class="texte" href="#${lienFormation(a.ressource.cle)}">${ico('fiche')} ${a.ressource.titre}</a>`) : ''}
      <div class="actions">${agir ? html`<button class="bouton petit" data-a="faite" data-id="${a.id}">C’est fait</button>` : ''}${gere && a.statut === 'faite' ? html`<button class="bouton petit" data-a="point" data-id="${a.id}">Faire le point</button>` : ''}
        ${gere && a.statut === 'a_faire' && (!a.responsable || a.parti) ? html`<button class="bouton doux petit" data-a="modifier" data-id="${a.id}">Confier</button>` : ''}<button class="texte" data-a="voir" data-id="${a.id}">Détail</button></div></li>`;
  };
  const groupe = (titre, liste, note, classe = '') => (liste.length ? html`<section class="groupe ${classe}"><h2>${titre} <span>${liste.length}</span></h2>${note ? html`<p class="note">${note}</p>` : ''}<ul class="plan">${liste.map(carte)}</ul></section>` : '');
  const l = d.actions, aFaire = l.filter((a) => a.statut === 'a_faire'), faites = l.filter((a) => a.statut === 'faite'), enPlace = l.filter((a) => a.statut === 'verifiee');
  const barre = l.length ? html`<div class="jauge plan-jauge" role="img" aria-label="${enPlace.length} en place, ${faites.length} faites, sur ${l.length}"><i style="width:${(enPlace.length / l.length) * 100}%"></i><i class="faites" style="width:${(faites.length / l.length) * 100}%"></i></div><p class="legende"><span><i class="carre applique"></i> ${enPlace.length} en place</span><span><i class="carre connu"></i> ${pluriel(faites.length, 'faite')}, à partager</span><span><i class="carre reste"></i> ${aFaire.length} à faire</span></p>` : '';
  const vide = bulle(ctx.mascotte, html`<p>${admin ? 'Le plan est vide. À la fin d’un audit, touchez « Créer les actions à suivre » : chaque point à travailler arrive ici.' : gere ? 'Le plan est vide. Il se remplira avec le prochain audit d’Edith. Vous pouvez aussi ajouter vos propres actions.' : 'Aucune action pour l’instant. Elles arriveront après la visite d’Edith.'}</p>`);
  const corps = !l.length ? vide : ctx.role === 'equipe'
    ? html`${groupe('Pour vous', aFaire.filter((a) => a.responsable === d.moi)) || html`<p class="etiquette">Rien ne vous est confié en ce moment.</p>`}${groupe('Toute l’équipe', aFaire.filter((a) => a.responsable === TOUS))}${groupe('Vos collègues s’en chargent', aFaire.filter((a) => !pourMoi(a)))}${groupe('Faites, on en parle ensemble', faites)}${groupe('En place', enPlace)}`
    : html`${admin ? groupe('À partager avec l’équipe', faites, 'L’équipe a mené ces actions. Prenez un moment ensemble pour voir ce qui a changé et ce qui aiderait encore.') : ''}${groupe('En retard', aFaire.filter((a) => a.retard), '', 'urgent')}${groupe('À faire', aFaire.filter((a) => !a.retard))}${admin ? '' : groupe('Faites, à partager en équipe', faites, 'Faites le point avec l’équipe, ou avec Edith à sa prochaine visite.')}${groupe('En place', enPlace)}`;
  afficher(zone, html`${ctx.role === 'equipe' ? html`<header class="titre"><h1>Nos actions</h1><p>Ce que la crèche a décidé d’améliorer. Quand une action est faite, on prend un moment ensemble pour en parler.</p></header>` : ''}<div class="recus"></div>
    ${l.length || gere ? html`<section class="bloc">${ctx.role === 'equipe' ? '' : html`<div class="entete"><h2>Plan d’actions</h2><button class="texte" data-a="ajouter">${ico('plus')} Ajouter une action</button></div>`}${barre}${gere ? html`<div class="pdf"></div>` : ''}</section>` : ''}${corps}`, {
    ajouter: () => ajouterAction({ base: ctx.base, personnes: d.personnes, formations: d.formations, apres: recharger }),
    faite: ({ id }) => {
      const a = trouver(id), f = fenetre('C’est fait ?', html`<p class="retenir">${a.titre}</p><form data-f="ok"><label for="fn">Ce qui a changé, en une phrase (facultatif)</label><textarea id="fn" name="note" rows="2" maxlength="500" placeholder="Ex. : une chaise d’adulte est restée à chaque table toute la semaine"></textarea><p class="note">Visible de l’équipe, de la direction et d’Edith. N’écrivez pas de nom d’enfant.</p><button class="bouton">Oui, c’est fait</button></form>`, {
        ok: async (x) => { await api('POST', url(a, '/faite'), x); f.fermer(); await recharger(); message('Bravo ! Vous pourrez en parler ensemble à la prochaine occasion.'); } });
    },
    point: ({ id }) => {
      const a = trouver(id), dit = a.journal.findLast((j) => j.quoi === 'faite');
      const f = fenetre('Faire le point ensemble', html`<p class="retenir">${a.titre}</p>${dit ? html`<p class="etiquette">${dit.par}, le ${dateFr(dit.le.slice(0, 10))}${dit.note ? ` : ${dit.note}` : ''}</p>` : ''}
        <form data-f="ok"><fieldset class="simple"><legend>Ce que vous retenez ensemble</legend><label class="radio"><input type="radio" name="constat" value="acquis" required data-c="choix"> C’est en place</label><label class="radio"><input type="radio" name="constat" value="a_reprendre" data-c="choix"> On continue</label></fieldset>
        <div class="reprise" hidden><label for="vd">Nouvelle date</label><input id="vd" type="date" name="echeance" min="${jourLocal()}" value="${jourLocal(30)}"></div><label for="vn">Un mot pour l’équipe (facultatif)</label><textarea id="vn" name="note" rows="2" maxlength="500"></textarea><button class="bouton">Enregistrer</button></form>`, {
        choix: (c) => { f.corps.querySelector('.reprise').hidden = c.value !== 'a_reprendre'; },
        ok: async (x) => { await api('POST', url(a, '/point'), x); f.fermer(); await recharger(); message(x.constat === 'acquis' ? 'C’est en place, bravo à l’équipe.' : 'On continue. L’équipe voit votre mot et la nouvelle date.'); } });
    },
    voir: ({ id }) => voir(trouver(id)), modifier: ({ id }) => modifier(trouver(id)),
  });

  function voir(a) {
    const f = fenetre('L’action en détail', html`<p class="retenir">${a.titre}</p><dl><dt>Responsable</dt><dd>${nomResponsable(a.responsable)}</dd><dt>Échéance</dt><dd>${dateCourte(a.echeance)}</dd>${a.source ? html`<dt>Point de départ</dt><dd>${a.source}</dd>` : ''}${a.constat ? html`<dt>Observation</dt><dd>${a.constat}</dd>` : ''}${a.ressource ? html`<dt>Formation</dt><dd>${a.ressource.titre}</dd>` : ''}</dl>
      <h3>Historique</h3><ol class="journal">${a.journal.map((j) => html`<li><b>${QUOI[j.quoi]}</b> par ${j.par}, le ${dateCourte(j.le.slice(0, 10))}${j.note ? html`<p>${j.note}</p>` : ''}</li>`)}</ol>
      <div class="actions">${gere && a.statut !== 'verifiee' ? html`<button class="bouton doux" data-a="modifier">Modifier</button>` : ''}${a.statut === 'faite' && (gere || pourMoi(a)) && !admin ? html`<button class="texte" data-a="rouvrir">Finalement, ce n’est pas fait</button>` : ''}${admin || (gere && ['direction', 'familles'].includes(a.origine) && a.statut !== 'verifiee') ? html`<button class="texte" data-a="supprimer">Supprimer</button>` : ''}</div>`, {
      modifier: () => { f.fermer(); modifier(a); },
      rouvrir: async () => { await api('POST', url(a, '/rouvrir')); f.fermer(); await recharger(); message('L’action est de nouveau à faire.'); },
      supprimer: async () => { if (!await confirmer('Supprimer cette action ?', 'Son historique disparaît aussi.', 'Supprimer')) return; await api('DELETE', url(a)); f.fermer(); await recharger(); message('Action supprimée.'); },
    });
  }
  function modifier(a) {
    const libre = admin || ['direction', 'familles'].includes(a.origine);
    const f = fenetre('Modifier l’action', html`<form data-f="ok">${libre ? html`<label for="mt">Action</label><textarea id="mt" name="titre" rows="2" required maxlength="300">${a.titre}</textarea>` : html`<p class="retenir">${a.titre}</p>`}
      <div class="deux"><div><label for="mr">Qui s’en charge ?</label>${choixPersonne('mr', 'responsable', d.personnes, a.responsable)}</div><div><label for="me">Pour quand ?</label><input id="me" type="date" name="echeance" value="${a.echeance}" required></div></div>
      <label for="mf">Pour se former</label>${choixFormation('mf', 'ressource', d.formations, a.ressource?.cle)}<button class="bouton">Enregistrer</button></form>`, {
      ok: async (x) => { await api('PATCH', url(a), x); f.fermer(); await recharger(); message('Enregistré.'); } });
  }
  if (gere && l.length) zonePdf(zone.querySelector('.pdf'))(pdfActions(l, ctx.creche));
  if (admin) await montrerRecus(zone.querySelector('.recus'), ctx, d, recharger);
}

const etatPdf = (a) => ({ a_faire: a.retard ? 'En retard' : 'À faire', faite: 'Faite, à partager', verifiee: 'En place' })[a.statut];
export const lignesPlan = (l) => l.map((a) => [{ stack: [{ text: a.titre, bold: true }, ...(a.source ? [{ text: a.source, color: '#4d635b', fontSize: 7.5 }] : []), ...(a.constat ? [{ text: a.constat, fontSize: 7.5 }] : [])] }, nomResponsable(a.responsable), dateCourte(a.echeance), etatPdf(a)]);
export const COLONNES_PLAN = [['Action', '*'], ['Responsable', 78], ['Échéance', 56], ['État', 82]];
const pdfActions = (l, creche) => ({ titre: 'Plan d’actions', creche, detail: `${pluriel(l.length, 'action')}, dont ${l.filter((a) => a.statut === 'verifiee').length} en place, au ${dateFr(jourLocal(), { day: 'numeric', month: 'long', year: 'numeric' })}.`, nom: `plan-actions-${jourLocal()}`, colonnes: COLONNES_PLAN,
  lignes: [['À faire', l.filter((a) => a.statut === 'a_faire')], ['Faites, à partager ensemble', l.filter((a) => a.statut === 'faite')], ['En place', l.filter((a) => a.statut === 'verifiee')]].flatMap(([t, x]) => (x.length ? [[t], ...lignesPlan(x)] : [])) });

// ---------- Audits envoyés par l'outil d'audit, sur le même appareil ----------
const CLE = 'audits-a-suivre';
export const envois = {
  lire() { try { const l = JSON.parse(localStorage.getItem(CLE)); return Array.isArray(l) ? l.filter((x) => x?.audit && Array.isArray(x.points) && Array.isArray(x.axes)) : []; } catch { return []; } },
  retirer(audit) { try { localStorage.setItem(CLE, JSON.stringify(envois.lire().filter((x) => x.audit !== audit))); } catch { /* stockage bloqué */ } },
  rattacher(audit, id) { try { localStorage.setItem(CLE, JSON.stringify(envois.lire().map((x) => (x.audit === audit ? { ...x, crecheId: id } : x)))); } catch { /* idem */ } },
};
/** La crèche d'un envoi : son identifiant, sinon la seule qui porte le même nom. */
export function crecheDe(envoi, creches) {
  const nom = (s) => s.trim().toLocaleLowerCase('fr'), memes = creches.filter((k) => nom(k.nom) === nom(envoi.creche));
  return creches.find((k) => k.id === envoi.crecheId) ?? (memes.length === 1 ? memes[0] : null);
}
async function montrerRecus(zone, ctx, d, recharger) {
  const miens = envois.lire().filter((x) => crecheDe(x, ctx.toutes)?.id === ctx.id);
  if (!miens.length) return;
  afficher(zone, miens.map((x) => html`<section class="bloc recu-audit"><h2>Audit du ${dateFr(x.date)}</h2><p>${x.points.length ? `${pluriel(x.points.length, 'point à travailler', 'points à travailler')}. Transformez-les en actions, avec une responsable et une date.` : 'Aucun point noté 1 ou 2. Enregistrez ses résultats pour le projet d’évaluation.'}</p>
    <div class="actions"><button class="bouton" data-a="preparer" data-id="${x.audit}">${x.points.length ? 'Préparer les actions' : 'Enregistrer les résultats'}</button><button class="texte" data-a="ignorer" data-id="${x.audit}">Ne pas utiliser</button></div></section>`), {
    ignorer: async ({ id }) => { if (await confirmer('Ne pas utiliser cet audit ici ?', 'L’audit reste intact dans l’outil d’audit. Vous pourrez l’envoyer de nouveau.', 'Ne pas l’utiliser')) { envois.retirer(id); await recharger(); } },
    preparer: ({ id }) => preparer(miens.find((x) => x.audit === id)),
  });
  async function envoyer(x, liste) {
    const { ajoutees } = await api('POST', `${ctx.base}/evaluations`, { audit: x.audit, le: x.date, moyenne: x.moyenne, criteres: x.criteres, axes: x.axes, forts: x.forts, actions: liste });
    envois.retirer(x.audit); await recharger(); message(ajoutees ? `${pluriel(ajoutees, 'action ajoutée', 'actions ajoutées')} au plan.` : 'Résultats de l’audit enregistrés.');
  }
  function preparer(x) {
    if (!x.points.length) return envoyer(x, []);
    // Un critère déjà suivi par une action ouverte n'est pas proposé deux fois.
    const suivi = (c) => d.actions.find((a) => a.ref?.startsWith('audit:') && a.ref.split(':')[2] === c && (a.statut !== 'verifiee' || a.ref === `audit:${x.audit}:${c}`));
    const f = fenetre('Des observations aux actions', html`<p class="note">Le texte proposé reprend le critère. Remplacez-le par ce que l’équipe va vraiment faire. Décochez ce que vous ne suivrez pas.</p><form data-f="ok" class="preparation">${x.points.map((p, i) => { const s = suivi(p.critere); return html`<fieldset class="point ${s ? 'ecarte' : ''}"><legend><label class="radio"><input type="checkbox" name="oui${i}" data-c="garder" ${s ? '' : html`checked`}><span><b class="rond-note n${p.niveau}">${p.niveau}</b> ${p.libelle}</span></label></legend>
        ${s ? html`<p class="note">Déjà suivi dans le plan : ${s.titre}</p>` : ''}<div class="reglages-point" ${s ? html`hidden` : ''}>${p.commentaire ? html`<p class="etiquette">${p.commentaire}</p>` : ''}<label for="p${i}t">Que va-t-on faire ?</label><textarea id="p${i}t" name="t${i}" rows="2" maxlength="300">${p.libelle}</textarea>
        <div class="deux"><div><label for="p${i}r">Qui ?</label>${choixPersonne(`p${i}r`, `r${i}`, d.personnes)}</div><div><label for="p${i}e">Pour quand ?</label><input id="p${i}e" type="date" name="e${i}" min="${jourLocal()}" value="${jourLocal(p.niveau === 1 ? 30 : 60)}"></div></div>
        <label for="p${i}f">Pour se former${proposer(d.formations, `${p.libelle} ${p.moment}`) ? ', proposition à ajuster' : ''}</label>${choixFormation(`p${i}f`, `f${i}`, d.formations, proposer(d.formations, `${p.libelle} ${p.moment}`))}</div></fieldset>`; })}<div class="pied-fen"><button class="bouton grand">Enregistrer dans le plan</button></div></form>`, {
      garder: (c) => { c.closest('.point').querySelector('.reglages-point').hidden = !c.checked; },
      ok: async (v) => {
        const liste = x.points.flatMap((p, i) => (v[`oui${i}`] ? [{ critere: p.critere, source: `Audit du ${dateCourte(x.date)}, noté ${p.niveau} sur 4`, constat: [p.libelle, p.commentaire].filter(Boolean).join('. ').slice(0, 1000), titre: v[`t${i}`], responsable: v[`r${i}`], echeance: v[`e${i}`], ressource: v[`f${i}`] }] : []));
        await envoyer(x, liste); f.fermer();
      },
    });
  }
}
/** Sur « Mes crèches » : les audits dont on ne sait pas à quelle crèche les relier. */
export function vueARattacher(creches) {
  const l = envois.lire(), perdus = l.filter((x) => !crecheDe(x, creches)); if (!perdus.length) return '';
  return perdus.map((x) => html`<section class="bloc recu-audit"><h2>Audit de « ${x.creche} », le ${dateFr(x.date)}</h2>${creches.length ? html`<form data-f="rattacher" data-id="${x.audit}"><label for="ra${x.audit}">À quelle crèche le relier ?</label><select id="ra${x.audit}" name="creche" required><option value="">Choisir</option>${creches.map((k) => html`<option value="${k.id}">${k.nom}</option>`)}</select><button class="bouton">Continuer</button></form>` : html`<p>Créez d’abord cette crèche. L’audit vous attendra ici.</p>`}</section>`);
}
export const rattacher = ({ creche }, f) => { envois.rattacher(f.dataset.id, creche); aller(`creche.${creche}.actions`); };
