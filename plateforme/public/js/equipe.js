// Espace équipe : accueil, séances, auto-évaluation, quiz, vue de la direction.
import { afficher, aller, api, bulle, dateFr, etat, html, ico, mascotte3d, message, pluriel, sansComptes } from './outils.js';
import { ecranPersonnes } from './personnes.js';
import { TOUS, ecranActions } from './actions.js';
import { ecranControle } from './controle.js';
import { ecranFamilles } from './familles.js';
import { ecranProjet } from './projet.js';
import { ecranProtocolesGestion } from './protocoles.js';
import { tuilesStocks } from './fournitures.js';
import { NIVEAUX, vueSuivi } from './suivi.js';

const masc = () => etat.moi.creche.mascotte;

// La prochaine chose à faire, une seule à la fois.
function prochaine(d) {
  const p = d.programme; if (!p) return null;
  const { parcours, semaine } = p, fait = (s) => d.avancement[`seance:${parcours.id}:${s.semaine}`];
  if (semaine < 1) return { texte: `« ${parcours.titre} » commence bientôt. En attendant, faites un tour du côté des quiz.`, lien: 'savoir.quiz', bouton: 'Voir les quiz' };
  if (!d.autoeval.includes('debut') && semaine < parcours.semaines) return { texte: 'On commence par faire le point : quelques questions sur votre quotidien, sans bonne ni mauvaise réponse.', lien: 'autoeval.debut', bouton: 'Faire le point : mon auto-évaluation', duree: '3 minutes, anonyme' };
  if (semaine >= parcours.semaines && !d.autoeval.includes('fin')) return { texte: 'Le parcours se termine. Regardons ensemble ce qui a bougé.', lien: 'autoeval.fin', bouton: 'Faire le point final : mon auto-évaluation', duree: '3 minutes, anonyme' };
  const ouvertes = parcours.seances.filter((s) => s.semaine <= semaine), nouvelle = ouvertes.findLast((s) => !fait(s));
  if (nouvelle) return { texte: `${nouvelle.semaine === semaine ? 'Cette semaine' : `Séance de la semaine ${nouvelle.semaine}`} : ${nouvelle.titre.toLowerCase()}.`, lien: `seance.${nouvelle.semaine}`, bouton: 'Commencer la séance', duree: '10 minutes' };
  const geste = ouvertes.findLast((s) => fait(s)?.geste == null);
  if (geste) return { geste, texte: `Avez-vous pu essayer le geste de la semaine ? « ${geste.geste} »` };
  return { texte: 'Vous êtes à jour, bravo. La prochaine séance s’ouvrira la semaine suivante.', lien: 'savoir.quiz', bouton: 'Tester un quiz' };
}

