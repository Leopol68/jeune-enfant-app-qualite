// Prêt pour un contrôle ? Les preuves au même endroit, et ce qui arrive à échéance.
import { afficher, api, confirmer, dateCourte, dateFr, fenetre, html, ico, jourLocal, message, pluriel } from './outils.js';
import { zonePdf } from './pdf.js';

// Point de départ à adapter. Le rythme proposé n'est pas une règle : il dépend du bâtiment, du matériel et des textes applicables.
const MODELE = [
  ['Vérification des extincteurs', 12], ['Exercice d’évacuation', 6], ['Exercice de mise en sûreté', 12], ['Vérification de l’installation électrique', 12], ['Vérification du chauffage et de la ventilation', 12],
  ['Contrôle de l’eau chaude (légionelles)', 12], ['Contrôle des jeux extérieurs', 12], ['Formation aux gestes d’urgence', 24], ['Document unique des risques professionnels', 12], ['Attestation d’assurance', 12], ['Règlement de fonctionnement relu', 60], ['Projet d’établissement relu', 60],
];
const RYTHME = (m) => (m === 1 ? 'chaque mois' : m === 12 ? 'chaque année' : m % 12 === 0 ? `tous les ${m / 12} ans` : `tous les ${m} mois`);
const PROCHE = 30;

