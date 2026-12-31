// Vue d'ensemble d'une crèche, partagée par la direction et l'administration.
import { bulle, dateFr, html, pluriel } from './outils.js';

export const NIVEAUX = ['Pas encore', 'Parfois', 'Souvent', 'Presque toujours'];
const POINT = (v, quoi) => (v == null ? '' : html`<i class="${quoi}" style="left:${((v - 1) / 3) * 100}%" title="${quoi === 'vecu' ? 'Équipe' : 'Observation'} : ${v.toFixed(1).replace('.', ',')} sur 4"></i>`);

export function vueSuivi(s, mascotte, qui) {
  if (!s.programme) return bulle(mascotte, html`<p>${qui === 'admin' ? 'Aucun parcours n’est lancé. Choisissez-en un ci-dessous pour ouvrir le chemin à l’équipe.' : 'Le parcours n’a pas encore commencé. Votre accompagnante le lancera avec vous.'}</p>`);
  const { parcours, semaine, objectifs, debut } = s.programme, c = s.collectif, moment = s.autoeval.fin.nombre ? 'fin' : 'debut';
  const ecarts = parcours.criteres.map((x) => ({ x, e: Math.abs((s.autoeval[moment].moyennes?.[x.id] ?? NaN) - (s.observations[moment][x.id] ?? NaN)) })).filter((y) => y.e >= 1).sort((a, b) => b.e - a.e);
  return html`<section class="bloc"><div class="entete"><h2>${parcours.titre}</h2><p>${semaine > parcours.semaines ? 'Parcours terminé' : semaine < 1 ? `Commence le ${dateFr(debut)}` : `Semaine ${semaine} sur ${parcours.semaines}`}</p></div>
      <div class="jauge" role="img" aria-label="Avancée collective : ${Math.round(c.part * 100)} %"><i style="width:${Math.max(2, c.part * 100)}%"></i></div>
      <ul class="chiffres"><li><b>${Math.round(c.part * 100)} %</b> du chemin parcouru ensemble</li><li><b>${c.gestes}</b> ${c.gestes > 1 ? 'gestes essayés' : 'geste essayé'} sur le terrain</li><li><b>${s.autoeval.debut.nombre}/${c.membres}</b> auto-évaluations de départ</li></ul>
      ${objectifs.length ? html`<h3>Objectifs convenus</h3><ul class="objectifs">${objectifs.map((o) => html`<li>${o}</li>`)}</ul>` : ''}</section>
    <section class="bloc"><div class="entete"><h2>Séance par séance</h2></div><ul class="seances-suivi">${parcours.seances.map((x) => { const y = c.seances[x.semaine] ?? { lus: 0, gestes: 0 }; return html`<li><span>Semaine ${x.semaine}</span><b>${x.titre}</b><em>${pluriel(y.lus, 'personne')} sur ${c.membres}, ${pluriel(y.gestes, 'geste essayé', 'gestes essayés')}</em></li>`; })}</ul></section>
    <section class="bloc"><div class="entete"><h2>Ce que vit l’équipe, ce qui est observé</h2><p>${moment === 'fin' ? 'Fin de parcours' : 'Point de départ'}</p></div>
      ${s.autoeval[moment].moyennes ? '' : html`<p class="note">Les réponses de l’équipe s’affichent à partir de ${s.seuil} réponses, pour rester anonymes. Reçues : ${s.autoeval[moment].nombre}.</p>`}
      <p class="legende"><span><i class="vecu"></i> Auto-évaluation de l’équipe</span><span><i class="observe"></i> Observation de l’accompagnante</span></p>
      <ul class="reperes">${parcours.criteres.map((x) => html`<li><span>${x.libelle}</span><div class="regle">${POINT(s.autoeval[moment].moyennes?.[x.id], 'vecu')}${POINT(s.observations[moment][x.id], 'observe')}</div></li>`)}</ul>
      <p class="echelle"><span>${NIVEAUX[0]}</span><span>${NIVEAUX[3]}</span></p>
      ${ecarts.length ? html`<p class="conseil"><b>À discuter en équipe :</b> « ${ecarts[0].x.libelle} ». L’équipe et l’observation ne disent pas la même chose, c’est souvent là que l’échange est le plus riche.</p>` : ''}</section>`;
}