export async function accueil(page, sortir) {
  const gere = etat.moi.compte.role === 'direction';
  const [d, s, h, pr, ac, at, st, co] = await Promise.all([api('GET', 'equipe/accueil'), api('GET', 'equipe/stock'), api('GET', 'equipe/hygiene'), api('GET', 'equipe/protocoles'), api('GET', 'equipe/actions'), api('GET', 'equipe/attestations'), api('GET', 'equipe/stock/responsables'), gere ? api('GET', 'equipe/controle') : null]);
  const nbProt = pr.groupes.reduce((t, g) => t + g.protocoles.length, 0), dits = Object.keys(pr.statuts).length, inconnus = Object.values(pr.statuts).filter((x) => x === 'non_connu').length;
  const ouvertes = ac.actions.filter((a) => a.statut === 'a_faire'), miennes = ouvertes.filter((a) => gere || a.responsable === ac.moi || a.responsable === TOUS), retard = miennes.filter((a) => a.retard).length, aConfier = gere ? ouvertes.filter((a) => !a.responsable).length : 0, aLire = at.versions.filter((v) => !v.atteste).length;
  const dates = co?.echeances.filter((e) => e.jours <= 30) ?? [], depassees = dates.filter((e) => e.jours < 0).length;
  const m = masc(), p = prochaine(d), prog = d.programme;
  const jeter = s.produits.filter((x) => x.jours < 0).length, vite = s.produits.filter((x) => x.jours >= 0 && x.jours <= 2).length;
  const jour = h.taches.filter((t) => t.frequence === 'jour'), total = jour.reduce((t, x) => t + x.fois, 0), faits = jour.reduce((t, x) => t + Math.min(x.fois, x.passages.length), 0);
  const repondre = async ({ v }) => { await api('PUT', 'equipe/avancement', { cle: `seance:${prog.parcours.id}:${p.geste.semaine}`, etat: { geste: v } }); await accueil(page, sortir); page.mascotte?.jouer(v === 'non' ? 'parler' : 'bravo'); message(v === 'non' ? 'Merci de l’avoir dit. Ce sera pour une prochaine fois.' : 'Un rondin de plus au barrage !'); };
  afficher(page, html`<section class="hero"><div class="scene"><canvas aria-hidden="true"></canvas></div>
      <div class="parole"><h1>Bonjour ${etat.moi.compte.prenom} !</h1><p>${p ? p.texte : `Je suis ${m.nom}. Votre parcours n’est pas encore lancé, mais les stocks et le nettoyage sont déjà prêts.`}</p>
        ${p?.geste ? html`<div class="choix-geste"><button class="bouton" data-a="geste" data-v="oui">Oui</button><button class="bouton doux" data-a="geste" data-v="partie">En partie</button><button class="bouton doux" data-a="geste" data-v="non">Pas encore</button></div>`
      : p ? html`<a class="bouton grand" href="#${p.lien}">${p.bouton} ${ico('suite')}</a>${p.duree ? html`<small>${p.duree}</small>` : ''}` : ''}</div></section>
    <div class="aujourdhui">
      <a class="etat-jour ${jeter ? 'urgent' : vite ? 'attention' : ''}" href="#stocks">${ico('stock')}<span><b>${jeter ? `${pluriel(jeter, 'produit')} à retirer` : vite ? `${pluriel(vite, 'produit')} à utiliser vite` : s.produits.length ? 'Stocks à jour' : 'Aucun produit enregistré'}</b><small>${jeter ? 'Date limite dépassée' : vite ? 'Dans les deux jours' : s.produits.length ? 'Rien d’urgent' : 'Ajoutez votre première livraison'}</small></span>${ico('suite')}</a>
      ${tuilesStocks(st.rayons, gere)}
      <a class="etat-jour" href="#hygiene">${ico('propre')}<span><b>${total ? (faits >= total ? 'Nettoyage du jour terminé' : `Nettoyage : ${faits} sur ${total}`) : 'Nettoyage à organiser'}</b><small>${total ? (faits >= total ? 'Merci à toute l’équipe' : `Encore ${pluriel(total - faits, 'passage')} aujourd’hui`) : 'La direction peut créer la liste'}</small></span>${ico('suite')}</a>
      ${ac.actions.length ? html`<a class="etat-jour ${retard ? 'urgent' : miennes.length && miennes[0].jours <= 7 ? 'attention' : ''}" href="#${gere ? 'qualite.actions' : 'actions'}">${ico('drapeau')}<span><b>${retard ? `${pluriel(retard, 'action')} en retard` : aConfier ? `${pluriel(aConfier, 'action')} à confier` : miennes.length ? (gere ? `${pluriel(miennes.length, 'action')} en cours` : `${pluriel(miennes.length, 'action')} pour vous`) : 'Actions à jour'}</b><small>${miennes.length ? `La prochaine : ${dateFr(miennes[0].echeance)}` : 'Rien à faire de votre côté'}</small></span>${ico('suite')}</a>` : ''}
      ${dates.length ? html`<a class="etat-jour ${depassees ? 'urgent' : 'attention'}" href="#qualite.controle">${ico('calendrier')}<span><b>${depassees ? `${pluriel(depassees, 'vérification')} en retard` : `${pluriel(dates.length, 'vérification')} à prévoir`}</b><small>${dates[0].nom}</small></span>${ico('suite')}</a>` : ''}
      <a class="etat-jour" href="#savoir.protocoles">${ico('audit')}<span><b>${aLire ? `${pluriel(aLire, 'protocole')} à lire` : dits < nbProt ? `Protocoles : ${dits} sur ${nbProt}` : inconnus ? `${pluriel(inconnus, 'protocole')} à découvrir` : 'Tous les protocoles connus'}</b><small>${aLire ? 'Attestez votre lecture' : dits < nbProt ? 'Dites ceux que vous connaissez' : inconnus ? 'Ceux que vous ne connaissez pas encore' : 'Merci d’avoir répondu'}</small></span>${ico('suite')}</a></div>
    ${d.revue && !sansComptes() ? html`<p class="conseil"><b>Qui travaille encore ici ?</b> La liste des accès n’a pas été relue depuis trois mois. <a class="texte" href="#qualite.personnes">Relire la liste</a></p>` : ''}
    ${prog && prog.semaine >= 1 ? chemin(d) : ''}
    ${prog?.objectifs.length ? html`<section class="bloc"><h2>Ce que nous voulons ensemble</h2><ul class="objectifs">${prog.objectifs.map((o) => html`<li>${o}</li>`)}</ul></section>` : ''}
    ${sansComptes() ? '' : html`<button class="discret mobile" data-a="sortir">${etat.moi.compte.prenom}, quitter mon espace</button>`}`, { geste: repondre, sortir });
  mascotte3d(page.querySelector('canvas'), m, { decor: true }).then((x) => { if (!x) return; page.mascotte = x; x.progres(d.collectif?.part ?? 0); x.jouer('saluer'); });
}