export async function ecranControle(zone, ctx) {
  const d = await api('GET', `${ctx.base}/controle`), recharger = async () => { const y = scrollY; await ecranControle(zone, ctx); scrollTo(0, y); }, url = (s = '') => `${ctx.base}/echeances${s}`;
  const sans = d.protocoles.filter((p) => !p.version).length, vieux = d.protocoles.filter((p) => p.a_revoir).length, depasse = d.echeances.filter((e) => e.jours < 0).length, bientot = d.echeances.filter((e) => e.jours >= 0 && e.jours <= PROCHE).length;
  const manque = d.attendues - d.recues, ouvres = Array.from({ length: 30 }, (_, i) => new Date(Date.parse(d.jour) - i * 864e5).getUTCDay()).filter((j) => j && j < 6).length;
  const ph = d.stocks.find((x) => x.id === 'pharmacie'), perimes = d.stocks.filter((x) => x !== ph).reduce((t, x) => t + x.perimes, 0), libres = d.stocks.filter((x) => !x.responsable);
  // [état, titre, détail, lien] ; « ok », « attention » ou « urgent »
  const points = [
    [sans ? 'urgent' : vieux ? 'attention' : 'ok', 'Protocoles', sans ? `${pluriel(sans, 'protocole')} sans version datée` : vieux ? `${pluriel(vieux, 'protocole')} à relire` : 'Tous datés et à jour', ctx.liens.protocoles],
    [!d.attendues ? 'attention' : manque ? 'attention' : 'ok', 'Lectures attestées', !d.attendues ? 'Datez d’abord vos protocoles' : manque ? `${d.recues} sur ${d.attendues} attendues` : 'Toute l’équipe a attesté', ctx.liens.protocoles],
    [depasse ? 'urgent' : bientot || !d.echeances.length ? 'attention' : 'ok', 'Vérifications', !d.echeances.length ? 'Liste à créer' : depasse ? `${pluriel(depasse, 'date dépassée', 'dates dépassées')}` : bientot ? `${bientot} à prévoir ce mois-ci` : 'Tout est à jour', '*echeances'],
    [d.nettoyage.jours < ouvres / 2 ? 'attention' : 'ok', 'Registre de nettoyage', `Signé ${pluriel(d.nettoyage.jours, 'jour')} sur les 30 derniers`, ctx.liens.hygiene],
    [perimes ? 'urgent' : libres.length ? 'attention' : 'ok', 'Stocks', perimes ? `${pluriel(perimes, 'produit')} à retirer` : libres.length ? `${pluriel(libres.length, 'stock')} sans responsable` : 'Aucune date dépassée', `${ctx.liens.stocks}.${(perimes ? d.stocks.find((x) => x.perimes && x.id !== 'pharmacie') : libres[0])?.id ?? 'repas'}`],
    [ph.perimes ? 'urgent' : !ph.utilise || ph.controle.a_faire || ph.manques ? 'attention' : 'ok', 'Pharmacie', !ph.utilise ? 'Liste à créer' : ph.perimes ? `${pluriel(ph.perimes, 'article périmé', 'articles périmés')}` : ph.controle.a_faire ? (ph.controle.dernier ? `Dernier point le ${dateCourte(ph.controle.dernier.le)}` : 'Premier point à faire') : ph.manques ? `${pluriel(ph.manques, 'article')} à racheter` : `Point fait le ${dateCourte(ph.controle.dernier.le)} par ${ph.controle.dernier.par}`, `${ctx.liens.stocks}.pharmacie`],
    [d.actions.retard ? 'urgent' : d.actions.total ? 'ok' : 'attention', 'Plan d’actions', d.actions.retard ? `${pluriel(d.actions.retard, 'action')} en retard` : d.actions.total ? `${pluriel(d.actions.verifiees, 'action vérifiée', 'actions vérifiées')} sur ${d.actions.total}` : 'Encore vide', ctx.liens.actions],
    [!d.projet || d.projet.a_revoir ? 'attention' : 'ok', 'Projet d’évaluation', !d.projet ? 'Pas encore adopté' : d.projet.a_revoir ? 'Adopté il y a plus de cinq ans' : `Adopté le ${dateFr(d.projet.adopte_le, { day: 'numeric', month: 'long', year: 'numeric' })}`, ctx.liens.projet],
  ];
  const prets = points.filter((p) => p[0] === 'ok').length;
  afficher(zone, html`<section class="bloc"><div class="entete"><h2>Prêt pour un contrôle ?</h2><p>${prets} sur ${points.length} en ordre</p></div>
      <ul class="points">${points.map(([e, t, x, lien]) => { const c = html`<i>${ico(e === 'ok' ? 'ok' : 'alerte')}</i><span><b>${t}</b><small>${x}</small></span>${ico('suite')}`; return html`<li class="${e}">${lien[0] === '*' ? html`<button data-a="descendre" data-id="${lien.slice(1)}">${c}</button>` : html`<a href="#${lien}">${c}</a>`}</li>`; })}</ul>
      <div class="pdf"></div><p class="note">Ce tableau aide à préparer la visite. Il ne remplace ni les originaux, ni l’avis de la PMI.</p></section>
    <section class="bloc" id="echeances"><div class="entete"><h2>Vérifications à ne pas manquer</h2>${d.echeances.length ? html`<button class="texte" data-a="ajouter">${ico('plus')} Ajouter</button>` : ''}</div>
      ${d.echeances.length ? html`<ul class="echeances">${d.echeances.map((e) => html`<li class="${e.jours < 0 ? 'urgent' : e.jours <= PROCHE ? 'attention' : ''}"><div><b>${e.nom}</b><small>${e.jours < 0 ? `Dépassée depuis le ${dateCourte(e.prochaine)}` : `Avant le ${dateCourte(e.prochaine)}`}, ${RYTHME(e.mois)}</small>${e.faites[0] ? html`<small>Dernière fois le ${dateCourte(e.faites[0].le)}${e.faites[0].preuve ? `, ${e.faites[0].preuve}` : ''}</small>` : ''}</div><button class="bouton petit ${e.jours > PROCHE ? 'doux' : ''}" data-a="faite" data-id="${e.id}" aria-label="C’est fait : ${e.nom}">C’est fait</button><button class="texte" data-a="modifier" data-id="${e.id}" aria-label="Modifier : ${e.nom}">Modifier</button></li>`)}</ul>`
      : html`<p>Extincteurs, exercices, documents à relire : notez les dates une fois, l’appli vous prévient.</p><div class="actions"><button class="bouton" data-a="modele">Partir d’une liste courante</button><button class="bouton doux" data-a="ajouter">Ajouter à la main</button></div>`}</section>`, {
    descendre: ({ id }) => zone.querySelector(`#${id}`).scrollIntoView({ behavior: 'smooth' }),
    ajouter: () => editer(), modifier: ({ id }) => editer(d.echeances.find((e) => e.id === id)),
    modele: () => {
      const f = fenetre('Vos vérifications', html`<p class="conseil">Les rythmes proposés sont des repères, pas des règles. Vérifiez ceux de vos contrats, de votre commission de sécurité et de la PMI.</p><form data-f="ok"><ul class="reglage-taches">${MODELE.map(([n, m], i) => html`<li><label class="radio"><input type="checkbox" name="c${i}" checked> <span><b>${n}</b><small>${RYTHME(m)}</small></span></label><input type="date" name="d${i}" aria-label="Prochaine date : ${n}" value="${jourLocal(30)}" required></li>`)}</ul><p class="note">Indiquez la prochaine date de chacune.</p><button class="bouton">Créer la liste</button></form>`, {
        ok: async (v) => { const l = MODELE.flatMap(([nom, mois], i) => (v[`c${i}`] ? [{ nom, mois, prochaine: v[`d${i}`] }] : [])); await api('POST', url(), { echeances: l }); f.fermer(); await recharger(); message('Liste créée.'); } });
    },
    faite: ({ id }) => {
      const e = d.echeances.find((x) => x.id === id), f = fenetre(e.nom, html`<form data-f="ok"><label for="fl">Faite le</label><input id="fl" name="le" type="date" max="${jourLocal()}" value="${jourLocal()}" required><label for="fp">La preuve (facultatif)</label><input id="fp" name="preuve" maxlength="200" placeholder="N° de rapport, entreprise, classeur"><p class="note">La prochaine date sera calculée : ${RYTHME(e.mois)}.</p><button class="bouton">Enregistrer</button></form>
        ${e.faites.length ? html`<h3>Historique</h3><ol class="journal">${e.faites.map((x) => html`<li><b>${dateCourte(x.le)}</b>, notée par ${x.par}${x.preuve ? html`<p>${x.preuve}</p>` : ''}</li>`)}</ol>` : ''}`, {
        ok: async (v) => { const { prochaine } = await api('POST', url(`/${id}/faite`), v); f.fermer(); await recharger(); message(`Noté. Prochaine fois avant le ${dateCourte(prochaine)}.`); } });
    },
  });
  function editer(e) {
    const rythmes = [...new Set([1, 3, 6, 12, 24, 36, 60, ...(e ? [e.mois] : [])])].sort((a, b) => a - b);
    const f = fenetre(e ? 'Modifier' : 'Nouvelle vérification', html`<form data-f="ok"><label for="en">Quoi ?</label><input id="en" name="nom" required maxlength="120" value="${e?.nom ?? ''}"><div class="deux"><div><label for="em">À quel rythme ?</label><select id="em" name="mois">${rythmes.map((m) => html`<option value="${m}" ${m === (e?.mois ?? 12) ? html`selected` : ''}>${RYTHME(m)}</option>`)}</select></div><div><label for="ep">Prochaine date</label><input id="ep" name="prochaine" type="date" value="${e?.prochaine ?? jourLocal(30)}" required></div></div><div class="actions"><button class="bouton">Enregistrer</button>${e ? html`<button type="button" class="texte" data-a="retirer">Retirer de la liste</button>` : ''}</div></form>`, {
      ok: async (v) => { const x = { nom: v.nom, mois: Number(v.mois), prochaine: v.prochaine }; await (e ? api('PATCH', url(`/${e.id}`), x) : api('POST', url(), { echeances: [x] })); f.fermer(); await recharger(); message('Enregistré.'); },
      retirer: async () => { if (!await confirmer('Retirer cette vérification ?', 'Elle ne sera plus rappelée.', 'Retirer')) return; await api('DELETE', url(`/${e.id}`)); f.fermer(); await recharger(); },
    });
  }
  zonePdf(zone.querySelector('.pdf'))(dossier(d, points, ctx.creche));
}

