// Avis des familles : une consultation courte et anonyme, et ce qu'on en fait.
import { afficher, api, bulle, confirmer, dateCourte, dateFr, encadree, fenetre, html, ico, jourLocal, message, pluriel, sansComptes, vignette } from './outils.js';
import { ajouterAction } from './actions.js';
import { etapes } from './equipe.js';
import { zonePdf } from './pdf.js';

export const REPONSES = ['Pas du tout', 'Plutôt non', 'Plutôt oui', 'Tout à fait'];
const NSP = 'Je ne sais pas';
const note = (n) => n.toFixed(1).replace('.', ',');
/** Le lien public. En démo, chaque appareil a ses propres données : le lien ouvre le questionnaire d'essai. */
const lienAvis = (jeton) => (sansComptes() ? `${location.origin}${location.pathname}?espace=parent` : `${location.origin}/#avis.${jeton}`);

export async function ecranFamilles(zone, ctx) {
  const d = await api('GET', `${ctx.base}/consultations`), l = d.consultations, ouverte = l.find((k) => k.ouverte), recharger = () => ecranFamilles(zone, ctx);
  const vue = l.find((k) => k.id === zone.choisie) ?? l[0], avant = vue && l.slice(l.indexOf(vue) + 1).find((k) => k.questions);
  const taux = (k) => `${k.nombre}${k.familles ? ` sur ${k.familles} familles` : k.nombre > 1 ? ' réponses' : ' réponse'}`;
  const ecart = (q) => { const a = avant?.questions.find((x) => x.id === q.id)?.moyenne; if (a == null || q.moyenne == null) return ''; const e = q.moyenne - a; return Math.abs(e) < 0.1 ? 'stable' : `${e > 0 ? '+' : '−'}${note(Math.abs(e))}`; };
  const paroles = (t, x) => (x.length ? html`<h3>${t}</h3><ul class="paroles">${x.map((y) => html`<li>${y}</li>`)}</ul>` : '');
  const triees = vue?.questions && [...vue.questions].sort((a, b) => (a.moyenne ?? 9) - (b.moyenne ?? 9));
  afficher(zone, html`
    ${ouverte ? html`<section class="bloc"><div class="entete"><h2>Consultation en cours</h2><p>Jusqu’au ${dateFr(ouverte.fin)}</p></div><p class="gros-chiffre"><b>${ouverte.nombre}</b> ${ouverte.familles ? `sur ${ouverte.familles} familles` : ouverte.nombre > 1 ? 'réponses' : 'réponse'}</p>
        <p>Affichez le QR code à l’entrée : c’est au moment du départ, en trois minutes, que les parents répondent le mieux. Pensez à ceux qui lisent peu le français : proposez de lire les questions ensemble, sans regarder les réponses.</p><div class="pdf affiche"></div>
        ${sansComptes() && !encadree() ? html`<p class="note">Démo : le QR code ouvre un questionnaire d’essai. Les réponses données sur un autre téléphone n’arrivent pas ici.</p>` : ''}
        <div class="actions">${window.demoParent ? html`<button class="bouton doux" data-a="essayer">Répondre comme un parent</button>` : html`<button class="bouton doux" data-a="copier">Copier le lien</button>`}<button class="texte" data-a="fermer" data-id="${ouverte.id}">Terminer maintenant</button></div></section>`
      : html`<section class="bloc"><h2>${l.length ? 'Demander de nouveau leur avis' : 'Demander l’avis des familles'}</h2><p>Huit questions courtes, sans nom, depuis leur téléphone. Les résultats nourrissent le projet d’évaluation.</p>
        <form data-f="ouvrir"><div class="deux"><div><label for="cf">Nombre de familles (facultatif)</label><input id="cf" name="familles" type="number" inputmode="numeric" min="1" max="500"></div><div><label for="cd">Dernier jour pour répondre</label><input id="cd" name="fin" type="date" min="${jourLocal()}" max="${jourLocal(115)}" value="${jourLocal(21)}" required></div></div><button class="bouton">Ouvrir la consultation</button></form></section>`}
    ${vue ? html`<section class="bloc"><div class="entete"><h2>Ce que disent les familles</h2><p>${taux(vue)}</p></div>
      ${l.length > 1 ? html`<div class="puces" role="group" aria-label="Consultation">${l.map((k) => html`<button data-a="choisir" data-id="${k.id}" aria-pressed="${k === vue}">${dateFr(k.debut, { month: 'long', year: 'numeric' })}</button>`)}</div>` : ''}
      ${vue.questions ? html`<div class="pdf resultats"></div><p class="legende">${REPONSES.map((t, i) => html`<span><i class="carre r${i + 1}"></i> ${t}</span>`)}</p>
        <ul class="totaux avis">${triees.map((q) => html`<li><span>${q.texte}<small>${q.moyenne == null ? 'Aucun avis' : html`${note(q.moyenne)} sur 4${ecart(q) ? `, ${ecart(q)} depuis la consultation d’avant` : ''}`}</small></span><div>${q.nombre ? html`<div class="parts" role="img" aria-label="${q.parts.map((n, i) => `${REPONSES[i]} : ${n}`).join(', ')}">${q.parts.map((n, i) => (n ? html`<i class="r${i + 1}" style="flex:${n}">${n}</i>` : ''))}</div>` : ''}${q.moyenne != null && q.moyenne < 3 ? html`<button class="texte" data-a="agir" data-id="${q.id}">${ico('plus')} En faire une action</button>` : ''}</div></li>`)}</ul>
        ${paroles('Ce qu’elles apprécient', vue.aime)}${paroles('Ce qu’elles changeraient', vue.change)}<p class="note">Aucune réponse ne porte de nom ni de date. Ne cherchez pas qui a écrit : la confiance se perd en une fois.</p>`
      : html`<p class="note">Les résultats s’affichent à partir de ${vue.seuil} réponses, pour que personne ne soit reconnu.</p>`}</section>` : ''}`, {
    ouvrir: async (f) => { await api('POST', `${ctx.base}/consultations`, { fin: f.fin, familles: f.familles ? Number(f.familles) : null }); zone.choisie = null; await recharger(); message('La consultation est ouverte. Imprimez l’affiche.'); },
    fermer: async ({ id }) => { if (!await confirmer('Terminer la consultation ?', 'Les familles ne pourront plus répondre. Les résultats restent ici.', 'Terminer')) return; await api('POST', `${ctx.base}/consultations/${id}/fermer`); await recharger(); message('Consultation terminée.'); },
    choisir: ({ id }) => { zone.choisie = id; return recharger(); },
    copier: async () => { try { await navigator.clipboard.writeText(lienAvis(d.jeton)); message('Lien copié.'); } catch { fenetre('Le lien à partager', html`<p class="cle">${lienAvis(d.jeton)}</p>`); } },
    essayer: () => window.demoParent(),
    agir: async ({ id }) => {
      const q = vue.questions.find((x) => x.id === id), { personnes, formations } = await api('GET', `${ctx.base}/actions`);
      ajouterAction({ base: ctx.base, personnes, formations, apres: async () => {}, depart: { origine: 'familles', ref: `familles:${vue.id}:${id}`, source: `Avis des familles de ${dateFr(vue.debut, { month: 'long', year: 'numeric' })}, ${note(q.moyenne)} sur 4`, constat: q.texte } });
    },
  });
  if (ouverte) zonePdf(zone.querySelector('.affiche'))(affiche(ctx.creche, lienAvis(d.jeton), ouverte.fin));
  if (vue?.questions) zonePdf(zone.querySelector('.resultats'))(await restitution(ctx, vue));
}