function chemin(d) {
  const { parcours, semaine } = d.programme;
  const etapes = Array.from({ length: parcours.semaines }, (_, i) => {
    const n = i + 1, s = parcours.seances.find((x) => x.semaine === n), a = s && d.avancement[`seance:${parcours.id}:${n}`], moment = n === 1 ? 'debut' : 'fin';
    if (s) return { n, titre: s.titre, fait: Boolean(a), detail: a ? (a.geste && a.geste !== 'non' ? 'Geste essayé' : 'Séance vue') : null, lien: `seance.${n}` };
    const f = d.autoeval.includes(moment); return { n, titre: n === 1 ? 'Faire le point : mon auto-évaluation' : 'Faire le point final : mon auto-évaluation', fait: f, detail: f ? 'Répondu' : null, lien: f ? null : `autoeval.${moment}` };
  });
  return html`<section class="bloc"><div class="entete"><h2>${parcours.titre}</h2><p>${semaine > parcours.semaines ? 'Parcours terminé' : `Semaine ${semaine} sur ${parcours.semaines}`}</p></div>
    <ol class="chemin">${etapes.map((e) => { const ouvert = e.n <= semaine && e.lien, c = html`<i>${e.fait ? ico('ok') : e.n}</i><span><b>${e.titre}</b><small>${e.detail ?? (e.n > semaine ? `Semaine ${e.n}` : e.n === semaine ? 'Cette semaine' : 'À rattraper')}</small></span>`;
    return html`<li class="${e.fait ? 'fait' : e.n === semaine ? 'ici' : e.n > semaine ? 'futur' : ''}">${ouvert ? html`<a href="#${e.lien}">${c}</a>` : html`<div>${c}</div>`}</li>`; })}</ol>
    <p class="note">${masc().nom} ajoute un rondin au barrage quand l’équipe avance : ${Math.round(d.collectif.part * 100)} % du chemin, ${pluriel(d.collectif.gestes, 'geste essayé', 'gestes essayés')}.</p></section>`;
}

// ---------- Étapes plein écran ----------
export function etapes(appli, titre, i, n, contenu, actions) {
  afficher(appli, html`<div class="plein"><header><button class="rond" data-a="quitter" aria-label="Quitter">${ico('croix')}</button><div class="avance" role="progressbar" aria-label="${titre}" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${i}"><i style="width:${(i / n) * 100}%"></i></div></header><main>${contenu}</main></div>`, { quitter: () => aller('accueil'), ...actions });
  scrollTo(0, 0);
}
function fin(appli, titre, texte, bouton = 'Retour à l’accueil', lien = 'accueil') {
  afficher(appli, html`<div class="plein fin"><main><div class="scene"><canvas></canvas></div><h1>${titre}</h1><p>${texte}</p><a class="bouton grand" href="#${lien}">${bouton}</a></main></div>`, {});
  mascotte3d(appli.querySelector('canvas'), masc(), {}).then((m) => m?.jouer('bravo'));
}