function dossier(d, points, creche) {
  const etat = { ok: 'En ordre', attention: 'À compléter', urgent: 'À traiter' };
  return { titre: 'Dossier de contrôle', creche, detail: `État au ${dateFr(d.jour, { day: 'numeric', month: 'long', year: 'numeric' })}. Les originaux restent consultables à la crèche.`, nom: `dossier-controle-${d.jour}`,
    colonnes: [['Élément', '*'], ['Date', 82], ['Preuve', 210]],
    lignes: [['Vue d’ensemble'], ...points.map(([e, t, x]) => [t, etat[e], x]),
      ['Protocoles en vigueur'], ...d.protocoles.map((p) => [p.titre, p.version ? `Version du ${dateCourte(p.version)}${p.a_revoir ? ', à relire' : ''}` : 'Non datée', p.version ? `${p.lieu}. Lu par ${p.lus.length} sur ${d.membres}${p.lus.length ? ` : ${p.lus.map((l) => `${l.prenom} (${dateCourte(l.le.slice(0, 10))})`).join(', ')}` : ''}` : '']),
      ['Vérifications'], ...(d.echeances.length ? d.echeances.map((e) => [e.nom, `Avant le ${dateCourte(e.prochaine)}${e.jours < 0 ? ', dépassée' : ''}`, e.faites[0] ? `Faite le ${dateCourte(e.faites[0].le)}${e.faites[0].preuve ? `, ${e.faites[0].preuve}` : ''}` : 'Pas encore de preuve notée']) : [['Aucune vérification enregistrée', '', '']])] };
}