const VERT = '#1e4f44', GRIS = '#4d635b';
function affiche(creche, lien, fin) {
  const t = (text, fontSize, o = {}) => ({ text, fontSize, alignment: 'center', ...o });
  return { bouton: 'Voir l’affiche', nom: `affiche-familles-${jourLocal()}`, page: { pageSize: 'A4', pageMargins: [50, 70, 50, 50], info: { title: `Avis des familles, ${creche}` }, defaultStyle: { color: '#1d2f2a' }, content: [
    t(creche, 18, { color: GRIS }), t('Votre avis compte', 38, { bold: true, color: VERT, margin: [0, 10, 0, 12] }), t('Huit questions courtes sur l’accueil de votre enfant.\nTrois minutes, sans donner votre nom.', 17, { margin: [0, 0, 0, 34], lineHeight: 1.25 }),
    { qr: lien, fit: 270, alignment: 'center', foreground: VERT }, t('Visez ce carré avec l’appareil photo de votre téléphone.', 15, { margin: [0, 30, 0, 8] }), t(`Jusqu’au ${dateFr(fin, { weekday: 'long', day: 'numeric', month: 'long' })}`, 17, { bold: true, color: '#c04f17' }),
    t('Pas de téléphone, ou envie qu’on lise les questions avec vous ? Demandez à l’équipe.', 13, { color: GRIS, margin: [0, 34, 0, 0] })] } };
}
/** À afficher dans l'entrée : ce que les familles ont dit, et ce que la crèche en fait. Ni paroles libres, ni noms. */
async function restitution(ctx, k) {
  const { actions } = await api('GET', `${ctx.base}/actions`), suites = actions.filter((a) => a.origine === 'familles');
  return { titre: 'Ce que vous nous avez dit', creche: ctx.creche, detail: `Consultation de ${dateFr(k.debut, { month: 'long', year: 'numeric' })}, ${k.nombre} réponses${k.familles ? ` pour ${k.familles} familles` : ''}. Merci à toutes les familles.`, nom: `retour-familles-${k.debut}`, taille: 12, bouton: 'Voir le retour à afficher',
    colonnes: [['Votre avis', '*'], ['Oui, plutôt ou tout à fait', 130], ['Avis exprimés', 75]],
    lignes: [...k.questions.filter((q) => q.nombre).map((q) => [q.texte, `${Math.round(((q.parts[2] + q.parts[3]) / q.nombre) * 100)} %`, String(q.nombre)]), ['Ce que nous en faisons'], ...(suites.length ? suites.map((a) => [a.titre, a.statut === 'verifiee' ? 'C’est en place' : `Prévu avant le ${dateCourte(a.echeance)}`, '']) : [['Les suites seront décidées en équipe et affichées ici.', '', '']])] };
}