export async function seance(appli, n) {
  const d = await api('GET', 'equipe/accueil'), p = d.programme, s = p?.parcours.seances.find((x) => String(x.semaine) === n);
  if (!s || s.semaine > p.semaine) return aller('accueil', { remplacer: true });
  const vus = new Set();
  const pas = [
    () => [html`<h1>${s.titre}</h1>${bulle(masc(), html`<p>${s.situation}</p>`)}<p class="consigne">Prenez un instant pour vous représenter la scène.</p>`, 'Que feriez-vous ?'],
    () => [html`<h1>Que feriez-vous ?</h1><p class="consigne">Touchez une réaction pour voir ce qu’elle produit. Il n’y a pas de note.</p>
      <ul class="reactions">${s.reactions.map((r, k) => html`<li><button data-a="voir" data-k="${k}" aria-expanded="${vus.has(k)}">${r.texte}</button>${vus.has(k) ? html`<p>${r.retour}</p>` : ''}</li>`)}</ul>`, 'Continuer', vus.size === 0],
    () => [html`<h1>À discuter ensemble</h1><ul class="echanges">${s.echanges.map((e) => html`<li>${e}</li>`)}</ul><p class="consigne">Vous êtes seul·e devant l’écran ? Gardez une question pour la prochaine réunion.</p>`, 'Continuer'],
    () => [html`<h1>À retenir</h1><p class="retenir">${s.retenir}</p><div class="geste"><h2>Le geste de la semaine</h2><p>${s.geste}</p></div>`, 'J’ai compris, je vais essayer'],
  ];
  const montrer = (i) => {
    const [c, b, bloque] = pas[i]();
    etapes(appli, s.titre, i + 1, pas.length, html`${c}<div class="pied">${i ? html`<button class="bouton doux" data-a="avant">Retour</button>` : ''}<button class="bouton grand" data-a="apres" ${bloque ? html`disabled` : ''}>${b}</button></div>`, {
      avant: () => montrer(i - 1), voir: ({ k }) => { vus.has(+k) ? vus.delete(+k) : vus.add(+k); montrer(i); },
      apres: async () => {
        if (i < pas.length - 1) return montrer(i + 1);
        const cle = `seance:${p.parcours.id}:${s.semaine}`;
        if (!d.avancement[cle]) await api('PUT', 'equipe/avancement', { cle, etat: {} });
        fin(appli, 'Bien joué !', `Essayez le geste cette semaine : ${masc().nom} vous demandera comment ça s’est passé.`);
      },
    });
  };
  montrer(0);
}

export async function autoeval(appli, moment) {
  const d = await api('GET', 'equipe/accueil'), c = d.programme?.parcours.criteres;
  if (!c || !['debut', 'fin'].includes(moment) || d.autoeval.includes(moment)) return aller('accueil', { remplacer: true });
  const rep = {};
  const montrer = (i) => etapes(appli, 'Faire le point : mon auto-évaluation', i, c.length, i < 0 ? '' : html`<p class="compteur">Question ${i + 1} sur ${c.length}</p><h1>${c[i].question}</h1>${c[i].repere ? html`<p class="consigne">${c[i].repere}</p>` : ''}
    <div class="niveaux">${NIVEAUX.map((t, k) => html`<button data-a="choisir" data-v="${k + 1}" aria-pressed="${rep[c[i].id] === k + 1}"><i>${Array.from({ length: k + 1 }, () => html`<b></b>`)}</i>${t}</button>`)}</div>
    <div class="pied">${i ? html`<button class="bouton doux" data-a="avant">Retour</button>` : ''}<p class="note">Vos réponses sont enregistrées sans votre nom.</p></div>`, {
    avant: () => montrer(i - 1),
    choisir: async ({ v }) => {
      rep[c[i].id] = Number(v);
      if (i < c.length - 1) return montrer(i + 1);
      await api('POST', 'equipe/autoeval', { moment, reponses: rep });
      fin(appli, 'Merci !', 'Votre regard compte autant que celui des autres. Les résultats se liront en équipe, jamais un par un.');
    },
  });
  montrer(0);
}

// ---------- Quiz ----------
export async function quiz(appli, id) {
  const q = await api('GET', `equipe/quiz/${encodeURIComponent(id)}`); let score = 0;
  const montrer = (i, choix) => {
    const x = q.questions[i], repondu = choix != null;
    etapes(appli, q.titre, i + (repondu ? 1 : 0), q.questions.length, html`<p class="compteur">${q.titre}, ${i + 1} sur ${q.questions.length}</p><h1>${x.question}</h1>
      <div class="choix">${x.choix.map((c, k) => html`<button data-a="choisir" data-k="${k}" ${repondu ? html`disabled` : ''} class="${repondu && k === x.reponse ? 'juste' : repondu && k === choix ? 'faux' : ''}">${c}${repondu && k === x.reponse ? ico('ok') : ''}</button>`)}</div>
      ${repondu ? html`${bulle(masc(), html`<p><b>${choix === x.reponse ? 'C’est ça !' : 'Pas tout à fait.'}</b> ${x.precision}</p>`)}<div class="pied"><button class="bouton grand" data-a="suite">${i < q.questions.length - 1 ? 'Question suivante' : 'Voir mon résultat'}</button></div>` : ''}`, {
      quitter: () => aller('savoir.quiz'),
      choisir: ({ k }) => { if (+k === x.reponse) score++; montrer(i, +k); },
      suite: async () => {
        if (i < q.questions.length - 1) return montrer(i + 1);
        await api('PUT', 'equipe/avancement', { cle: `quiz:${id}`, etat: { score } });
        const part = score / q.questions.length;
        fin(appli, `${score} sur ${q.questions.length}`, part === 1 ? 'Tout juste ! Vous pouvez aider les collègues.' : part >= 0.6 ? 'De bonnes bases. Rejouez dans quelques jours pour ancrer le reste.' : 'C’est en rejouant qu’on retient. Parlez-en avec une collègue, puis retentez.', 'Autres quiz', 'savoir.quiz');
      },
    });
    if (repondu) appli.querySelector('.guide')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  montrer(0);
}

// ---------- La démarche qualité, pour la direction ----------
const VUES = { actions: ['Actions', ecranActions], familles: ['Familles', ecranFamilles], protocoles: ['Protocoles', ecranProtocolesGestion], controle: ['Contrôle', ecranControle], projet: ['Projet d’évaluation', ecranProjet], equipe: ['Équipe', ecranEquipe], personnes: ['Arrivées et départs', (vue) => ecranPersonnes(vue, { base: 'direction', creche: etat.moi.creche })] };
export async function qualite(page, onglet) {
  const liste = Object.entries(VUES).filter(([x]) => x !== 'personnes' || !sansComptes()), o = liste.some(([x]) => x === onglet) ? onglet : 'actions';
  afficher(page, html`<header class="titre"><h1>Qualité</h1></header><nav class="sous-menu" aria-label="Qualité">${liste.map(([x, [t]]) => html`<a href="#qualite.${x}" ${x === o ? html`aria-current="page"` : ''}>${t}</a>`)}</nav><div id="vue"></div>`, {});
  page.querySelector('.sous-menu [aria-current]').scrollIntoView({ block: 'nearest', inline: 'center' });
  await VUES[o][1](page.querySelector('#vue'), { base: 'equipe', totaux: 'direction/protocoles', role: 'direction', creche: etat.moi.creche.nom, mascotte: masc(),
    liens: { actions: 'qualite.actions', familles: 'qualite.familles', protocoles: 'qualite.protocoles', projet: 'qualite.projet', equipe: 'qualite.equipe', hygiene: 'hygiene', stocks: 'stocks', audit: null } });
}
async function ecranEquipe(vue) {
  afficher(vue, html`<p class="note">Des résultats d’équipe uniquement. Personne ne voit les réponses ou les scores d’une personne, vous compris.</p>${vueSuivi(await api('GET', 'direction'), masc())}`, {});
}
export const mesActions = (page) => ecranActions(page, { base: 'equipe', role: 'equipe', creche: etat.moi.creche.nom, mascotte: masc() });