// ---------- Ce que voit un parent ----------
export async function ecranAvis(appli, jeton) {
  let k; try { k = await api('GET', `avis/${encodeURIComponent(jeton ?? '')}`); } catch (e) { afficher(appli, html`<main class="seul"><h1>Ce lien ne fonctionne pas</h1><p>${e.statut === 404 ? 'Vérifiez auprès de la crèche qu’il s’agit bien du bon QR code.' : e.message}</p></main>`, {}); return; }
  document.title = `Votre avis, ${k.creche}`;
  const cle = `avis-${jeton}`, deja = () => { try { return !sansComptes() && localStorage.getItem(cle) === '1'; } catch { return false; } }, n = k.questions.length, rep = {}, mots = { aime: '', change: '' };
  const page = (titre, texte, bouton) => { afficher(appli, html`<main class="seul avis-page">${vignette(k.mascotte, 'grande')}<h1>${titre}</h1>${texte}${bouton ?? ''}</main>`, { debut: () => montrer(0) }); scrollTo(0, 0); };
  if (!k.ouverte) return page('Cette consultation est terminée', html`<p>Merci de votre intérêt. ${k.creche} affichera bientôt ce que les familles ont dit.</p>`);
  if (deja()) return page('Merci, c’est noté', html`<p>Un avis a déjà été donné depuis ce téléphone.</p>`);
  const cadre = (i, contenu, a) => etapes(appli, 'Votre avis', i, n + 1, contenu, { quitter: accueil, ...a });
  const accueil = () => page('Votre avis compte', html`<p>${k.creche} aimerait savoir comment vous vivez l’accueil de votre enfant. ${pluriel(n, 'question')}, trois minutes.</p><p class="note">Vous ne donnez pas votre nom. La direction et Edith, qui accompagne la crèche, lisent les résultats ensemble, à partir de cinq réponses.</p>`, html`<button class="bouton grand" data-a="debut">Commencer ${ico('suite')}</button>`);
  const montrer = (i) => {
    if (i >= n) return fin();
    const q = k.questions[i];
    cadre(i, html`<p class="compteur">Question ${i + 1} sur ${n}</p><h1>${q.texte}</h1><div class="niveaux">${REPONSES.map((t, x) => [x + 1, t]).reverse().map(([v, t]) => html`<button data-a="choisir" data-v="${v}" aria-pressed="${rep[q.id] === v}"><i>${Array.from({ length: v }, () => html`<b></b>`)}</i>${t}</button>`)}<button class="nsp" data-a="choisir" data-v="0" aria-pressed="${rep[q.id] === 0}">${NSP}</button></div>${i ? html`<div class="pied"><button class="bouton doux" data-a="avant">Retour</button></div>` : ''}`, {
      avant: () => montrer(i - 1), choisir: ({ v }) => { rep[q.id] = Number(v); montrer(i + 1); } });
  };
  const fin = () => cadre(n, html`<h1>Un dernier mot ?</h1><form data-f="envoyer"><label for="aa">Ce que vous appréciez (facultatif)</label><textarea id="aa" name="aime" rows="3" maxlength="600" data-i="ecrire">${mots.aime}</textarea><label for="ac">Ce que vous changeriez (facultatif)</label><textarea id="ac" name="change" rows="3" maxlength="600" data-i="ecrire">${mots.change}</textarea>
      <p class="note">N’écrivez aucun nom, ni d’enfant ni de professionnelle. Pour un problème urgent ou grave, parlez-en directement à la direction.</p><div class="pied"><button type="button" class="bouton doux" data-a="avant">Retour</button><button class="bouton grand">Envoyer mon avis</button></div></form>`, {
    ecrire: (c) => { mots[c.name] = c.value; }, avant: () => montrer(n - 1),
    envoyer: async () => { await api('POST', `avis/${encodeURIComponent(jeton)}`, { reponses: rep, ...mots }); try { localStorage.setItem(cle, '1'); } catch { /* navigation privée */ }
      page('Merci !', html`<p>Votre avis est enregistré, sans votre nom. La crèche affichera ce que les familles ont dit, et ce qu’elle en fait.</p>${window.demoParent ? html`<p class="note">Démo : passez à « Nora, directrice », puis Qualité et Familles, pour voir votre réponse arriver.</p>` : ''}`); },
  });
  accueil();
}
